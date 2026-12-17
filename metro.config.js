const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The database migrations are .sql files, imported by src/services/db/migrations/migrations.js.
config.resolver.sourceExts.push('sql');

module.exports = config;
