const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isPermissionAllowed,
  applyPermissionPolicy,
  cleanUserAgent,
  clearSiteData,
  CLEARABLE_STORAGES,
} = require("../../src/main/session-policy");

test("only fullscreen and clipboard writes are allowed", () => {
  assert.ok(isPermissionAllowed("fullscreen"));
  assert.ok(isPermissionAllowed("clipboard-sanitized-write"));
  for (const permission of ["media", "geolocation", "notifications", "clipboard-read", "midi", "openExternal"]) {
    assert.ok(!isPermissionAllowed(permission), permission);
  }
});

test("applyPermissionPolicy installs both request and check handlers", () => {
  const ses = {};
  ses.setPermissionRequestHandler = (fn) => (ses.request = fn);
  ses.setPermissionCheckHandler = (fn) => (ses.check = fn);
  applyPermissionPolicy(ses);
  const answers = [];
  ses.request(null, "media", (ok) => answers.push(ok));
  ses.request(null, "fullscreen", (ok) => answers.push(ok));
  assert.deepEqual(answers, [false, true]);
  assert.equal(ses.check(null, "geolocation"), false);
});

test("cleanUserAgent removes the app and Electron tokens and reduces the Chrome version", () => {
  const ua =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
    "Distraction Free YouTube/1.0.0 Chrome/126.0.6478.234 Electron/31.7.7 Safari/537.36";
  assert.equal(
    cleanUserAgent(ua),
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  );
  // Already clean: unchanged.
  const chrome = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
  assert.equal(cleanUserAgent(chrome), chrome);
});

test("only storage names Electron recognises are used", () => {
  // From Electron's session.clearStorageData documentation.
  const valid = ["cookies", "filesystem", "indexdb", "localstorage", "shadercache", "websql", "serviceworkers", "cachestorage"];
  for (const name of CLEARABLE_STORAGES) assert.ok(valid.includes(name), name);
  assert.ok(CLEARABLE_STORAGES.includes("cachestorage"));
});

test("clearSiteData clears each origin and the HTTP cache, and survives failures", async () => {
  const calls = [];
  const ses = {
    async clearStorageData(options) {
      calls.push(options.origin);
      if (options.origin === "https://bad.example") throw new Error("boom");
    },
    async clearCache() {
      calls.push("http-cache");
    },
  };
  const log = { info() {}, error() {} };
  const result = await clearSiteData(ses, ["https://a.example", "https://bad.example", "https://b.example"], log);
  assert.deepEqual(calls, ["https://a.example", "https://bad.example", "https://b.example", "http-cache"]);
  assert.deepEqual(result.failed, ["https://bad.example"]);
});
