import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { LogBox, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SLICE_PLAN } from '../../content/slicePlan';
import { segmentTimings, type SessionPlan } from '../../domain/session/sessionPlan';
import { Text } from '../../design/components/Text';
import { colors, radius, space } from '../../design/tokens';
import { ReducedMotionOverride } from '../../design/useReducedMotion';
import { SIGNAL_BANNERS, WARNING_BANNERS, type Banner } from '../../features/rowing/banners';
import {
  describeGauge,
  isHardSession,
  progressBarsOf,
  summarizePlan,
  type HeartInput,
} from '../../features/rowing/gaugeModel';
import { GetSeated } from '../../features/rowing/GetSeated';
import { PauseSheet } from '../../features/rowing/PauseSheet';
import { RowingOverlay } from '../../features/rowing/RowingOverlay';
import { InkScene } from '../../features/rowing/InkScene';
import { describeFrameRate, useFrameRate } from '../useFrameRate';
import {
  COOL_DOWN,
  heart,
  HR_SLICE,
  machineAt,
  PUSH_2_AT_1_48_LEFT,
  REST_10_S_BEFORE_PUSH_2,
  ROW_FREELY,
} from './sliceMoments';
import { MINUTE, SECOND } from '../../domain/time';

function rowing(
  sessionMs: number,
  options: {
    plan?: SessionPlan;
    heart?: HeartInput;
    banner?: Banner | null;
  } = {},
): ReactNode {
  // A heart reading only leads in a heart-rate plan (KTD21), as G5's fake trace will row it.
  const plan = options.plan ?? (options.heart ? HR_SLICE : SLICE_PLAN);
  const gauge = describeGauge(plan, machineAt(sessionMs, plan).snapshot(), options.heart ?? null);
  if (gauge === null) {
    return <Text>No gauge at {sessionMs} ms</Text>;
  }
  return (
    <>
      <InkScene timings={segmentTimings(plan)} sessionMs={sessionMs} isRunning />
      <RowingOverlay
        gauge={gauge}
        bars={progressBarsOf(plan)}
        banner={options.banner ?? null}
        onPause={() => undefined}
      />
    </>
  );
}

function getSeated(remainingMs: number): ReactNode {
  return (
    <GetSeated
      remainingMs={remainingMs}
      summary={summarizePlan(SLICE_PLAN)}
      isHardSession={isHardSession(SLICE_PLAN)}
      onStartNow={() => undefined}
    />
  );
}

function paused(): ReactNode {
  const machine = machineAt(PUSH_2_AT_1_48_LEFT);
  machine.pause('longPress');
  const gauge = describeGauge(SLICE_PLAN, machine.snapshot(), null);
  return gauge ? (
    <>
      <InkScene
        timings={segmentTimings(SLICE_PLAN)}
        sessionMs={PUSH_2_AT_1_48_LEFT}
        isRunning={false}
      />
      <PauseSheet
        gauge={gauge}
        reason="longPress"
        onResume={() => undefined}
        onEndSession={() => undefined}
      />
    </>
  ) : (
    <Text>No gauge while paused</Text>
  );
}

const LIVE_LOOP_MS = 60 * SECOND;

/**
 * The slice rowing in real time from `fromMs`, looping each minute: the states where the scene changes
 * state and rate as you watch, without rowing up to them.
 */
function LiveRow({ fromMs }: { fromMs: number }) {
  const [sessionMs, setSessionMs] = useState(fromMs);
  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setSessionMs(fromMs + ((Date.now() - startedAt) % LIVE_LOOP_MS));
    }, 100);
    return () => clearInterval(timer);
  }, [fromMs]);
  return rowing(sessionMs);
}

type RowingState = {
  /** Stable, so adding a state never renames another's screenshot (G7c). */
  readonly id: string;
  readonly name: string;
  /** Moves on its own, so it can't be captured as a still. */
  readonly isLive?: true;
  readonly render: () => ReactNode;
};

const STATES: readonly RowingState[] = [
  {
    id: 'live-into-push-2',
    isLive: true,
    name: 'Live · rest, war horn, into push 2',
    render: () => <LiveRow fromMs={REST_10_S_BEFORE_PUSH_2 - 20 * SECOND} />,
  },
  {
    id: 'live-into-pickup-1',
    isLive: true,
    name: 'Live · warm-up, war horn, into pickup 1',
    render: () => <LiveRow fromMs={4 * MINUTE + 30 * SECOND} />,
  },
  { id: 'warm-up', name: 'Warm-up · next pickup 1', render: () => rowing(2 * MINUTE) },
  {
    id: 'warm-up-last-stretch',
    name: 'Warm-up · last stretch, next push 1',
    render: () => rowing(9 * MINUTE),
  },
  { id: 'push-2', name: 'Push 2 · effort (board 3.6)', render: () => rowing(PUSH_2_AT_1_48_LEFT) },
  {
    id: 'push-2-heart',
    name: 'Push 2 · heart rate in zone (3.2)',
    render: () => rowing(PUSH_2_AT_1_48_LEFT, { heart: heart(159) }),
  },
  {
    id: 'ease-off',
    name: 'Ease off (3.2b)',
    render: () => rowing(PUSH_2_AT_1_48_LEFT, { heart: heart(178, { isGlowing: true }) }),
  },
  {
    id: 'rest-ready-oars',
    name: 'Rest · Ready oars (3.3)',
    render: () => rowing(REST_10_S_BEFORE_PUSH_2, { banner: WARNING_BANNERS.push }),
  },
  {
    id: 'rest-heart',
    name: 'Rest · heart rate recovering',
    render: () => rowing(REST_10_S_BEFORE_PUSH_2, { heart: heart(131) }),
  },
  {
    id: 'push-start',
    name: 'Push starts · Pull',
    render: () => rowing(16 * MINUTE + SECOND, { banner: SIGNAL_BANNERS.pushStart }),
  },
  {
    id: 'pickup-coming',
    name: 'Warm-up · pickup coming',
    render: () => rowing(4 * MINUTE + 51 * SECOND, { banner: WARNING_BANNERS.pickup }),
  },
  {
    id: 'pickup-1',
    name: 'Pickup 1',
    render: () => rowing(5 * MINUTE + SECOND, { banner: SIGNAL_BANNERS.pickupStart }),
  },
  {
    id: 'pickup-1-heart',
    name: 'Pickup 1 · heart rate in zone',
    render: () => rowing(5 * MINUTE + 10 * SECOND, { heart: heart(160) }),
  },
  {
    id: 'pickup-end',
    name: 'Pickup ends · back to easy',
    render: () => rowing(5 * MINUTE + 21 * SECOND, { banner: SIGNAL_BANNERS.pickupEnd }),
  },
  {
    id: 'hold-effort',
    name: 'Hold this effort',
    render: () => rowing(17 * MINUTE + 30 * SECOND, { banner: SIGNAL_BANNERS.holdEffort }),
  },
  { id: 'cool-down', name: 'Cool-down · keep paddling (R61)', render: () => rowing(COOL_DOWN) },
  {
    id: 'cool-down-heart',
    name: 'Cool-down · heart rate coming down',
    render: () => rowing(COOL_DOWN, { heart: heart(128) }),
  },
  {
    id: 'row-freely',
    name: 'Row freely · 12:00 rowed',
    render: () => rowing(12 * MINUTE, { plan: ROW_FREELY }),
  },
  { id: 'get-seated', name: 'Get seated (3.1a)', render: () => getSeated(14 * SECOND) },
  { id: 'count-in', name: 'Get seated · count-in', render: () => getSeated(2_400) },
  { id: 'paused', name: 'Paused (3.5)', render: paused },
];

/**
 * The G3 and G4 phone check: each rowing state from the boards over the painted scene, with the oars
 * rowing from that moment, to judge readability at 1 m and the frame rate in both orientations. Tap
 * the caption to step on.
 */
export function RowingStatesScreen() {
  const [index, setIndex] = useState(0);
  const state = STATES[index % STATES.length];
  const frameRate = useFrameRate();
  return (
    <View style={styles.screen}>
      {/* Keyed by state, so stepping between the two live loops starts the second afresh. */}
      <Fragment key={state?.name}>{state?.render()}</Fragment>
      <SafeAreaView style={styles.captionArea} pointerEvents="box-none">
        <Pressable
          onPress={() => setIndex((current) => current + 1)}
          style={styles.caption}
          accessibilityRole="button"
        >
          <Text variant="caption">
            {(index % STATES.length) + 1}/{STATES.length} · {state?.name} · tap for next
            {'\n'}
            {describeFrameRate(frameRate)}
          </Text>
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

/** The states capture mode can open by id: every one but the live loops. */
export const CAPTURE_STATE_IDS: readonly string[] = STATES.filter((state) => !state.isLive).map(
  (state) => state.id,
);

/**
 * One rowing state by id, held still for a screenshot (G7c): no caption, no frame-rate readout, no
 * dev warning toasts while it shows, and Reduce Motion held on so the oars and glow don't move. An
 * unknown id shows the valid ones.
 */
export function RowingStateCapture({ stateId }: { stateId: string }) {
  useEffect(() => {
    // A dev warning toast landing in a screenshot would fail it for a reason no rower sees.
    LogBox.ignoreAllLogs(true);
    return () => LogBox.ignoreAllLogs(false);
  }, []);
  const state = STATES.find((candidate) => candidate.id === stateId && !candidate.isLive);
  if (state === undefined) {
    return (
      <View style={styles.error}>
        <Text>{`No rowing state "${stateId}". Use one of: ${CAPTURE_STATE_IDS.join(', ')}`}</Text>
      </View>
    );
  }
  return (
    <ReducedMotionOverride.Provider value>
      <View style={styles.screen}>{state.render()}</View>
    </ReducedMotionOverride.Provider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.wash },
  error: { flex: 1, justifyContent: 'center', padding: space.lg, backgroundColor: colors.paper },
  // Top left, clear of the gauge in the top right.
  captionArea: { ...StyleSheet.absoluteFill, alignItems: 'flex-start' },
  caption: {
    marginTop: space.xs,
    marginLeft: space.md,
    padding: space.xs,
    backgroundColor: colors.card,
    borderRadius: radius.chip,
  },
});
