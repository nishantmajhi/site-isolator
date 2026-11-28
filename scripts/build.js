// Usage: npm run build <site> [-- --dir]
//
// Selects the site (see set-site.js) and packages it as its own app. The
// app's name and id come from the site config (`appTitle`, `appId`), so
// adding a site never means editing package.json. Each site builds into
// dist/<site>/ so building one doesn't overwrite another. --dir builds an
// unpacked app folder only, skipping the installer (quicker, for testing).

const builder = require("electron-builder");
const { buildConfig } = require("./build-config");
const { selectSite, runCli } = require("./sites");

runCli(async () => {
  const name = process.argv[2];
  const { config } = selectSite(name);
  console.log(`Building "${config.appTitle}" (${config.appId})`);
  await builder.build({
    dir: process.argv.includes("--dir"),
    config: buildConfig(name, config),
  });
});
