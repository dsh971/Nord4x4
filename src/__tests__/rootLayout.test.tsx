import * as Notifications from 'expo-notifications';

import '../../app/_layout';

jest.mock('expo-router', () => ({ Stack: () => null }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve()),
  dismissAllNotificationsAsync: jest.fn(() => Promise.resolve()),
}));

// Read as the file loads: Jest clears every mock's calls before each test.
const handlerCalls = [...jest.mocked(Notifications.setNotificationHandler).mock.calls];

describe('root layout', () => {
  it('installs the handler that hides warnings in the app as soon as it loads', async () => {
    expect(handlerCalls).toHaveLength(1);
    const handler = handlerCalls[0]?.[0];
    await expect(handler?.handleNotification({} as Notifications.Notification)).resolves.toEqual({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: false,
      shouldShowList: false,
    });
  });
});
