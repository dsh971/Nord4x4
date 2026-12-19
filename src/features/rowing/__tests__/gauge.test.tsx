import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import { SLICE_PLAN } from '../../../content/slicePlan';
import type { SessionPlan } from '../../../domain/session/sessionPlan';
import type { Banner } from '../banners';
import { BANNER_MAX_FONT_SCALE } from '../SignalBanner';
import { describeGauge, progressBarsOf, type HeartInput } from '../gaugeModel';
import { LABEL_MAX_FONT_SCALE, RowingOverlay } from '../RowingOverlay';
import { colors } from '../../../design/tokens';
import { typography } from '../../../design/typography';
import { useIsPortrait } from '../../../design/useIsPortrait';
import { gaugeDigitsWidth } from '../GaugeDigits';
import {
  COOL_DOWN,
  heart,
  machineAt,
  PUSH_2_AT_1_48_LEFT,
  REST_10_S_BEFORE_PUSH_2,
  HR_SLICE,
  ROW_FREELY,
} from '../../../dev/rowingStates/sliceMoments';
import { BAND_MAX_FONT_SCALE, GAUGE_MAX_FONT_SCALE } from '../CornerGauge';
import { MINUTE } from '../../../domain/time';

// Segment 7 of the slice: warm-up (0–4), push 1 (5), rest (6), push 2 (7).
const PUSH_2_SEGMENT = 7;

async function renderOverlay(
  sessionMs: number,
  options: {
    plan?: SessionPlan;
    heart?: HeartInput;
    banner?: Banner;
    onPause?: () => void;
  } = {},
) {
  const plan = options.plan ?? SLICE_PLAN;
  const gauge = describeGauge(plan, machineAt(sessionMs, plan).snapshot(), options.heart ?? null);
  if (gauge === null) throw new Error(`No gauge ${sessionMs} ms into the row`);
  await render(
    <RowingOverlay
      gauge={gauge}
      bars={progressBarsOf(plan)}
      banner={options.banner ?? null}
      onPause={options.onPause ?? (() => undefined)}
    />,
  );
}

jest.mock('../../../design/useIsPortrait', () => ({ useIsPortrait: jest.fn(() => true) }));
const mockedIsPortrait = jest.mocked(useIsPortrait);

describe('rowing gauge (U7)', () => {
  it('shows the effort guide in a push, time left at 75 pt or more, and session time left', async () => {
    await renderOverlay(PUSH_2_AT_1_48_LEFT);

    const effort = within(screen.getByTestId('gauge-effort'));
    expect(effort.getByText('7–8')).toBeOnTheScreen();
    expect(effort.getByText('of 10 effort')).toBeOnTheScreen();
    expect(effort.getByText('Single words only')).toBeOnTheScreen();
    const time = screen.getByTestId('gauge-time');
    expect(time).toHaveAccessibleName('1:48');
    for (const digit of within(time).getAllByText(/./, { includeHiddenElements: true })) {
      expect(StyleSheet.flatten(digit.props.style).fontSize).toBeGreaterThanOrEqual(75);
    }
    expect(screen.getByTestId('session-left')).toHaveTextContent('Session · 12:48 left');
    const rate = screen.getByTestId('gauge-rate');
    expect(rate).toHaveAccessibleName('Stroke rate 26 to 28 per minute');
    expect(within(rate).getByText('26–28', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByText(/row with/)).toBeNull();
    expect(screen.queryByText('Next')).toBeNull();
  });

  it('shows "Ease off ▲" and the charcoal glow while HR is held above 95%', async () => {
    await renderOverlay(PUSH_2_AT_1_48_LEFT, {
      plan: { ...SLICE_PLAN, coachingMode: 'hr' },
      heart: heart(178, { isGlowing: true }),
    });

    expect(screen.getByText('Ease off ▲')).toBeOnTheScreen();
    expect(screen.getByTestId('ease-off-glow')).toBeOnTheScreen();
  });

  it('shows every segment on the strip, both pickups included, with the marker in the current one', async () => {
    await renderOverlay(PUSH_2_AT_1_48_LEFT);

    const segments = screen.getAllByTestId('strip-segment');
    expect(segments).toHaveLength(SLICE_PLAN.segments.length);
    const push2 = segments[PUSH_2_SEGMENT];
    if (push2 === undefined) throw new Error('The strip has no segment for push 2');
    expect(within(push2).getByTestId('strip-now')).toBeOnTheScreen();
  });

  it("shows a signal's banner with the horn's edge pulse, and speaks it to VoiceOver", async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await renderOverlay(REST_10_S_BEFORE_PUSH_2, {
      banner: { text: 'Ready oars', hasEdgePulse: true },
    });

    expect(screen.getByRole('alert', { name: 'Ready oars' })).toBeOnTheScreen();
    expect(screen.getByTestId('horn-edge-pulse')).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledWith('Ready oars');
    announce.mockRestore();
  });
});

describe('rowing gauge, boards 3.3 and R61', () => {
  it('shows the next push in a rest, with the clock in persimmon through its warning', async () => {
    await renderOverlay(REST_10_S_BEFORE_PUSH_2);

    const next = screen.getByText('Next');
    expect(StyleSheet.flatten(next.props.style).fontFamily).toBe(typography.headline.fontFamily);
    expect(screen.getByText('push 2 · 3:00')).toBeOnTheScreen();
    expect(screen.getByTestId('gauge-next')).toHaveAccessibleName('Next: push 2, 3 minutes');
    // A small rate line, so the next push fits the landscape panel's height.
    const rate = screen.getByTestId('gauge-rate');
    expect(rate).toHaveAccessibleName('Stroke rate 18 to 22 per minute');
    expect(rate).toHaveTextContent('Rate 18–22 spm');
    expect(StyleSheet.flatten(rate.props.style).fontSize).toBe(typography.caption.fontSize);
    const digit = within(screen.getByTestId('gauge-time')).getAllByText(/\d/, {
      includeHiddenElements: true,
    })[0];
    expect(StyleSheet.flatten(digit?.props.style).color).toBe(colors.textPush);
  });

  it('names the next pickup in the warm-up, read by VoiceOver as one line', async () => {
    await renderOverlay(2 * MINUTE);

    expect(screen.getByText('pickup 1 · 0:20')).toBeOnTheScreen();
    expect(screen.getByTestId('gauge-next')).toHaveAccessibleName('Next: pickup 1, 20 seconds');
  });

  it('tells the rower to keep paddling in the cool-down: in the band in portrait, beside the panel in landscape', async () => {
    await renderOverlay(COOL_DOWN);
    expect(
      within(screen.getByTestId('corner-gauge')).getByText(
        "Keep paddling, don't stand straight up.",
      ),
    ).toBeOnTheScreen();

    mockedIsPortrait.mockReturnValue(false);
    await renderOverlay(COOL_DOWN);
    expect(screen.getByTestId('side-note')).toHaveTextContent(
      "Keep paddling, don't stand straight up.",
    );
    expect(within(screen.getByTestId('corner-gauge')).queryByText(/Keep paddling/)).toBeNull();
    mockedIsPortrait.mockReturnValue(true);
  });
});

describe('rowing overlay in landscape (board 3.2)', () => {
  beforeEach(() => mockedIsPortrait.mockReturnValue(false));
  afterEach(() => mockedIsPortrait.mockReturnValue(true));

  it('keeps the slice gauge at its 224 pt corner width, with the labels and strip beside and below it', async () => {
    await renderOverlay(PUSH_2_AT_1_48_LEFT);

    expect(StyleSheet.flatten(screen.getByTestId('corner-gauge').props.style).width).toBe(224);
    expect(screen.getByRole('button', { name: 'Hold anywhere to pause' })).toBeOnTheScreen();
    expect(screen.getByTestId('session-left')).toBeOnTheScreen();
    expect(screen.getByRole('progressbar')).toBeOnTheScreen();
  });

  it('sizes the panel for a 10:00+ clock from the start, so Row freely never widens mid-row', async () => {
    await renderOverlay(30 * 1000, { plan: ROW_FREELY });
    const atStart = StyleSheet.flatten(screen.getByTestId('corner-gauge').props.style).width;
    await renderOverlay(12 * MINUTE, { plan: ROW_FREELY });
    const at12 = StyleSheet.flatten(screen.getByTestId('corner-gauge').props.style).width;

    expect(atStart).toBe(at12);
    expect(at12).toBeGreaterThanOrEqual(gaugeDigitsWidth('12:00', 'gaugeTime'));
    expect(screen.getByTestId('gauge-time')).toHaveAccessibleName('12:00');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});

// The panel states with the most text: a push's effort guide, each zone chip with its target, and the
// warm-up's "Next" footer.
type PanelState = [string, number, { plan?: SessionPlan; heart?: HeartInput }];
const PANEL_STATES: PanelState[] = [
  ['a push', PUSH_2_AT_1_48_LEFT, {}],
  ['in zone', PUSH_2_AT_1_48_LEFT, { plan: HR_SLICE, heart: heart(159) }],
  ['ease off', PUSH_2_AT_1_48_LEFT, { plan: HR_SLICE, heart: heart(178, { isGlowing: true }) }],
  ['recovering', REST_10_S_BEFORE_PUSH_2, { plan: HR_SLICE, heart: heart(131) }],
  ['the warm-up', 2 * MINUTE, {}],
];

/** Each text the gauge panel draws, hidden ones included, so none can slip past a size check. */
function panelTexts() {
  return within(screen.getByTestId('corner-gauge')).getAllByText(/./, {
    includeHiddenElements: true,
  });
}

/** Whether a text's size has a real cap no larger than `limit`: on iOS, 0 or none means no limit. */
function hasCapAtMost(text: ReturnType<typeof screen.getByText>, limit: number): boolean {
  const multiplier: unknown = text.props.maxFontSizeMultiplier;
  return typeof multiplier === 'number' && multiplier >= 1 && multiplier <= limit;
}

/** Whether a panel text stays within `limit`: capped there, or one of the digits that never scale. */
function isCappedAt(text: ReturnType<typeof screen.getByText>, limit: number): boolean {
  return text.props.allowFontScaling === false || hasCapAtMost(text, limit);
}

describe('gauge text at large sizes (G7c′)', () => {
  afterEach(() => mockedIsPortrait.mockReturnValue(true));

  it.each(PANEL_STATES)(
    'caps every text in the landscape panel showing %s, so it stays inside its fixed corner',
    async (_, sessionMs, options) => {
      mockedIsPortrait.mockReturnValue(false);
      await renderOverlay(sessionMs, options);
      for (const text of panelTexts()) {
        expect([text.props.children, isCappedAt(text, GAUGE_MAX_FONT_SCALE)]).toEqual([
          text.props.children,
          true,
        ]);
      }
    },
  );

  it.each([
    ['landscape', false],
    ['portrait', true],
  ])(
    'caps the pause and session-left labels in %s, so they leave the strip on the screen',
    async (_, isPortrait) => {
      mockedIsPortrait.mockReturnValue(isPortrait);
      await renderOverlay(PUSH_2_AT_1_48_LEFT);

      for (const label of [
        screen.getByRole('button', { name: 'Hold anywhere to pause' }),
        screen.getByTestId('session-left'),
      ]) {
        expect([label.props.children, hasCapAtMost(label, LABEL_MAX_FONT_SCALE)]).toEqual([
          label.props.children,
          true,
        ]);
      }
    },
  );

  it("caps the cool-down's note with the labels in landscape, where it shares their column", async () => {
    mockedIsPortrait.mockReturnValue(false);
    await renderOverlay(COOL_DOWN);

    expect(hasCapAtMost(screen.getByTestId('side-note'), LABEL_MAX_FONT_SCALE)).toBe(true);
  });

  // The widest words, and the most lines, in both orientations.
  it.each<[string, string, boolean]>([
    ['landscape', 'Pickup coming', false],
    ['landscape', 'Hold this effort', false],
    ['portrait', 'Pickup coming', true],
    ['portrait', 'Hold this effort', true],
  ])(
    'caps the banner in %s, so "%s" keeps its words whole above the labels',
    async (_, bannerText, isPortrait) => {
      mockedIsPortrait.mockReturnValue(isPortrait);
      const banner: Banner = { text: bannerText, hasEdgePulse: false };
      await renderOverlay(REST_10_S_BEFORE_PUSH_2, { banner });

      const text = within(screen.getByRole('alert', { name: banner.text })).getByText(banner.text);
      expect(hasCapAtMost(text, BANNER_MAX_FONT_SCALE)).toBe(true);
    },
  );

  it.each<PanelState>([
    ...PANEL_STATES,
    ['the cool-down', COOL_DOWN, {}],
    ['the cool-down with heart rate', COOL_DOWN, { plan: HR_SLICE, heart: heart(128) }],
  ])(
    'caps every text in the portrait band showing %s, so the labels and strip stay on the screen',
    async (_, sessionMs, options) => {
      await renderOverlay(sessionMs, options);
      for (const text of panelTexts()) {
        expect([text.props.children, isCappedAt(text, BAND_MAX_FONT_SCALE)]).toEqual([
          text.props.children,
          true,
        ]);
      }
    },
  );
});

describe('pausing (R32)', () => {
  it('pauses on a long press anywhere on the rowing screen, but not on a tap', async () => {
    const onPause = jest.fn();
    await renderOverlay(PUSH_2_AT_1_48_LEFT, { onPause });
    const overlay = screen.getByTestId('rowing-overlay');

    await fireEvent.press(overlay);
    expect(onPause).not.toHaveBeenCalled();
    await fireEvent(overlay, 'longPress');
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it('lets a VoiceOver user pause from the pause label', async () => {
    const onPause = jest.fn();
    await renderOverlay(PUSH_2_AT_1_48_LEFT, { onPause });

    await fireEvent(
      screen.getByRole('button', { name: 'Hold anywhere to pause' }),
      'accessibilityAction',
      {
        nativeEvent: { actionName: 'activate' },
      },
    );
    expect(onPause).toHaveBeenCalledTimes(1);
  });
});
