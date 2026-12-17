// Expo's default preset, plus inline-import so the database migrations' .sql files bundle as strings
// (src/services/db/migrations/migrations.js).
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
