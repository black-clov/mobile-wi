// Default Expo Metro config, minus the back-office's Next.js build output, which changes constantly
// and only produces ENOENT warnings when watched.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.blockList = [/[\/]apps[\/]admin[\/]\.next[\/].*/];
// Native (APK) builds bundle with the app folder as root (EXPO_NO_METRO_WORKSPACE_ROOT=1, see
// infra/railway/README.md): the workspace packages (@wirky/*) must still be watched.
const packages = path.resolve(__dirname, '../../packages');
if (!config.watchFolders.includes(packages))
  config.watchFolders = [...config.watchFolders, packages];

module.exports = config;
