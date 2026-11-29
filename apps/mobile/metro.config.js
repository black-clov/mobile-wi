// Default Expo Metro config, minus the back-office's Next.js build output, which changes constantly
// and only produces ENOENT warnings when watched.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.blockList = [/[\\/]apps[\\/]admin[\\/]\.next[\\/].*/];

module.exports = config;
