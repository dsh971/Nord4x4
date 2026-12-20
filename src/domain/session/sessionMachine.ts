import type { SessionCheckpoint } from './checkpoint';
import type { MonotonicClock } from './clock';
import type { PauseReason } from './pauseReason';
import {
  isWorkSegment,
  plannedLengthMs,
  segmentTimings,
  validateSessionPlan,
  type SegmentTiming,
  type SessionPlan,
} from './sessionPlan';
import { summarizeSession, type SessionSummary } from './summary';

/** Where a session is: Get seated, rowing, paused, or one of its two endings. */
export type SessionPhase = 'getSeated' | 'rowing' | 'paused' | 'complete' | 'partlyRowed';

/** A session's phase, and while paused, what paused it: a paused session always has a reason. */
export type SessionStatus =
  | { readonly phase: Exclude<SessionPhase, 'paused'> }
  | { readonly phase: 'paused'; readonly pauseReason: PauseReason };

/** A cue tied to a push or a pickup, carrying that segment's index. */
export type WorkCueKind =
  'horn' | 'pushStart' | 'pickupStart' | 'holdEffort' | 'pushEnd' | 'pickupEnd';

/**
 * A signal the audio and screen play together (R40). Get seated count-ins carry their number. The
 * silent warnings aren't cues: the screen reads them off session time (warningBannerWorkAt).
 */
export type Cue =
  | { readonly kind: 'countIn'; readonly count: number }
  | { readonly kind: WorkCueKind; readonly segmentIndex: number };

/**
 * Everything the machine announces. `atMs` is session time: 0 is the moment rowing starts,
 * and Get seated runs at negative times.
 */
export type SessionEvent =
  | { readonly type: 'segmentStarted'; readonly segmentIndex: number; readonly atMs: number }
  | { readonly type: 'segmentEnded'; readonly segmentIndex: number; readonly atMs: number }
  | { readonly type: 'cueDue'; readonly cue: Cue; readonly atMs: number }
  | { readonly type: 'paused'; readonly reason: PauseReason; readonly atMs: number }
  | { readonly type: 'resumed'; readonly atMs: number }
  | { readonly type: 'sessionCompleted'; readonly summary: SessionSummary; readonly atMs: number }
  | { readonly type: 'sessionEndedEarly'; readonly summary: SessionSummary; readonly atMs: number };

/** What the gauge shows right now. Remaining times are null for Row freely, which counts up (R52). */
export type SessionSnapshot = SessionStatus & {
  readonly getSeatedRemainingMs: number;
  readonly sessionElapsedMs: number;
  readonly sessionRemainingMs: number | null;
  /** Null during Get seated. */
  readonly segmentIndex: number | null;
  readonly segmentRemainingMs: number | null;
};

/** Session time a snapshot stands at: negative during Get seated, as the audio and scene read it. */
export function sessionClockMs(snapshot: SessionSnapshot): number {
  return snapshot.phase === 'getSeated'
    ? -snapshot.getSeatedRemainingMs
    : snapshot.sessionElapsedMs;
}

/** A cue this late is dropped rather than played late (KTD5). */
export const STALE_CUE_MS = 2_000;
/** How many drum beats count the rower in at the end of Get seated (R23). */
export const COUNT_IN_BEATS = 5;
/** The count-in's beats are a second apart, the last one a second before the row starts. */
const COUNT_IN_BEAT_MS = 1_000;
/** How long before a push or pickup its warning shows (R40; 10 s until G6e moved it 3 s earlier). */
export const WARNING_LEAD_MS = 13_000;
/** How long before the start the warning banner leaves, so the start banner arrives on a clear screen (G6e). */
export const WARNING_GAP_MS = 3_000;
/**
 * How long before a push or pickup the war horn sounds. The drum stays quiet for the horn's whole
 * 5.2 s file, so at 6 s the drum is back before the push-start strike.
 */
export const HORN_LEAD_MS = 6_000;

/** When a push's or pickup's warning shows: WARNING_LEAD_MS before it, but never before the row starts. */
export function warningStartsAtMs(workStartMs: number): number {
  'worklet';
  return Math.max(0, workStartMs - WARNING_LEAD_MS);
}

/** When a push's or pickup's war horn sounds: HORN_LEAD_MS before it, but never before the row starts. */
export function hornCueAtMs(workStartMs: number): number {
  'worklet';
  return Math.max(0, workStartMs - HORN_LEAD_MS);
}

/** Whether work starting at `workStartMs` is being called at `sessionMs`: from its warning until it starts. */
function isCalled(workStartMs: number, sessionMs: number): boolean {
  'worklet';
  return sessionMs >= warningStartsAtMs(workStartMs) && sessionMs < workStartMs;
}

/**
 * Whether the warning banner for work starting at `workStartMs` is up at `sessionMs`: from its
 * warning until WARNING_GAP_MS before the start, so the start banner lands on a clear screen.
 */
export function isWarningBannerUp(workStartMs: number, sessionMs: number): boolean {
  return sessionMs >= warningStartsAtMs(workStartMs) && sessionMs < workStartMs - WARNING_GAP_MS;
}

/** Whether a push or pickup is being called at `sessionMs`: from its warning until it starts (R27, R40). */
export function isWorkCalled(workStartsMs: readonly number[], sessionMs: number): boolean {
  'worklet';
  for (const startMs of workStartsMs) {
    if (isCalled(startMs, sessionMs)) {
      return true;
    }
  }
  return false;
}

/** When each push and pickup starts, as plain numbers the UI thread can hold for `isWorkCalled`. */
export function workStartsOf(timings: readonly SegmentTiming[]): number[] {
  return timings.flatMap(({ segment, startMs }) => (isWorkSegment(segment.type) ? [startMs] : []));
}

/** The push or pickup being called at `sessionMs`, from its warning until it starts (R40), if any. */
export function calledWorkAt(
  timings: readonly SegmentTiming[],
  sessionMs: number,
): SegmentTiming | undefined {
  return timings.find(
    (timing) => isWorkSegment(timing.segment.type) && isCalled(timing.startMs, sessionMs),
  );
}

/**
 * The push or pickup whose warning banner is up at `sessionMs`, if any. Each work is checked on its
 * own window, so one work's 3 s gap can't hide the next one's warning when they sit close.
 */
export function warningBannerWorkAt(
  timings: readonly SegmentTiming[],
  sessionMs: number,
): SegmentTiming | undefined {
  return timings.find(
    (timing) => isWorkSegment(timing.segment.type) && isWarningBannerUp(timing.startMs, sessionMs),
  );
}

/** How far into a push in effort mode the "hold this effort" cue comes; shorter pushes get none. */
const HOLD_EFFORT_AFTER_MS = 90_000;

/** Starts a session at Get seated, timed by `clock`; throws if the plan can't be rowed. */
export function createSessionMachine(plan: SessionPlan, clock: MonotonicClock): SessionMachine {
  return new SessionMachine(plan, clock, {
    status: { phase: 'getSeated' },
    anchorMs: clock.nowMs() + plan.getSeatedHoldMs,
    pausedAtMs: 0,
    emittedThroughMs: -Infinity,
  });
}

/** Why a checkpoint lies outside its plan: saved before the row started, or past the plan's end. */
export type CheckpointMisfit =
  | { readonly kind: 'beforeStart' }
  | { readonly kind: 'pastEnd'; readonly atMs: number; readonly lengthMs: number };

/** Why `plan` can't be picked up from `checkpoint`, or null if it can. */
export function checkpointMisfit(
  plan: SessionPlan,
  checkpoint: SessionCheckpoint,
): CheckpointMisfit | null {
  if (checkpoint.sessionMs < 0) {
    return { kind: 'beforeStart' };
  }
  const lengthMs = plannedLengthMs(plan);
  return lengthMs !== null && checkpoint.sessionMs > lengthMs
    ? { kind: 'pastEnd', atMs: checkpoint.sessionMs, lengthMs }
    : null;
}

/** What picking a row up does: where it resumes, and whether that ends it at once as completed. */
export type PickUpOutcome = { readonly sessionMs: number; readonly endsAtOnce: boolean };

/**
 * What picking a row up from `checkpoint` at wall time `wallNowMs` does. Time the app was gone counts
 * as rowing unless the row was paused; a wall clock set backwards counts as no time away, so it can't
 * rewind the row. At or past the plan's length the row ends at once, as the timeline's
 * `sessionCompleted` at that length fires (see `buildTimeline`).
 */
export function pickUpOutcome(
  plan: SessionPlan,
  checkpoint: SessionCheckpoint,
  wallNowMs: number,
): PickUpOutcome {
  const sessionMs =
    checkpoint.phase === 'paused'
      ? checkpoint.sessionMs
      : checkpoint.sessionMs + Math.max(0, wallNowMs - checkpoint.savedAtWallMs);
  const lengthMs = plannedLengthMs(plan);
  return {
    sessionMs,
    endsAtOnce: checkpoint.phase === 'rowing' && lengthMs !== null && sessionMs >= lengthMs,
  };
}

/**
 * Picks a session up from a checkpoint in a new process. Time the app was gone counts as rowing
 * unless the row was paused: in Silent mode the rower keeps rowing while iOS may end the app.
 */
export function restoreSessionMachine(options: {
  plan: SessionPlan;
  clock: MonotonicClock;
  checkpoint: SessionCheckpoint;
  wallNowMs: number;
}): SessionMachine {
  const { plan, clock, checkpoint, wallNowMs } = options;
  const misfit = checkpointMisfit(plan, checkpoint);
  if (misfit !== null) {
    throw new Error(
      `A checkpoint at ${checkpoint.sessionMs} ms doesn't fit the plan (${misfit.kind})`,
    );
  }
  const { sessionMs } = pickUpOutcome(plan, checkpoint, wallNowMs);
  return new SessionMachine(plan, clock, {
    status:
      checkpoint.phase === 'paused'
        ? { phase: 'paused', pauseReason: checkpoint.pauseReason }
        : { phase: 'rowing' },
    anchorMs: clock.nowMs() - sessionMs,
    pausedAtMs: checkpoint.sessionMs,
    emittedThroughMs: checkpoint.emittedThroughMs,
  });
}

type MachineState = {
  status: SessionStatus;
  /** The monotonic time at which session time was 0; moved forward by each pause. */
  anchorMs: number;
  /** Session time when the row was paused or ended early. */
  pausedAtMs: number;
  emittedThroughMs: number;
};

/**
 * A session as a state machine over a monotonic clock (KTD5). State comes from elapsed time, never
 * from how often `advance` is called, and each scheduled event is emitted at most once.
 */
export class SessionMachine {
  private readonly timings: readonly SegmentTiming[];
  private readonly lengthMs: number | null;
  /** Every segment boundary and cue, sorted by time; `cursor` is the next one not yet emitted. */
  private readonly timeline: readonly SessionEvent[];
  private cursor: number;
  private status: SessionStatus;
  private anchorMs: number;
  private pausedAtMs: number;

  constructor(
    private readonly plan: SessionPlan,
    private readonly clock: MonotonicClock,
    state: MachineState,
  ) {
    validateSessionPlan(plan);
    this.timings = segmentTimings(plan);
    this.lengthMs = plannedLengthMs(plan);
    this.timeline = buildTimeline(plan, this.timings, this.lengthMs);
    this.cursor = this.timeline.findIndex((event) => event.atMs > state.emittedThroughMs);
    if (this.cursor === -1) {
      this.cursor = this.timeline.length;
    }
    this.status = state.status;
    this.anchorMs = state.anchorMs;
    this.pausedAtMs = state.pausedAtMs;
  }

  /** Emits every event due by now, in order. Cues more than 2 s late are dropped; boundaries never are. */
  advance(): SessionEvent[] {
    if (this.status.phase !== 'getSeated' && this.status.phase !== 'rowing') {
      return [];
    }
    const nowMs = this.sessionNowMs();
    const due: SessionEvent[] = [];
    for (
      let event = this.timeline[this.cursor];
      event && event.atMs <= nowMs;
      event = this.timeline[this.cursor]
    ) {
      this.cursor += 1;
      if (event.atMs >= 0 && this.status.phase === 'getSeated') {
        this.status = { phase: 'rowing' };
      }
      if (event.type === 'cueDue' && nowMs - event.atMs > STALE_CUE_MS) {
        continue;
      }
      if (event.type === 'sessionCompleted') {
        this.status = { phase: 'complete' };
      }
      due.push(event);
    }
    return due;
  }

  /** Ends Get seated now ("Start now", R23): the count-in is skipped and the first segment starts. */
  startNow(): SessionEvent[] {
    this.requirePhase('getSeated', 'start now');
    this.anchorMs = this.clock.nowMs();
    const firstRowing = this.timeline.findIndex((event) => event.atMs >= 0);
    this.cursor = firstRowing === -1 ? this.timeline.length : firstRowing;
    return this.advance();
  }

  /** Pauses the row; audio cancels its scheduled cues on the `paused` event (KTD5). */
  pause(reason: PauseReason): SessionEvent[] {
    this.requirePhase('rowing', 'pause');
    const due = this.advance();
    // The session may have just reached its end; there is nothing left to pause.
    if (this.status.phase !== 'rowing') {
      return due;
    }
    this.pausedAtMs = this.sessionNowMs();
    this.status = { phase: 'paused', pauseReason: reason };
    return [...due, { type: 'paused', reason, atMs: this.pausedAtMs }];
  }

  /** Resumes a paused row where it stopped; the time paused moves every later event back. */
  resume(): SessionEvent[] {
    this.requirePhase('paused', 'resume');
    this.anchorMs = this.clock.nowMs() - this.pausedAtMs;
    this.status = { phase: 'rowing' };
    return [{ type: 'resumed', atMs: this.pausedAtMs }];
  }

  /** Ends a paused row early as Partly rowed (R54); the session never completes after this. */
  endSession(): SessionEvent[] {
    this.requirePhase('paused', 'end the session');
    this.status = { phase: 'partlyRowed' };
    const summary = summarizeSession(this.plan, this.pausedAtMs, 'partlyRowed');
    return [{ type: 'sessionEndedEarly', summary, atMs: this.pausedAtMs }];
  }

  /** The cues due within `horizonMs`, so audio can schedule them ahead; none while paused. */
  upcomingCues(horizonMs: number): SessionEvent[] {
    if (this.status.phase !== 'getSeated' && this.status.phase !== 'rowing') {
      return [];
    }
    const nowMs = this.sessionNowMs();
    return this.timeline
      .slice(this.cursor)
      .filter(
        (event) =>
          event.type === 'cueDue' &&
          event.atMs <= nowMs + horizonMs &&
          nowMs - event.atMs <= STALE_CUE_MS,
      );
  }

  /** Time left and time rowed, read from the clock now. Call `advance` first to bring the phase up to date. */
  snapshot(): SessionSnapshot {
    const nowMs = this.sessionNowMs();
    const rowedMs = Math.max(0, nowMs);
    const timing =
      nowMs < 0
        ? undefined
        : (this.timings.find((candidate) => candidate.endMs === null || nowMs < candidate.endMs) ??
          this.timings.at(-1));
    return {
      ...this.status,
      getSeatedRemainingMs: Math.max(0, -nowMs),
      sessionElapsedMs: rowedMs,
      sessionRemainingMs: this.lengthMs === null ? null : Math.max(0, this.lengthMs - rowedMs),
      segmentIndex: timing ? this.timings.indexOf(timing) : null,
      segmentRemainingMs:
        timing && timing.endMs !== null ? Math.max(0, timing.endMs - rowedMs) : null,
    };
  }

  /** Monotonic time since session time was 0, pauses included; null during Get seated. */
  msSinceStart(): number | null {
    return this.status.phase === 'getSeated' ? null : this.clock.nowMs() - this.anchorMs;
  }

  /** The state to save every 10 s (KTD4), or null when there is no row in progress to resume. */
  toCheckpoint(wallNowMs: number): SessionCheckpoint | null {
    const lastEmitted = this.timeline[this.cursor - 1];
    if ((this.status.phase !== 'rowing' && this.status.phase !== 'paused') || !lastEmitted) {
      return null;
    }
    const times = {
      version: 1,
      sessionMs: this.sessionNowMs(),
      emittedThroughMs: lastEmitted.atMs,
      savedAtWallMs: wallNowMs,
    } as const;
    return this.status.phase === 'paused'
      ? { ...times, phase: 'paused', pauseReason: this.status.pauseReason }
      : { ...times, phase: 'rowing' };
  }

  private sessionNowMs(): number {
    switch (this.status.phase) {
      case 'getSeated':
      case 'rowing':
        return Math.min(this.clock.nowMs() - this.anchorMs, this.lengthMs ?? Infinity);
      case 'paused':
      case 'partlyRowed':
        return this.pausedAtMs;
      case 'complete':
        return this.lengthMs ?? 0;
    }
  }

  private requirePhase(expected: SessionPhase, action: string): void {
    if (this.status.phase !== expected) {
      throw new Error(`Can only ${action} while ${expected}; the session is ${this.status.phase}`);
    }
  }
}

function buildTimeline(
  plan: SessionPlan,
  timings: readonly SegmentTiming[],
  lengthMs: number | null,
): SessionEvent[] {
  const events: SessionEvent[] = [];
  for (let count = COUNT_IN_BEATS; count >= 1; count -= 1) {
    if (count * COUNT_IN_BEAT_MS <= plan.getSeatedHoldMs) {
      events.push({
        type: 'cueDue',
        cue: { kind: 'countIn', count },
        atMs: -count * COUNT_IN_BEAT_MS,
      });
    }
  }
  timings.forEach(({ segment, startMs, endMs }, segmentIndex) => {
    events.push({ type: 'segmentStarted', segmentIndex, atMs: startMs });
    if (segment.type === 'push' || segment.type === 'pickup') {
      // Pickups inside the warm-up are pushes in miniature: horned, started and ended alike.
      const isPush = segment.type === 'push';
      const cue = (kind: WorkCueKind, atMs: number): SessionEvent => ({
        type: 'cueDue',
        cue: { kind, segmentIndex },
        atMs,
      });
      events.push(
        cue('horn', hornCueAtMs(startMs)),
        cue(isPush ? 'pushStart' : 'pickupStart', startMs),
      );
      if (isPush && plan.coachingMode === 'effort' && segment.durationMs > HOLD_EFFORT_AFTER_MS) {
        events.push(cue('holdEffort', startMs + HOLD_EFFORT_AFTER_MS));
      }
      if (endMs !== null) {
        events.push(
          { type: 'segmentEnded', segmentIndex, atMs: endMs },
          cue(isPush ? 'pushEnd' : 'pickupEnd', endMs),
        );
      }
    } else if (endMs !== null) {
      events.push({ type: 'segmentEnded', segmentIndex, atMs: endMs });
    }
  });
  if (lengthMs !== null) {
    events.push({
      type: 'sessionCompleted',
      summary: summarizeSession(plan, lengthMs, 'completed'),
      atMs: lengthMs,
    });
  }
  // Array sort is stable, so events at the same moment keep the order they were built in:
  // the old segment ends before the new one starts, and a push or pickup starts before its start cue.
  return events.sort((a, b) => a.atMs - b.atMs);
}
