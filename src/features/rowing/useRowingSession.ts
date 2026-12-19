import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { MonotonicClock } from '../../domain/session/clock';
import type { SessionPhase } from '../../domain/session/sessionMachine';
import { segmentTimings, type SessionPlan } from '../../domain/session/sessionPlan';
import { AudioEngine } from '../../services/audio/audioEngine';
import { getDatabase } from '../../services/db/client';
import {
  askForWarningPermission,
  clearWarnings,
  scheduleWarnings,
} from '../../services/notifications/warningNotifications';
import { RowingSession, type HeartFeed, type RowingView } from './rowingSession';
import { describeError } from '../../domain/errors/describeError';
import { RowRecorder, type RowRecording, type SaveResult } from './rowRecorder';
import { stillRowingNotice, workWarningsFrom } from './workWarnings';

/** About ten ticks a second: banners and the gauge move on whole seconds, and sounds are scheduled ahead. */
export const TICK_MS = 100;

/**
 * The clock a row keeps time by, and whether it plays sound: they travel together, since the audio
 * engine keeps its own clock and can't follow a sped-up one (G7a). Fixed for the life of the row.
 */
export type RowingPace = { readonly clock: MonotonicClock; readonly isSoundOn: boolean };

type SoundState = 'off' | 'loading' | 'playing' | 'paused';

/** The sound a row should have: none while the rower is away (R43) or once the row is over. */
function wantedSound(phase: SessionPhase, isAway: boolean): 'off' | 'playing' | 'paused' {
  if (isAway) {
    return 'off';
  }
  if (isRowGoingOn(phase)) {
    return 'playing';
  }
  return phase === 'paused' ? 'paused' : 'off';
}

/** Whether a row in this phase goes on without the rower: Get seated starts the row by itself. */
function isRowGoingOn(phase: SessionPhase): boolean {
  return phase === 'getSeated' || phase === 'rowing';
}

/**
 * Runs one row on the phone: the session ticked ten times a second, and its sound brought in line with
 * the row and the app on every change. If the sound fails to load the row carries on silent and says
 * why (R40: every cue still shows). While the rower is away from the app nothing plays; notifications
 * warn of each push and pickup instead, and a fresh engine starts on return (R43). A pace with sound
 * off loads no engine at all. With a `recording`, the row is saved as it goes (U8); a resumed one
 * starts from its checkpoint. The pace, plan and recording are read once: new ones need a new row.
 */
export function useRowingSession(
  plan: SessionPlan,
  heartFeed: HeartFeed | null,
  pace: RowingPace,
  recording: RowRecording | null = null,
) {
  const [session] = useState(
    () =>
      new RowingSession(
        plan,
        pace.clock,
        heartFeed,
        recording?.kind === 'resumed'
          ? { checkpoint: recording.saved.checkpoint, wallNowMs: Date.now() }
          : null,
      ),
  );
  const [recorder] = useState(() =>
    recording === null ? null : new RowRecorder(recording, getDatabase, Date.now, pace.clock),
  );
  const [isSoundOn] = useState(pace.isSoundOn);
  const [view, setView] = useState<RowingView>(() => session.tick());
  const [soundError, setSoundError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isRowSaved, setIsRowSaved] = useState(false);
  const engineRef = useRef<AudioEngine | null>(null);
  const soundStateRef = useRef<SoundState>('off');
  // Bumped whenever the sound is stopped, so a load or start still in flight knows it is no longer wanted.
  const soundGenerationRef = useRef(0);
  const isAwayRef = useRef(false);
  const isClosedRef = useRef(false);

  const report = useCallback(
    (what: string) => (error: unknown) => setSoundError(`${what} failed: ${describeError(error)}`),
    [],
  );

  const record = useCallback(
    (save: (recorder: RowRecorder) => SaveResult): void => {
      if (recorder === null) return;
      try {
        // Only a write that landed clears the notice; a tick with nothing due says nothing.
        if (save(recorder) === 'saved') {
          setSaveError(null);
          setIsRowSaved(recorder.isRowSaved);
        }
      } catch (error) {
        setSaveError(`Saving the row failed: ${describeError(error)}`);
      }
    },
    [recorder],
  );

  /** Moves the row to now, saves it if due, and draws it. */
  const showNow = useCallback((): void => {
    const now = session.tick();
    record((recorder) => recorder.observe(now, session));
    setView(now);
  }, [record, session]);

  const reconcileSound = useCallback((): void => {
    const now = session.tick();
    const wanted =
      isClosedRef.current || !isSoundOn ? 'off' : wantedSound(now.phase, isAwayRef.current);
    const state = soundStateRef.current;
    // An engine still loading is dropped rather than paused: resuming loads a fresh one.
    if (wanted === 'off' || (wanted === 'paused' && state === 'loading')) {
      if (state === 'off') {
        return;
      }
      soundGenerationRef.current += 1;
      soundStateRef.current = 'off';
      session.setSound(null);
      const engine = engineRef.current;
      engineRef.current = null;
      engine?.stop().catch(report('Stopping sound'));
      return;
    }
    if (wanted === 'paused') {
      if (state === 'playing') {
        soundStateRef.current = 'paused';
        engineRef.current?.pause().catch(report('Pausing sound'));
      }
      return;
    }
    if (state === 'paused') {
      soundStateRef.current = 'playing';
      engineRef.current?.resume(now.sessionMs).catch(report('Resuming sound'));
      return;
    }
    if (state !== 'off') {
      return;
    }
    soundStateRef.current = 'loading';
    const generation = soundGenerationRef.current;
    const isStillWanted = () => generation === soundGenerationRef.current;
    const turnOffIfStillWanted = () => {
      if (isStillWanted()) {
        soundStateRef.current = 'off';
      }
    };
    const stopUnused = (engine: AudioEngine) => engine.stop().catch(report('Stopping sound'));
    AudioEngine.load().then(
      async (engine) => {
        if (!isStillWanted()) {
          await stopUnused(engine);
          return;
        }
        try {
          await engine.start(session.tick().sessionMs, segmentTimings(plan));
        } catch (startError) {
          // A start that failed part way may have the session active and the context running. It is
          // stopped before the report, so a stop that fails too is named with the start, not over it.
          turnOffIfStillWanted();
          const failure = `Starting sound failed: ${describeError(startError)}`;
          try {
            await engine.stop();
            setSoundError(failure);
          } catch (stopError) {
            setSoundError(`${failure}; stopping it also failed: ${describeError(stopError)}`);
          }
          return;
        }
        if (!isStillWanted()) {
          await stopUnused(engine);
          return;
        }
        engineRef.current = engine;
        soundStateRef.current = 'playing';
        session.setSound(engine);
      },
      (error: unknown) => {
        turnOffIfStillWanted();
        setSoundError(`Sound failed to load: ${describeError(error)}`);
      },
    );
  }, [isSoundOn, plan, report, session]);

  useEffect(() => {
    isClosedRef.current = false;
    reconcileSound();
    void askForWarningPermission();
    return () => {
      isClosedRef.current = true;
      reconcileSound();
    };
  }, [reconcileSound]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (appState) => {
      if (appState === 'background' && !isAwayRef.current) {
        isAwayRef.current = true;
        const leftAtWallMs = Date.now();
        record((recorder) => recorder.saveCheckpointNow(session));
        reconcileSound();
        const left = session.tick();
        if (isRowGoingOn(left.phase)) {
          void scheduleWarnings(
            [stillRowingNotice(left.sessionRemainingMs), ...workWarningsFrom(plan, left.sessionMs)],
            leftAtWallMs,
          );
        }
      } else if (appState === 'active' && isAwayRef.current) {
        isAwayRef.current = false;
        void clearWarnings();
        showNow();
        reconcileSound();
      }
    });
    return () => subscription.remove();
  }, [plan, reconcileSound, record, session, showNow]);

  useEffect(() => {
    const timer = setInterval(showNow, TICK_MS);
    return () => clearInterval(timer);
  }, [showNow]);

  useEffect(() => {
    reconcileSound();
  }, [reconcileSound, view.phase]);

  const startNow = useCallback(() => {
    session.startNow();
    showNow();
  }, [session, showNow]);

  const pause = useCallback(() => {
    session.pause('longPress');
    showNow();
    reconcileSound();
  }, [reconcileSound, session, showNow]);

  const resume = useCallback(() => {
    session.resume();
    showNow();
    reconcileSound();
  }, [reconcileSound, session, showNow]);

  const endSession = useCallback(() => {
    session.endSession();
    showNow();
  }, [session, showNow]);

  // A saved row's end card can be left freely; an unsaved one would be lost by leaving it.
  const isRowUnsaved = recorder !== null && view.summary !== null && !isRowSaved;
  return { view, soundError, saveError, isRowUnsaved, startNow, pause, resume, endSession };
}
