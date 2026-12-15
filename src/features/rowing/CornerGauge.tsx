import { StyleSheet, View } from 'react-native';

import { MaxFontScale, Text } from '../../design/components/Text';
import { ZoneChip } from '../../design/components/ZoneChip';
import { colors, radius, space } from '../../design/tokens';
import { GaugeDigits, gaugeDigitsWidth } from './GaugeDigits';
import {
  formatClock,
  formatGaugeClock,
  spokenLength,
  WORK_NOUNS,
  type GaugeModel,
} from './gaugeModel';

// The landscape panel's width (U17); a clock of 10:00 or more widens it rather than shrink below R29.
const GAUGE_WIDTH = 224;
const PANEL_INSET = 2 * space.sm + 2;
// The landscape panel fills a column about 308 pt tall, and its content already takes about 277 pt at
// the default size, so its text can grow by only about 30 pt in all. The panels with a "Next" footer,
// the rest and the warm-up, ran onto the progress strip at 1.118×; at this cap they and the ease-off
// end above the strip at the largest text size.
export const GAUGE_MAX_FONT_SCALE = 1.05;
// The portrait band shares the screen's height with the banner above it and the labels below. At the
// largest text size the next step, 1.353×, squeezed the two-line "Pickup coming" banner to one cut-off
// line; at this cap the rest and the warm-up keep their banner whole above the labels and the strip.
export const BAND_MAX_FONT_SCALE = 1.235;

// Copy, not the model's words: the label may change without renaming the union.
const CLOCK_LABELS: Record<GaugeModel['clock']['kind'], string> = { left: 'left', rowed: 'rowed' };

/**
 * The gauge (R29): segment, time left, effort or heart rate, and the stroke rate to aim for. Outside
 * work the rate shrinks to a small line so the next push or pickup fits the landscape panel's height. In
 * landscape it is a corner panel sized for the session's widest clock (board 3.2), and the rowing
 * overlay shows the cool-down line beside it; in portrait it stretches across as a band holding that
 * line too. The band keeps the panel's stacking until U17 lays it out as board 3.2p.
 */
export function CornerGauge({ gauge, isBand = false }: { gauge: GaugeModel; isBand?: boolean }) {
  const isPush = gauge.eyebrowTone === 'push';
  const clock = formatGaugeClock(gauge.clock);
  const { rate } = gauge.footer;
  const rateLabel = `Stroke rate ${rate.low} to ${rate.high} per minute`;
  const panelWidth = Math.max(
    GAUGE_WIDTH,
    gaugeDigitsWidth(gauge.widestClock, 'gaugeTime') + PANEL_INSET,
  );
  return (
    <MaxFontScale.Provider value={isBand ? BAND_MAX_FONT_SCALE : GAUGE_MAX_FONT_SCALE}>
      <View style={[styles.panel, isBand ? null : { width: panelWidth }]} testID="corner-gauge">
        <View style={styles.header}>
          <Text variant="eyebrow" color={isPush ? 'textPush' : 'textSteady'}>
            {gauge.eyebrow}
          </Text>
          <Text variant="body" color="textSecondary">
            {CLOCK_LABELS[gauge.clock.kind]}
          </Text>
        </View>
        <GaugeDigits
          text={clock}
          variant="gaugeTime"
          color={gauge.clockTone === 'work' ? 'textPush' : 'textPrimary'}
          testID="gauge-time"
        />
        <View style={styles.rule} />
        {gauge.body.kind === 'effort' ? (
          <View testID="gauge-effort">
            <View style={styles.reading}>
              <Text variant="gaugeHeartRate" style={styles.effortNumber}>
                {gauge.body.guide.effort}
              </Text>
              <Text variant="body" color="textSecondary">
                of 10 effort
              </Text>
            </View>
            <Text
              variant="bodyStrong"
              color={isPush ? 'textPush' : 'textSteady'}
              style={styles.speech}
            >
              {gauge.body.guide.speech}
            </Text>
            <Text variant="caption" color="textSecondary">
              {gauge.body.guide.talkTest}
            </Text>
          </View>
        ) : (
          <View testID="gauge-heart" style={styles.heart}>
            <View style={styles.reading}>
              <Text
                variant="title"
                color={isPush ? 'textPush' : 'textSteady'}
                accessibilityElementsHidden
                importantForAccessibility="no"
              >
                ♥
              </Text>
              <GaugeDigits text={String(gauge.body.bpm)} variant="gaugeHeartRate" />
              <Text variant="body" color="textSecondary">
                bpm
              </Text>
            </View>
            {gauge.body.zone ? <ZoneChip zone={gauge.body.zone} /> : null}
            {gauge.body.target ? (
              <Text variant="caption" color="textSecondary">
                target {gauge.body.target.lowBpm}–{gauge.body.target.highBpm}
              </Text>
            ) : null}
          </View>
        )}
        {isBand && gauge.note ? (
          <Text variant="bodyStrong" color="textSteady">
            {gauge.note}
          </Text>
        ) : null}
        {gauge.footer.nextWork ? (
          <>
            <Text
              variant="caption"
              color="textSecondary"
              accessibilityLabel={rateLabel}
              testID="gauge-rate"
            >
              Rate {rate.low}–{rate.high} spm
            </Text>
            <View
              style={styles.reading}
              accessible
              accessibilityLabel={`Next: ${WORK_NOUNS[gauge.footer.nextWork.kind]} ${gauge.footer.nextWork.number}, ${spokenLength(gauge.footer.nextWork.ms)}`}
              testID="gauge-next"
            >
              <Text variant="headline" color="textPush" style={styles.footerNumber}>
                Next
              </Text>
              <Text variant="body" color="textSecondary">
                {WORK_NOUNS[gauge.footer.nextWork.kind]} {gauge.footer.nextWork.number} ·{' '}
                {formatClock(gauge.footer.nextWork.ms)}
              </Text>
            </View>
          </>
        ) : (
          <View
            style={styles.reading}
            accessible
            accessibilityLabel={rateLabel}
            testID="gauge-rate"
          >
            <Text variant="body" color="textSecondary">
              Rate
            </Text>
            <Text variant="headline" style={styles.footerNumber}>
              {rate.low}–{rate.high}
            </Text>
            <Text variant="body" color="textSecondary">
              spm
            </Text>
          </View>
        )}
      </View>
    </MaxFontScale.Provider>
  );
}

const styles = StyleSheet.create({
  panel: {
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    gap: space.xxs,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  rule: { height: 1, backgroundColor: colors.line },
  reading: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  heart: { gap: space.xxs },
  effortNumber: { fontSize: 48, lineHeight: 52 },
  speech: { fontSize: 17, lineHeight: 22 },
  footerNumber: { fontSize: 28, lineHeight: 32 },
});
