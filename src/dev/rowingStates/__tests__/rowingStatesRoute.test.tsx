import { render, screen } from '@testing-library/react-native';

import RowingStatesRoute from '../../../../app/dev/rowing';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Redirect: ({ href }: { href: string }) => <Text>{`Redirected to ${href}`}</Text>,
    useLocalSearchParams: () => ({ state: 'push-2' }),
  };
});
// Loading the states at all is the failure: a release build must leave them and capture mode out.
jest.mock('../RowingStatesScreen', () => {
  throw new Error('a release build loaded the rowing states');
});

describe('the rowing states route in a release build', () => {
  // Jest's __DEV__ is a plain global, so the route reads a release build's value at render time.
  beforeEach(() => {
    Reflect.set(globalThis, '__DEV__', false);
  });

  afterEach(() => {
    Reflect.set(globalThis, '__DEV__', true);
  });

  it('sends a capture link home without loading capture mode', async () => {
    await render(<RowingStatesRoute />);
    expect(screen.getByText('Redirected to /')).toBeOnTheScreen();
  });
});
