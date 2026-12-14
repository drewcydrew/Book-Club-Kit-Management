const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Metro watches every folder in the project, including git-ignored ones. Screenshot tooling fills this one with
// short-lived files, and on Windows a burst of deletions there can leave the dev server busy for hours.
config.resolver.blockList = [config.resolver.blockList].flat().filter(Boolean).concat(/(^|[\\/])\.expo[\\/]about-screenshots([\\/]|$)/);

module.exports = config;
