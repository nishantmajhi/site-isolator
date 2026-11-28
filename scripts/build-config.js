// The electron-builder options for one site: the app's name and id, and its
// own output folder. Everything else is package.json's "build" field, which
// electron-builder reads itself and merges these into. Repeating it here
// would apply it twice: the merge concatenates arrays, so every
// extraResources entry would be copied twice, concurrently.

function buildConfig(name, config) {
  return {
    productName: config.appTitle,
    appId: config.appId,
    directories: { output: `dist/${name}` },
  };
}

module.exports = { buildConfig };
