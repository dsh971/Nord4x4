import { defineConfig } from 'drizzle-kit';

// `npx drizzle-kit generate` writes a migration for each schema change. The Expo driver adds
// migrations.js, which bundles the SQL into the app; the tests read the same folder from disk.
export default defineConfig({
  dialect: 'sqlite',
  driver: 'expo',
  schema: './src/services/db/schema.ts',
  out: './src/services/db/migrations',
});
