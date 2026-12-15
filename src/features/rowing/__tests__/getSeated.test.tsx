import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { typography } from '../../../design/typography';
import { useFontScale } from '../../../design/useFontScale';
import { useIsPortrait } from '../../../design/useIsPortrait';
import { CATCH_FIGURE_LABEL, STOP_LINE } from '../copy';
import { GetSeated } from '../GetSeated';

jest.mock('../../../design/useIsPortrait', () => ({ useIsPortrait: jest.fn(() => true) }));
jest.mock('../../../design/useFontScale', () => ({ useFontScale: jest.fn(() => 1) }));
// Skia draws natively, so the tests stand in a labelled box for the figure.
jest.mock('../CatchFigure', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { CATCH_FIGURE_LABEL } = jest.requireActual<typeof import('../copy')>('../copy');
  return {
    CatchFigure: () => (
      <View accessible accessibilityRole="image" accessibilityLabel={CATCH_FIGURE_LABEL} />
    ),
  };
});
const mockedIsPortrait = jest.mocked(useIsPortrait);
const mockedFontScale = jest.mocked(useFontScale);

// React Native's iOS text scales: xLarge, xxLarge, and the largest accessibility size.
const EXTRA_LARGE = 1.118;
const EXTRA_EXTRA_LARGE = 1.235;
const LARGEST_ACCESSIBILITY = 3.571;

async function renderGetSeated(remainingMs: number, isHardSession = true, onStartNow = jest.fn()) {
  await render(
    <GetSeated
      remainingMs={remainingMs}
      summary="Three 3′ pushes · 10′ warm-up first"
      isHardSession={isHardSession}
      onStartNow={onStartNow}
    />,
  );
  return onStartNow;
}

describe('Get seated (R23, R61)', () => {
  it('counts down on the clock, then in big single numbers for the last five seconds', async () => {
    await renderGetSeated(6_000);
    expect(screen.getByTestId('get-seated-time')).toHaveAccessibleName('0:06');
    expect(screen.queryByTestId('count-in')).toBeNull();

    await renderGetSeated(2_400);
    expect(screen.getByTestId('count-in')).toHaveTextContent('3');
    await renderGetSeated(0);
    expect(screen.getByTestId('count-in')).toHaveTextContent('1');
  });

  it("sets the count-in numeral at the clock's line ratio, unscaled, in the clock's 88 pt slot", async () => {
    await renderGetSeated(2_400);
    const numeral = screen.getByTestId('count-in');
    const style = StyleSheet.flatten(numeral.props.style);
    const clock = typography.gaugeTime;
    expect(numeral.props.allowFontScaling).toBe(false);
    expect(style.lineHeight / style.fontSize).toBeGreaterThanOrEqual(
      clock.lineHeight / clock.fontSize,
    );
    const marginTop = style.marginTop ?? style.marginVertical ?? 0;
    const marginBottom = style.marginBottom ?? style.marginVertical ?? 0;
    expect(style.lineHeight + marginTop + marginBottom).toBe(clock.lineHeight);
  });

  it('shows the stop line before a hard session only', async () => {
    await renderGetSeated(14_000, true);
    expect(screen.getByText(STOP_LINE)).toBeOnTheScreen();
    await renderGetSeated(14_000, false);
    expect(screen.queryByText(STOP_LINE)).toBeNull();
  });

  it('starts at once on Start now', async () => {
    const onStartNow = await renderGetSeated(14_000);
    await fireEvent.press(screen.getByRole('button', { name: 'Start now' }));
    expect(onStartNow).toHaveBeenCalledTimes(1);
  });

  it('reads the countdown before the stroke phases in portrait, as it is drawn', async () => {
    await renderGetSeated(14_000);
    const texts = screen.getAllByText(/./).map((node) => String(node.props.children));
    const countdown = texts.indexOf('Get seated · starting in');
    expect(countdown).toBeGreaterThanOrEqual(0);
    expect(countdown).toBeLessThan(texts.indexOf('Catch'));
  });

  it('keeps Start now and the stop line on screen in landscape, the stop line beside the countdown', async () => {
    mockedIsPortrait.mockReturnValue(false);
    await renderGetSeated(14_000);

    expect(screen.getByRole('button', { name: 'Start now' })).toBeOnTheScreen();
    const texts = screen.getAllByText(/./).map((node) => String(node.props.children));
    const stopLine = texts.indexOf(STOP_LINE);
    expect(stopLine).toBeGreaterThanOrEqual(0);
    expect(stopLine).toBeLessThan(texts.indexOf('Get seated · starting in'));
    mockedIsPortrait.mockReturnValue(true);
  });

  it('shows the rower at the catch above the stroke phases', async () => {
    await renderGetSeated(14_000);
    expect(screen.getByRole('image', { name: CATCH_FIGURE_LABEL })).toBeOnTheScreen();
  });
});

// The phase row's width: across a portrait screen less the 16 pt padding each side (an iPhone 16e, and
// the narrowest phones, SE and mini), and beside the countdown in landscape on the 16e, read off its
// default-size picture.
const IPHONE_16E_PORTRAIT_ROW = 390 - 32;
const NARROW_PHONE_PORTRAIT_ROW = 375 - 32;
const IPHONE_16E_LANDSCAPE_ROW = 333;

async function layOutPhases(width: number) {
  await fireEvent(screen.getByTestId('stroke-phases'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 120 } },
  });
}

describe('Get seated at large text sizes (G7c′)', () => {
  afterEach(() => {
    mockedFontScale.mockReturnValue(1);
    mockedIsPortrait.mockReturnValue(true);
  });

  it('keeps the countdown, Start now and the stop line reachable in portrait by scrolling them with the stroke', async () => {
    mockedFontScale.mockReturnValue(LARGEST_ACCESSIBILITY);
    await renderGetSeated(14_000);

    const scrolled = within(screen.getByTestId('get-seated-scroll'));
    expect(scrolled.getByText('Get seated · starting in')).toBeOnTheScreen();
    expect(scrolled.getByRole('button', { name: 'Start now' })).toBeOnTheScreen();
    expect(scrolled.getByText(STOP_LINE)).toBeOnTheScreen();
    expect(scrolled.getByText('Recovery')).toBeOnTheScreen();
  });

  it('scrolls the stroke column in landscape, so the stop line is never clipped', async () => {
    mockedIsPortrait.mockReturnValue(false);
    mockedFontScale.mockReturnValue(LARGEST_ACCESSIBILITY);
    await renderGetSeated(14_000);

    expect(within(screen.getByTestId('stroke-column')).getByText(STOP_LINE)).toBeOnTheScreen();
  });

  it('hides the phases until their row is measured, so four columns never flash at large sizes', async () => {
    mockedFontScale.mockReturnValue(LARGEST_ACCESSIBILITY);
    await renderGetSeated(14_000);
    expect(screen.getByTestId('stroke-phases')).toHaveStyle({ opacity: 0 });

    await layOutPhases(IPHONE_16E_PORTRAIT_ROW);
    expect(screen.getByTestId('stroke-phases')).not.toHaveStyle({ opacity: 0 });
  });

  it('hides the phases again after a rotation until the new row is measured, so the old layout never flashes', async () => {
    mockedFontScale.mockReturnValue(EXTRA_LARGE);
    await renderGetSeated(14_000);
    await layOutPhases(IPHONE_16E_PORTRAIT_ROW);
    expect(screen.getByTestId('stroke-phases')).not.toHaveStyle({ opacity: 0 });

    // A rerender, not a fresh render, so the screen keeps the state it measured in portrait.
    mockedIsPortrait.mockReturnValue(false);
    await screen.rerender(
      <GetSeated
        remainingMs={14_000}
        summary="Three 3′ pushes · 10′ warm-up first"
        isHardSession
        onStartNow={jest.fn()}
      />,
    );
    expect(screen.getByTestId('stroke-phases')).toHaveStyle({ opacity: 0 });

    await layOutPhases(IPHONE_16E_LANDSCAPE_ROW);
    const phases = screen.getByTestId('stroke-phases');
    expect(phases).not.toHaveStyle({ opacity: 0 });
    expect(StyleSheet.flatten(phases.props.style).flexDirection ?? 'column').toBe('column');
  });

  it.each([
    ['portrait', IPHONE_16E_PORTRAIT_ROW, 1, 'row'],
    ['portrait', IPHONE_16E_PORTRAIT_ROW, EXTRA_LARGE, 'row'],
    ['portrait', IPHONE_16E_PORTRAIT_ROW, EXTRA_EXTRA_LARGE, 'column'],
    ['portrait', IPHONE_16E_PORTRAIT_ROW, LARGEST_ACCESSIBILITY, 'column'],
    ['portrait', NARROW_PHONE_PORTRAIT_ROW, 1, 'row'],
    ['portrait', NARROW_PHONE_PORTRAIT_ROW, EXTRA_LARGE, 'column'],
    ['landscape', IPHONE_16E_LANDSCAPE_ROW, 1, 'row'],
    ['landscape', IPHONE_16E_LANDSCAPE_ROW, EXTRA_LARGE, 'column'],
  ])(
    'in %s, on a %s pt phase row at %s× text, lays the four phases out in a %s',
    async (orientation, rowWidth, fontScale, direction) => {
      const isPortrait = orientation === 'portrait';
      mockedIsPortrait.mockReturnValue(isPortrait);
      mockedFontScale.mockReturnValue(fontScale);
      await renderGetSeated(14_000);
      await layOutPhases(rowWidth);

      const phases = screen.getByTestId('stroke-phases');
      expect(StyleSheet.flatten(phases.props.style).flexDirection ?? 'column').toBe(direction);
    },
  );
});
