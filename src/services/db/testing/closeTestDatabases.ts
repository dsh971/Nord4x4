import { openConnections } from './openConnections';

// Loaded before every test file (jest.config.js), so no test leaves its in-memory database open.
afterEach(() => {
  openConnections.forEach((connection) => connection.close());
  openConnections.clear();
});
