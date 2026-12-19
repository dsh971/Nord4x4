import { cleanup } from '@testing-library/react-native/pure';

import { closeOpenConnections } from './openConnections';

// Loaded before every component test file (jest.config.js). Root afterEach hooks run in the order
// they are declared, so this one runs before the testing library's own cleanup: it unmounts first,
// so nothing still mounted can write to a database that is already closed.
afterEach(async () => {
  await cleanup();
  closeOpenConnections();
});
