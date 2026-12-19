import { closeOpenConnections } from './openConnections';

// Loaded before every Node test file (jest.config.js), so no test leaves its in-memory database open.
afterEach(() => {
  closeOpenConnections();
});
