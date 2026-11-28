const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { describeExtensionDir, preparePatchedCopy, loadAdBlocker, COMPAT_FILE } = require("../../src/main/ad-blocker");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ad-blocker-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// A minimal stand-in for an unpacked MV2 extension with a background page.
function fakeExtension(root, { version = "1.0.0", background = { page: "background.html" } } = {}) {
  const dir = path.join(root, "ublock-origin");
  fs.mkdirSync(path.join(dir, "js"), { recursive: true });
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ name: "uBlock Origin", version, background }));
  fs.writeFileSync(
    path.join(dir, "background.html"),
    '<!DOCTYPE html>\n<html><body>\n<script src="js/vapi.js"></script>\n<script src="js/start.js" type="module"></script>\n</body></html>',
  );
  fs.writeFileSync(path.join(dir, "js", "vapi.js"), "// vapi");
  return dir;
}

const quiet = { warn() {}, error() {} };

test("a folder with manifest.json is fine", (t) => {
  assert.equal(describeExtensionDir(fakeExtension(tempDir(t))), null);
});

test("a missing folder is reported", (t) => {
  assert.match(describeExtensionDir(path.join(tempDir(t), "nope")), /No ad blocker found/);
});

test("the wrapper-folder mistake is detected and explained", (t) => {
  const dir = tempDir(t);
  fs.mkdirSync(path.join(dir, "uBlock0.chromium"));
  fs.writeFileSync(path.join(dir, "uBlock0.chromium", "manifest.json"), "{}");
  const message = describeExtensionDir(dir);
  assert.match(message, /one folder too deep/);
  assert.match(message, /uBlock0\.chromium/);
});

test("an empty folder (just .gitkeep) is reported", (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, ".gitkeep"), "");
  assert.match(describeExtensionDir(dir), /has no manifest\.json/);
});

test("the patched copy runs the compat script before each of uBlock's scripts", (t) => {
  const root = tempDir(t);
  const source = fakeExtension(root);
  const copy = preparePatchedCopy(source, path.join(root, "cache"));
  assert.equal(copy, path.join(root, "cache", "ublock-origin"));
  const html = fs.readFileSync(path.join(copy, "background.html"), "utf-8");
  const tag = `<script src="/${COMPAT_FILE}"></script>`;
  assert.ok(html.includes(`${tag}
<script src="js/vapi.js">`));
  assert.ok(html.includes(`${tag}
<script src="js/start.js" type="module">`));
  assert.match(fs.readFileSync(path.join(copy, COMPAT_FILE), "utf-8"), /chrome\.browserAction/);
  assert.equal(fs.readFileSync(path.join(copy, "js", "vapi.js"), "utf-8"), "// vapi", "the rest is copied");
  // The user's own copy is untouched.
  assert.ok(!fs.readFileSync(path.join(source, "background.html"), "utf-8").includes(COMPAT_FILE));
});

test("the patched copy is reused until uBlock's version changes", (t) => {
  const root = tempDir(t);
  const source = fakeExtension(root);
  const cache = path.join(root, "cache");
  const copy = preparePatchedCopy(source, cache);
  fs.writeFileSync(path.join(copy, "marker"), "reused");
  preparePatchedCopy(source, cache);
  assert.ok(fs.existsSync(path.join(copy, "marker")), "same version: reused");

  fs.writeFileSync(
    path.join(source, "manifest.json"),
    JSON.stringify({ name: "uBlock Origin", version: "2.0.0", background: { page: "background.html" } }),
  );
  preparePatchedCopy(source, cache);
  assert.ok(!fs.existsSync(path.join(copy, "marker")), "new version: rebuilt");
  const html = fs.readFileSync(path.join(copy, "background.html"), "utf-8");
  assert.equal(html.split(COMPAT_FILE).length - 1, 2, "rebuilt from the original, not patched twice");
});

test("an extension without a background page is used as-is", (t) => {
  const root = tempDir(t);
  const source = fakeExtension(root, { background: { service_worker: "sw.js" } });
  assert.equal(preparePatchedCopy(source, path.join(root, "cache")), source);
});

test("loadAdBlocker skips cleanly when there is nothing to load", async (t) => {
  const ses = {
    loadExtension: () => {
      throw new Error("should not be called");
    },
  };
  assert.equal(await loadAdBlocker(ses, path.join(tempDir(t), "nope"), { log: quiet }), null);
});

test("loadAdBlocker loads the patched copy, preferring session.extensions (Electron 36+)", async (t) => {
  const root = tempDir(t);
  const source = fakeExtension(root);
  const cacheDir = path.join(root, "cache");
  const modern = { extensions: { loadExtension: async (d) => ({ name: "modern", d }) }, loadExtension: null };
  const loaded = await loadAdBlocker(modern, source, { cacheDir, log: quiet });
  assert.equal(loaded.name, "modern");
  assert.equal(loaded.d, path.join(cacheDir, "ublock-origin"));
  const legacy = { loadExtension: async (d) => ({ name: "legacy", d }) };
  assert.equal((await loadAdBlocker(legacy, source, { log: quiet })).d, source, "no cacheDir: loads the original");
});

test("loadAdBlocker reports a load failure instead of throwing", async (t) => {
  const source = fakeExtension(tempDir(t));
  const errors = [];
  const ses = { loadExtension: async () => Promise.reject(new Error("bad manifest")) };
  assert.equal(await loadAdBlocker(ses, source, { log: { ...quiet, error: (...a) => errors.push(a) } }), null);
  assert.equal(errors.length, 1);
});
