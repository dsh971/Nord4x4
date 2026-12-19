// Pure TypeScript tests (*.test.ts) run under Node; component tests (*.test.tsx) under the iOS preset.
// Tests never live in app/: Expo Router treats every file there as a route.
// Before each test, every mock's calls are cleared and every spy is put back (Jest 30 restores only
// spies), so no test sees another's calls.
const eachTestStartsClean = { clearMocks: true, restoreMocks: true };

module.exports = {
  projects: [
    {
      displayName: 'node',
      preset: 'jest-expo/node',
      ...eachTestStartsClean,
      setupFilesAfterEnv: ['<rootDir>/src/services/db/testing/closeTestDatabases.ts'],
      testMatch: ['<rootDir>/src/**/*.test.ts'],
    },
    {
      displayName: 'ios',
      preset: 'jest-expo/ios',
      ...eachTestStartsClean,
      setupFilesAfterEnv: ['<rootDir>/src/services/db/testing/closeTestDatabasesAfterUnmount.ts'],
      testMatch: ['<rootDir>/src/**/*.test.tsx'],
    },
  ],
};
