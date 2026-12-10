// Expo's default config understands pnpm/yarn monorepos (watchFolders + node_modules resolution).
const { getDefaultConfig } = require('expo/metro-config');
module.exports = getDefaultConfig(__dirname);
