const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended');

module.exports = defineConfig([
  expoConfig,
  eslintPluginPrettierRecommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    ignores: [
      'dist/*',
      'docs/*',
      'ios/*',
      'android/*',
      '.expo/*',
      'expo-env.d.ts',
      // Written by drizzle-kit.
      'src/services/db/migrations/*',
    ],
  },
]);
