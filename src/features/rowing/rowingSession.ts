import type { HeartRateReading } from '../../domain/sensors/heartRateSource';
import { INITIAL_EASE_OFF, observeHeartRate, type EaseOffState } from '../../domain/heart/easeOff';
import type { HeartRateSample } from '../../domain/rows/rowRecord';
import type { SessionCheckpoint } from '../../domain/session/checkpoint';
import type { MonotonicClock } from '../../domain/session/clock';
import type { PauseReason } from '../../domain/session/pauseReason';
import {
  createSessionMachine,
  restoreSessionMachine,
  warningBannerWorkAt,
  sessionClockMs,
  type SessionEvent,
  type SessionMachine,
  type SessionSnapshot,
  type SessionStatus,
} from '../../domain/session/sessionMachine';
import {
  isWorkSegment,
  pushPositionAt,
  segmentTimings,
  type SegmentTiming,
  type SessionPlan,
} from '../../domain/session/sessionPlan';
import type { SessionSummary } from '../../domain/session/summary';
import type { SessionView } from '../../services/audio/audioEngine';
import { LOOKAHEAD_MS } from '../../services/audio/drumSchedule';
import { SIGNAL_BANNERS, WARNING_BANNERS, type Banner } from './banners';
import { describeGauge, type GaugeModel, type HeartInput } from './gaugeModel';

/** The part of the audio engine a session drives each tick; the engine itself is started by the screen. */
export type SessionSoundCues = {
  update(view: SessionView): void;
  playEaseOff(sessionMs: number): void;
};

/**
 * A heart-rate feed: the strap's newest reading at a moment of the session, or null with no strap on,
 * no skin contact, or no new reading since the last call. Repeating an old reading would let one
 * stale value pass as a sustained rate (R37) and fill gaps that judging treats as having no reading.
 */
export type HeartFeed = {
  readonly feed: (sessionMs: number) => HeartRateReading | null;
  readonly maxHeartRate: number;
  readonly isMaxEstimated: boolean;
};

/** Everything the rowing screen draws for one tick; a paused view carries what paused it. */
export type RowingView = SessionStatus & {
  /** Session time: negative during Get seated. */
  readonly sessionMs: number;
  readonly getSeatedRemainingMs: number;
  /** The whole session during Get seated; null for a row with no end (Row freely). */
  readonly sessionRemainingMs: number | null;
  readonly gauge: GaugeModel | null;
  readonly banner: Banner | null;
  readonly summary: SessionSummary | null;
};

/** Where a row picked up after a kill starts: its checkpoint, and the wall-clock time it's picked up at. */
type RestoredStart = { readonly checkpoint: SessionCheckpoint; readonly wallNowMs: number };

/** How long a signal's banner stays up, from its cue (R40: "about 3 s"). */
const BANNER_MS = 3_000;
/** A strap reports about once a second. */
const HEART_SAMPLE_MS = 1_000;

/**
 * The warning for the push or pickup about to start, so the horn 6 s before has its visual twin
 * (R51). It follows session time, as the persimmon clock does, so a stall that drops the horn's cue
 * as stale can't take the warning with it. It leaves a few seconds before the start, while the clock
 * and oars still say work is coming (G6e).
 */
function warningBannerAt(timings: readonly SegmentTiming[], sessionMs: number): Banner | null {
  const type = warningBannerWorkAt(timings, sessionMs)?.segment.type;
  return type !== undefined && isWorkSegment(type) ? WARNING_BANNERS[type] : null;
}

/** The snapshot's phase, and its pause reason while paused, without the times. */
function statusOf(snapshot: SessionSnapshot): SessionStatus {
  return snapshot.phase === 'paused'
    ? { phase: 'paused', pauseReason: snapshot.pauseReason }
    : { phase: snapshot.phase };
}

/**
 * One row of a session plan, tick by tick (U7): the session machine keeps time (KTD5), and each tick
 * turns its events into banners, its snapshot into the gauge, heart readings into the ease-off (R36),
 * and hands the audio engine the cues due next. It has no timers of its own; the screen ticks it.
 */
export class RowingSession {
  private readonly machine: SessionMachine;
  private readonly timings: readonly SegmentTiming[];
  private sound: SessionSoundCues | null = null;
  private banner: { readonly banner: Banner; readonly untilMs: number } | null = null;
  private summary: SessionSummary | null = null;
  private easeOff: EaseOffState = INITIAL_EASE_OFF;
  private heart: HeartInput | null = null;
  private lastHeartSampleMs = -Infinity;
  private readonly samples: HeartRateSample[] = [];

  /** A new row at Get seated, or with `restored`, a killed row picked up from its checkpoint. */
  constructor(
    private readonly plan: SessionPlan,
    clock: MonotonicClock,
    private readonly heartFeed: HeartFeed | null,
    restored: RestoredStart | null = null,
  ) {
    this.machine =
      restored === null
        ? createSessionMachine(plan, clock)
        : restoreSessionMachine({ plan, clock, ...restored });
    this.timings = segmentTimings(plan);
  }

  /**
   * The wall-clock time the row started, or null during Get seated. Read before any pause, as the
   * recorder does, it holds even for a row that started and ended while the app was away.
   */
  startedAtWallMs(wallNowMs: number): number | null {
    const sinceStartMs = this.machine.msSinceStart();
    return sinceStartMs === null ? null : wallNowMs - sinceStartMs;
  }

  /** The state to save (KTD4), or null outside a row in progress. */
  checkpoint(wallNowMs: number): SessionCheckpoint | null {
    return this.machine.toCheckpoint(wallNowMs);
  }

  /** The strap's readings so far, by session time; those from before a kill aren't kept. */
  heartSamples(): readonly HeartRateSample[] {
    return this.samples;
  }

  /** Connects the audio engine once it has loaded, or clears it while the rower is away (R43); silent while null. */
  setSound(sound: SessionSoundCues | null): void {
    this.sound = sound;
  }

  /** Moves the session to now and says what to draw. */
  tick(): RowingView {
    this.apply(this.machine.advance());
    const snapshot = this.machine.snapshot();
    const sessionMs = sessionClockMs(snapshot);
    if (snapshot.phase === 'rowing') {
      this.observeHeart(sessionMs, snapshot.segmentIndex);
    }
    if (snapshot.phase === 'getSeated' || snapshot.phase === 'rowing') {
      this.sound?.update({
        sessionMs,
        timings: this.timings,
        upcomingCues: this.machine.upcomingCues(LOOKAHEAD_MS),
      });
    }
    return {
      ...statusOf(snapshot),
      sessionMs,
      getSeatedRemainingMs: snapshot.getSeatedRemainingMs,
      sessionRemainingMs: snapshot.sessionRemainingMs,
      gauge: describeGauge(this.plan, snapshot, this.heart),
      banner: snapshot.phase === 'rowing' ? this.bannerAt(sessionMs) : null,
      summary: this.summary,
    };
  }

  /** Ends Get seated now (R23). */
  startNow(): void {
    this.apply(this.machine.startNow());
  }

  /** Pauses the row: a long press, or iOS taking the audio (R32). */
  pause(reason: PauseReason): void {
    this.apply(this.machine.pause(reason));
  }

  /** Picks the row up where it paused. */
  resume(): void {
    this.apply(this.machine.resume());
  }

  /** Ends the row early from the pause sheet; it is saved as Partly rowed (R32, R54). */
  endSession(): void {
    this.apply(this.machine.endSession());
  }

  private apply(events: readonly SessionEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'cueDue': {
          const banner = SIGNAL_BANNERS[event.cue.kind];
          if (banner !== null) {
            this.banner = { banner, untilMs: event.atMs + BANNER_MS };
          }
          break;
        }
        case 'sessionCompleted':
        case 'sessionEndedEarly':
          this.summary = event.summary;
          break;
        case 'segmentStarted':
        case 'segmentEnded':
        case 'paused':
        case 'resumed':
          break;
      }
    }
  }

  // Only while rowing: under the pause sheet a frozen warning would keep pulsing at the edge.
  private bannerAt(sessionMs: number): Banner | null {
    if (this.banner !== null && sessionMs < this.banner.untilMs) {
      return this.banner.banner;
    }
    return warningBannerAt(this.timings, sessionMs);
  }

  private observeHeart(sessionMs: number, segmentIndex: number | null): void {
    if (this.heartFeed === null || sessionMs - this.lastHeartSampleMs < HEART_SAMPLE_MS) {
      return;
    }
    this.lastHeartSampleMs = sessionMs;
    const reading = this.heartFeed.feed(sessionMs);
    if (reading === null) {
      return;
    }
    const pushIndex =
      segmentIndex === null ? null : (pushPositionAt(this.plan, segmentIndex)?.index ?? null);
    const result = observeHeartRate(this.easeOff, reading, {
      maxHeartRate: this.heartFeed.maxHeartRate,
      pushIndex,
    });
    this.easeOff = result.state;
    if (reading.type === 'sample') {
      this.samples.push({ atMs: sessionMs, bpm: reading.bpm });
    }
    if (result.shouldRingBells) {
      this.sound?.playEaseOff(sessionMs);
    }
    this.heart =
      reading.type === 'sample'
        ? {
            bpm: reading.bpm,
            maxHeartRate: this.heartFeed.maxHeartRate,
            isMaxEstimated: this.heartFeed.isMaxEstimated,
            isGlowing: result.state.isGlowing,
          }
        : null;
  }
}
