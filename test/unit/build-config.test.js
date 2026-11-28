const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { buildConfig } = require("../../scripts/build-config");
// electron-builder's own loader: it merges the options passed to build()
// with package.json's "build" field, the same way `npm run build` does.
const { getConfig } = require("app-builder-lib/out/util/config/config");
const { log } = require("builder-util");

// Its progress lines go to stdout, where node:test's reporter reads results.
log.info = () => {};

const ROOT = path.join(__dirname, "..", "..");
const SITE = { appTitle: "Notices", appId: "com.you.notices" };

function effectiveConfig() {
  return getConfig(ROOT, null, buildConfig("notices", SITE));
}

test("a site build names the app after the site and builds into dist/<site>", async () => {
  const config = await effectiveConfig();
  assert.equal(config.productName, "Notices");
  assert.equal(config.appId, "com.you.notices");
  assert.equal(config.directories.output, "dist/notices");
  assert.deepEqual(config.win, { target: "nsis" });
});

test("package.json's build settings are not applied twice", async () => {
  // electron-builder concatenates arrays when it merges, so passing
  // package.json's settings again listed uBlock under extraResources twice.
  // Both copies run at once, and on Windows they collide: EBUSY, no app.
  const config = await effectiveConfig();
  assert.equal(config.extraResources.length, 1);
});
