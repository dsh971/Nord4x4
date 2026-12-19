import {
  AudioContext,
  AudioManager,
  type AudioBuffer,
  type AudioBufferSourceNode,
  type GainNode,
} from 'react-native-audio-api';

import type { SessionEvent } from '../../domain/session/sessionMachine';
import { isWorkSegment, type SegmentTiming } from '../../domain/session/sessionPlan';
import { describeError } from '../../domain/errors/describeError';

import {
  PLAYBACK_GAIN,
  SOUND_FILES,
  SOUND_NAMES,
  SOUND_ONSET_MS,
  soundRecord,
  type SoundName,
} from './assets';
import { drumHitsBetween, LOOKAHEAD_MS, type DrumGap } from './drumSchedule';
import {
  drumGapMs,
  duckReleaseAtMs,
  SIGNAL_SOUNDS,
  type SignalKind,
  type SignalSound,
} from './signalSounds';

// Crew murmur fades in and out over about this long at a work segment's edge.
const CREW_FADE_SECONDS = 0.4;

/** What the engine needs from the session each tick; it keeps no time of its own (KTD5). */
export type SessionView = {
  /** Session time now: negative during Get seated. */
  readonly sessionMs: number;
  readonly timings: readonly SegmentTiming[];
  /** The machine's `upcomingCues(LOOKAHEAD_MS)`: cues due soon, scheduled before they fall due. */
  readonly upcomingCues: readonly SessionEvent[];
};

// The library doesn't export its options type, so it is read off the method that takes it.
type SessionOptions = Parameters<typeof AudioManager.setSystemOptions>[0];

function sessionOptions(isDucking: boolean): SessionOptions {
  return {
    ios: {
      category: 'playback',
      options: [isDucking ? 'duckOthers' : 'mixWithOthers'],
      notifyOthersOnDeactivation: true,
    },
  };
}

function isWork(timing: SegmentTiming): boolean {
  return isWorkSegment(timing.segment.type);
}

/**
 * The rowing session's sound (first pass of U19): the sea bed throughout, the crew murmur in work
 * segments, the drum stroke by stroke, and every signal, each scheduled ahead on the audio clock.
 * Signals duck the rower's music by switching session options (KTD9, trial A).
 */
/** Rethrows `error` once `cleanUp` has run; if that fails too, the error thrown names both. */
async function cleanUpAndRethrow(
  error: unknown,
  what: string,
  cleanUp: () => Promise<unknown>,
): Promise<never> {
  try {
    await cleanUp();
  } catch (cleanUpError) {
    throw new Error(`${describeError(error)}; ${what} also failed: ${describeError(cleanUpError)}`);
  }
  throw error;
}

export class AudioEngine {
  private readonly gains: Record<SoundName, GainNode>;
  private readonly crewFade: GainNode;
  private loops: AudioBufferSourceNode[] = [];
  /** Session time that maps to `anchorAudioTime` on the audio clock; null until started. */
  private anchor: { readonly sessionMs: number; readonly audioTime: number } | null = null;
  private scheduledThroughMs = -Infinity;
  private readonly scheduledCues = new Set<string>();
  private readonly gaps: DrumGap[] = [];
  private drumHits: { readonly atMs: number; readonly source: AudioBufferSourceNode }[] = [];
  // One per sound and level, made on first use: a soft catch and two tap levels in all.
  private readonly levelGains = new Map<string, GainNode>();
  private duckUntilMs = -Infinity;
  private duckTimer: ReturnType<typeof setTimeout> | null = null;
  // Ducks waiting for their signal, cancelled with the release so a pause or stop can't duck after it.
  private readonly pendingDucks = new Set<ReturnType<typeof setTimeout>>();

  private constructor(
    private readonly context: AudioContext,
    private readonly buffers: Record<SoundName, AudioBuffer>,
  ) {
    const gainFor = (name: SoundName): GainNode => {
      const gain = context.createGain();
      gain.gain.value = PLAYBACK_GAIN[name];
      gain.connect(context.destination);
      return gain;
    };
    this.gains = {
      'war-horn': gainFor('war-horn'),
      'end-gong': gainFor('end-gong'),
      'push-start-strike': gainFor('push-start-strike'),
      'hold-signal': gainFor('hold-signal'),
      'drum-catch': gainFor('drum-catch'),
      'drum-tap': gainFor('drum-tap'),
      'ease-off-bell': gainFor('ease-off-bell'),
      'sea-calm': gainFor('sea-calm'),
      'crew-murmur': gainFor('crew-murmur'),
    };
    this.crewFade = context.createGain();
    this.crewFade.gain.value = 0;
    this.crewFade.connect(this.gains['crew-murmur']);
  }

  /** Decodes every sound; rejects, with the audio context closed, if any file fails to decode. */
  static async load(): Promise<AudioEngine> {
    const context = new AudioContext();
    try {
      const decoded = new Map(
        await Promise.all(
          SOUND_NAMES.map(
            async (name) => [name, await context.decodeAudioData(SOUND_FILES[name])] as const,
          ),
        ),
      );
      const buffers = soundRecord((name) => {
        const buffer = decoded.get(name);
        if (buffer === undefined) {
          throw new Error(`The sound ${name} was not decoded`);
        }
        return buffer;
      });
      return new AudioEngine(context, buffers);
    } catch (error) {
      // Nothing else holds the context yet, so it is closed here or never.
      return cleanUpAndRethrow(error, 'closing the audio context', () => context.close());
    }
  }

  /** Each decoded sound's length in seconds, to check on the phone that the loops decode exactly. */
  get durations(): Record<SoundName, number> {
    return soundRecord((name) => this.buffers[name].duration);
  }

  /** Starts the sea and crew loops and maps session time `sessionMs` to now on the audio clock. */
  async start(sessionMs: number, timings: readonly SegmentTiming[]): Promise<void> {
    AudioManager.setSystemOptions(sessionOptions(false));
    await AudioManager.setAudioSessionActivity(true);
    await this.context.resume();
    this.anchor = { sessionMs, audioTime: this.context.currentTime };
    this.scheduledThroughMs = sessionMs;
    if (this.loops.length === 0) {
      this.loops = [
        this.loop('sea-calm', this.gains['sea-calm']),
        this.loop('crew-murmur', this.crewFade),
      ];
    }
    const current = timings.find(
      (timing) => sessionMs >= timing.startMs && sessionMs < (timing.endMs ?? Infinity),
    );
    this.crewFade.gain.value = current && isWork(current) ? 1 : 0;
  }

  /** Schedules everything due before `sessionMs + LOOKAHEAD_MS`: signals first, so the drum knows its gaps. */
  update(view: SessionView): void {
    if (this.anchor === null) {
      return;
    }
    for (const event of view.upcomingCues) {
      if (event.type !== 'cueDue') {
        continue;
      }
      const key = `${event.cue.kind}@${event.atMs}`;
      if (!this.scheduledCues.has(key)) {
        this.scheduledCues.add(key);
        this.playSignal(event.cue.kind, Math.max(event.atMs, view.sessionMs), view.sessionMs);
      }
    }
    const throughMs = view.sessionMs + LOOKAHEAD_MS;
    if (throughMs <= this.scheduledThroughMs) {
      return;
    }
    for (const hit of drumHitsBetween(
      view.timings,
      this.gaps,
      this.scheduledThroughMs,
      throughMs,
    )) {
      const source = this.playAt(hit.sound, this.levelled(hit.sound, hit.level), hit.atMs);
      this.drumHits.push({ atMs: hit.atMs, source });
    }
    for (const timing of view.timings) {
      if (timing.startMs >= this.scheduledThroughMs && timing.startMs < throughMs) {
        const level = isWork(timing) ? 1 : 0;
        this.crewFade.gain.setTargetAtTime(
          level,
          this.audioTimeAt(timing.startMs),
          CREW_FADE_SECONDS / 3,
        );
      }
    }
    this.scheduledThroughMs = throughMs;
    this.drumHits = this.drumHits.filter((hit) => hit.atMs >= view.sessionMs - 1000);
  }

  /** Rings the ease-off bells now (R36): they follow heart rate, so they can't be scheduled ahead. */
  playEaseOff(sessionMs: number): void {
    this.playSignal('easeOff', sessionMs, sessionMs);
  }

  /** Freezes every sound with the session; scheduled sounds keep their place on the audio clock. */
  async pause(): Promise<void> {
    this.releaseDuck();
    await this.context.suspend();
  }

  /** Picks the sound up again where the session resumes. */
  async resume(sessionMs: number): Promise<void> {
    await AudioManager.setAudioSessionActivity(true);
    await this.context.resume();
    this.anchor = { sessionMs, audioTime: this.context.currentTime };
    // Pausing gave the music back; signals still sounding or already scheduled duck it again.
    for (const gap of this.gaps) {
      if (gap.toMs > sessionMs) {
        this.duck(gap.fromMs, gap.toMs, sessionMs);
      }
    }
  }

  /** Stops every sound and gives the audio session back, even if the context fails to close. */
  async stop(): Promise<void> {
    this.releaseDuck();
    this.loops.forEach((loop) => loop.stop());
    this.loops = [];
    const giveSessionBack = () => AudioManager.setAudioSessionActivity(false);
    try {
      await this.context.close();
    } catch (error) {
      return cleanUpAndRethrow(error, 'giving the audio session back', giveSessionBack);
    }
    await giveSessionBack();
  }

  private playSignal(kind: SignalKind, atMs: number, nowMs: number): void {
    const signal: SignalSound = SIGNAL_SOUNDS[kind];
    const buffer = this.buffers[signal.sound];
    const strikes = signal.repeat?.times ?? 1;
    for (let strike = 0; strike < strikes; strike += 1) {
      const strikeAtMs = atMs + strike * (signal.repeat?.spacingMs ?? 0);
      this.playAt(signal.sound, this.gains[signal.sound], strikeAtMs);
    }
    const gap: DrumGap = { fromMs: atMs, toMs: atMs + drumGapMs(signal, buffer.duration * 1000) };
    this.gaps.push(gap);
    // Strokes already scheduled inside a gap that opened after them, such as the ease-off bells.
    for (const hit of this.drumHits) {
      if (hit.atMs >= gap.fromMs && hit.atMs < gap.toMs) {
        hit.source.stop();
      }
    }
    this.duck(atMs, gap.toMs, nowMs);
  }

  private duck(fromMs: number, untilMs: number, nowMs: number): void {
    this.duckUntilMs = Math.max(this.duckUntilMs, untilMs);
    const pendingDuck = setTimeout(
      () => {
        this.pendingDucks.delete(pendingDuck);
        AudioManager.setSystemOptions(sessionOptions(true));
      },
      Math.max(0, fromMs - nowMs),
    );
    this.pendingDucks.add(pendingDuck);
    if (this.duckTimer !== null) {
      clearTimeout(this.duckTimer);
    }
    this.duckTimer = setTimeout(
      () => this.releaseDuck(),
      duckReleaseAtMs(this.duckUntilMs) - nowMs,
    );
  }

  private releaseDuck(): void {
    if (this.duckTimer !== null) {
      clearTimeout(this.duckTimer);
      this.duckTimer = null;
    }
    this.pendingDucks.forEach((pendingDuck) => clearTimeout(pendingDuck));
    this.pendingDucks.clear();
    this.duckUntilMs = -Infinity;
    AudioManager.setSystemOptions(sessionOptions(false));
  }

  private audioTimeAt(sessionMs: number): number {
    if (this.anchor === null) {
      throw new Error('The audio engine has not started');
    }
    return this.anchor.audioTime + (sessionMs - this.anchor.sessionMs) / 1000;
  }

  /** The sound's own gain, or a cached quieter step in front of it for a soft catch or a lead-in tap. */
  private levelled(name: SoundName, level: number): GainNode {
    if (level === 1) {
      return this.gains[name];
    }
    const key = `${name}@${level}`;
    const cached = this.levelGains.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const gain = this.context.createGain();
    gain.gain.value = level;
    gain.connect(this.gains[name]);
    this.levelGains.set(key, gain);
    return gain;
  }

  private playAt(name: SoundName, output: GainNode, sessionMs: number): AudioBufferSourceNode {
    const source = this.context.createBufferSource();
    source.buffer = this.buffers[name];
    source.connect(output);
    source.start(this.audioTimeAt(sessionMs - (SOUND_ONSET_MS[name] ?? 0)));
    return source;
  }

  private loop(name: SoundName, output: GainNode): AudioBufferSourceNode {
    const source = this.context.createBufferSource();
    source.buffer = this.buffers[name];
    source.loop = true;
    source.connect(output);
    source.start();
    return source;
  }
}
