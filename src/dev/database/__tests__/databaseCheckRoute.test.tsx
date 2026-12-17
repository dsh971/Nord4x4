import { render, screen } from '@testing-library/react-native';

import DatabaseCheckRoute from '../../../../app/dev/db';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { Redirect: ({ href }: { href: string }) => <Text>{`Redirected to ${href}`}</Text> };
});
// Loading the check at all is the failure: a release build must leave it out.
jest.mock('../DatabaseCheckScreen', () => {
  throw new Error('a release build loaded the database check');
});

describe('the database check route in a release build', () => {
  // Jest's __DEV__ is a plain global, so the route reads a release build's value at render time.
  beforeEach(() => {
    Reflect.set(globalThis, '__DEV__', false);
  });

  afterEach(() => {
    Reflect.set(globalThis, '__DEV__', true);
  });

  it('sends the link home without loading the check', async () => {
    await render(<DatabaseCheckRoute />);
    expect(screen.getByText('Redirected to /')).toBeOnTheScreen();
  });
});
