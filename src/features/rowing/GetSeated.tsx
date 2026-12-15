import { useState } from 'react';
import { type LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { COUNT_IN_BEATS } from '../../domain/session/sessionMachine';
import { useFontScale } from '../../design/useFontScale';
import { useIsPortrait } from '../../design/useIsPortrait';
import { Button } from '../../design/components/Button';
import { Text } from '../../design/components/Text';
import { colors, space } from '../../design/tokens';
import { typography } from '../../design/typography';
import { CatchFigure } from './CatchFigure';
import { STOP_LINE } from './copy';
import { GaugeDigits } from './GaugeDigits';
import { countWord, formatClock } from './gaugeModel';

const COUNT_IN_MS = COUNT_IN_BEATS * 1000;
const COUNT_IN_FONT_SIZE = 96;
// Rounded up to an even number, so the ratio never drops below the clock's and the margins that
// hand back the extra height are whole points.
const COUNT_IN_LINE_HEIGHT =
  2 *
  Math.ceil(
    (COUNT_IN_FONT_SIZE * typography.gaugeTime.lineHeight) / typography.gaugeTime.fontSize / 2,
  );
const PHASES = [
  { name: 'Catch', cue: 'Shins vertical, arms long' },
  { name: 'Drive', cue: 'Push with the legs' },
  { name: 'Finish', cue: 'Lean back, pull to ribs' },
  { name: 'Recovery', cue: 'Arms, body, then legs' },
];
// "Recovery", the longest phase name, measured with CoreText in Inter SemiBold at 15 pt.
const LONGEST_PHASE_NAME_WIDTH = 67.4;

/**
 * Whether the four phases stack: once the longest name outgrows a quarter of the row they share, so
 * they stack rather than break mid-word. In portrait that is xxLarge on a 390 pt phone and xLarge on a
 * 375 pt one; the landscape row shares the screen with the countdown, so it stacks at xLarge.
 */
function isPhasesStackedAt(fontScale: number, rowWidth: number): boolean {
  const columnWidth = (rowWidth - (PHASES.length - 1) * space.md) / PHASES.length;
  return LONGEST_PHASE_NAME_WIDTH * fontScale > columnWidth;
}

/** The four stroke phases, four across or stacked to fit the row they're given. */
function StrokePhases() {
  // The row stretches across its column whether it stacks or not, so stacking can't change its width.
  const [rowWidth, setRowWidth] = useState<number | null>(null);
  const fontScale = useFontScale();
  const isStacked = rowWidth !== null && isPhasesStackedAt(fontScale, rowWidth);
  return (
    <View
      style={[
        isStacked ? styles.phasesStacked : styles.phases,
        // Hidden for the frame before the first measure, so four columns never flash at large sizes.
        rowWidth === null && styles.unmeasured,
      ]}
      onLayout={(event: LayoutChangeEvent) => setRowWidth(event.nativeEvent.layout.width)}
      testID="stroke-phases"
    >
      {PHASES.map((phase, index) => (
        <View
          key={phase.name}
          style={[
            styles.phase,
            !isStacked && styles.phaseColumn,
            index === 0 && styles.currentPhase,
          ]}
        >
          <Text variant="bodyStrong" color={index === 0 ? 'textPush' : 'textSecondary'}>
            {phase.name}
          </Text>
          <Text variant="body" color={index === 0 ? 'textPush' : 'textSecondary'}>
            {phase.cue}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Get seated (R23, R61, board 3.1a): the countdown to the row, then big 5-4-3-2-1 in its last five
 * seconds, the stop line before a hard session, and Start now. The stroke shows as a still catch
 * above its four phases; the figure animates through them in U17.
 */
export function GetSeated({
  remainingMs,
  summary,
  isHardSession,
  onStartNow,
}: {
  remainingMs: number;
  summary: string;
  isHardSession: boolean;
  onStartNow: () => void;
}) {
  const isPortrait = useIsPortrait();
  const isCountingIn = remainingMs <= COUNT_IN_MS;
  const stopLine = isHardSession ? (
    <Text variant="bodyStrong" style={styles.stopLine} testID="stop-line">
      {STOP_LINE}
    </Text>
  ) : null;
  const stroke = (
    <View style={[styles.stroke, isPortrait && styles.strokePortrait]}>
      <Text variant="eyebrow" color="textMuted">
        One stroke · start at the catch
      </Text>
      {/* Landscape has height to spare beside the countdown, so the stop line sits here. */}
      {isPortrait ? null : stopLine}
      <CatchFigure />
      {/* A rotation moves the row into a different column, so it remounts and measures again. */}
      <StrokePhases key={isPortrait ? 'portrait' : 'landscape'} />
    </View>
  );
  const start = (
    <>
      <Text variant="eyebrow" color="textMuted">
        Get seated · starting in
      </Text>
      {isCountingIn ? (
        // Unscaled like the clock's digits: 96 pt is far above R29's minimum, and a scaled numeral
        // would outgrow the clock's slot and push everything below it down at the count-in.
        <Text variant="gaugeTime" style={styles.countIn} allowFontScaling={false} testID="count-in">
          {Math.max(1, Math.ceil(remainingMs / 1000))}
        </Text>
      ) : (
        <GaugeDigits text={formatClock(remainingMs)} variant="gaugeTime" testID="get-seated-time" />
      )}
      <Text variant="headline">Feet in. Sit tall.</Text>
      <Text variant="bodyLarge" color="textSecondary">
        {countWord(COUNT_IN_BEATS)} drum beats count you in.
      </Text>
      {isPortrait ? stopLine : null}
      <Text variant="bodyLarge" color="textSecondary">
        {summary}
      </Text>
      <View style={styles.button}>
        <Button label="Start now" variant="secondary" onPress={onStartNow} />
      </View>
    </>
  );
  // Tree order is reading order, so VoiceOver meets the countdown first in portrait. Everything
  // scrolls, so large text pushes content down rather than off the screen; growing to fill keeps the
  // default-size layout, with the stroke part at the foot of the screen.
  return isPortrait ? (
    <SafeAreaView style={[styles.screen, styles.portrait]}>
      <ScrollView contentContainerStyle={styles.fill} bounces={false} testID="get-seated-scroll">
        <View style={[styles.startContent, styles.startPortrait]}>{start}</View>
        <View style={styles.dividerAcross} />
        {stroke}
      </ScrollView>
    </SafeAreaView>
  ) : (
    <SafeAreaView style={styles.screen}>
      <ScrollView
        style={styles.strokeColumn}
        testID="stroke-column"
        contentContainerStyle={styles.fill}
        bounces={false}
      >
        {stroke}
      </ScrollView>
      <View style={styles.divider} />
      <ScrollView style={styles.start} contentContainerStyle={styles.startContent} bounces={false}>
        {start}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Added to the safe-area insets, which already clear the cut-out and the home indicator.
  screen: { flex: 1, flexDirection: 'row', backgroundColor: colors.paper, padding: space.md },
  portrait: { flexDirection: 'column' },
  fill: { flexGrow: 1 },
  strokeColumn: { flex: 1 },
  stroke: { flex: 1, justifyContent: 'space-between', gap: space.md },
  strokePortrait: { flex: 0 },
  phases: { flexDirection: 'row', gap: space.md },
  phasesStacked: { gap: space.xs },
  unmeasured: { opacity: 0 },
  phase: { paddingBottom: space.xs },
  phaseColumn: { flex: 1 },
  currentPhase: { borderBottomWidth: 3, borderBottomColor: colors.push },
  divider: { width: 1, marginHorizontal: space.lg, backgroundColor: colors.line },
  dividerAcross: { height: 1, marginVertical: space.md, backgroundColor: colors.line },
  start: { flex: 1.3 },
  startPortrait: { flex: 1 },
  startContent: { gap: space.xs },
  // Noto Serif SC's natural line is about 1.44 em, and iOS trims a shorter line from the top. At
  // 96/92 the trim cut into the digits; the clock's 88/84 leaves them whole on the phone, so the
  // numeral keeps that ratio, and negative margins hand back the extra so it fills the clock's slot.
  countIn: {
    fontSize: COUNT_IN_FONT_SIZE,
    lineHeight: COUNT_IN_LINE_HEIGHT,
    marginVertical: (typography.gaugeTime.lineHeight - COUNT_IN_LINE_HEIGHT) / 2,
  },
  stopLine: { fontSize: 17, lineHeight: 24 },
  button: { alignSelf: 'flex-start', marginTop: space.xs },
});
