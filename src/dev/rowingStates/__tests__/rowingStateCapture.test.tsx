import { render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, LogBox } from 'react-native';

import { CAPTURE_STATE_IDS, RowingStateCapture, RowingStatesScreen } from '../RowingStatesScreen';

// The scene, the catch figure and the frame-rate readout run natively (Skia, Reanimated). The scene
// stands in as text saying whether it would hold still, read through the real Reduce Motion hook.
jest.mock('../../../features/rowing/InkScene', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useReducedMotion } = jest.requireActual<
    typeof import('../../../design/useReducedMotion')
  >('../../../design/useReducedMotion');
  return {
    InkScene: function SceneProbe() {
      return <Text>{`Scene holds still: ${String(useReducedMotion())}`}</Text>;
    },
  };
});
jest.mock('../../useFrameRate', () => ({ useFrameRate: () => null, describeFrameRate: () => '' }));
jest.mock('@shopify/react-native-skia', () => ({ vec: (x: number, y: number) => ({ x, y }) }));

describe('rowing state capture mode (G7c)', () => {
  beforeEach(() => {
    // iOS says to animate, so only capture mode's own override can hold the scene still.
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    jest.spyOn(LogBox, 'ignoreAllLogs');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('offers each still moment the screenshots need, under unique ids, and no live loop', () => {
    expect(new Set(CAPTURE_STATE_IDS).size).toBe(CAPTURE_STATE_IDS.length);
    expect(CAPTURE_STATE_IDS).toEqual(
      expect.arrayContaining([
        'get-seated',
        'count-in',
        'push-2',
        'rest-ready-oars',
        'ease-off',
        'cool-down',
        'paused',
      ]),
    );
    expect(CAPTURE_STATE_IDS.some((id) => id.startsWith('live'))).toBe(false);
  });

  it('shows a real moment held still, without the gallery caption', async () => {
    await render(<RowingStateCapture stateId="push-2" />);

    expect(screen.getByText('Push 2 of 3')).toBeOnTheScreen();
    expect(await screen.findByText('Scene holds still: true')).toBeOnTheScreen();
    expect(AccessibilityInfo.isReduceMotionEnabled).toHaveBeenCalled();
    expect(screen.getByText('Scene holds still: true')).toBeOnTheScreen();
    expect(screen.queryByText(/tap for next/)).toBeNull();
    expect(screen.queryByText(/Push 2 · effort/)).toBeNull();
  });

  it('shows the caption in the gallery, where the scene moves', async () => {
    await render(<RowingStatesScreen />);

    expect(screen.getByText(/tap for next/)).toBeOnTheScreen();
    expect(await screen.findByText('Scene holds still: false')).toBeOnTheScreen();
  });

  it('silences dev warning toasts only while a capture shows', async () => {
    await render(<RowingStatesScreen />);
    expect(LogBox.ignoreAllLogs).not.toHaveBeenCalled();
    await screen.unmount();

    await render(<RowingStateCapture stateId="push-2" />);
    expect(LogBox.ignoreAllLogs).toHaveBeenLastCalledWith(true);
    await screen.unmount();
    expect(LogBox.ignoreAllLogs).toHaveBeenLastCalledWith(false);
  });

  it.each(['no-such-state', 'live-into-push-2'])(
    'names the valid states when asked for "%s"',
    async (stateId) => {
      await render(<RowingStateCapture stateId={stateId} />);
      expect(
        screen.getByText(
          `No rowing state "${stateId}". Use one of: ${CAPTURE_STATE_IDS.join(', ')}`,
        ),
      ).toBeOnTheScreen();
    },
  );
});
