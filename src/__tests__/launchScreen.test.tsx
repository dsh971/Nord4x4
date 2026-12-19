import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import LaunchScreen from '../../app/index';

let mockIsTestMode = false;
// jest.mock is hoisted above this file's declarations, so the value is read through a getter at render time.
jest.mock('../dev/testMode', () => ({
  get isTestMode() {
    return mockIsTestMode;
  },
}));

// The offer has its own tests (src/features/resume); here it stands in as one button.
jest.mock('../features/resume/LeftoverRowOffer', () => ({
  LeftoverRowOffer: ({ onPickUp }: { onPickUp: () => void }) => (
    <MockPressable onPress={onPickUp}>
      <MockText>Pick up the row</MockText>
    </MockPressable>
  ),
}));
const MockPressable = Pressable;
const MockText = Text;

describe('launch screen', () => {
  beforeEach(() => {
    mockIsTestMode = false;
  });

  it('shows the app name and no test-mode label in a normal build', async () => {
    await render(<LaunchScreen />);
    expect(screen.getByText('Nor4x4')).toBeOnTheScreen();
    expect(screen.queryByText('Test mode')).not.toBeOnTheScreen();
  });

  it('links to the dev screens, the database check included, in a development build', async () => {
    await render(<LaunchScreen />);
    expect(screen.getByRole('link', { name: 'Native spike' })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Components gallery' })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Database check' })).toBeOnTheScreen();
  });

  it('labels the screen when the build runs in test mode', async () => {
    mockIsTestMode = true;
    await render(<LaunchScreen />);
    expect(screen.getByText('Test mode')).toBeOnTheScreen();
  });

  it("offers no unfinished row in a release build, which can't open the slice", async () => {
    // Jest's __DEV__ is a plain global, so the screen reads a release build's value at render time.
    Reflect.set(globalThis, '__DEV__', false);
    try {
      await render(<LaunchScreen />);
      expect(screen.queryByText('Pick up the row')).not.toBeOnTheScreen();
    } finally {
      Reflect.set(globalThis, '__DEV__', true);
    }
  });

  it('opens the slice to resume when the unfinished row is picked up (U8)', async () => {
    const push = jest.spyOn(router, 'push').mockImplementation(() => undefined);
    await render(<LaunchScreen />);
    await fireEvent.press(screen.getByText('Pick up the row'));
    expect(push).toHaveBeenCalledWith('/session/slice?resume=1');
  });
});
