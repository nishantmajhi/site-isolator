// Ephemeral wiping with a real session.

const assert = require("node:assert/strict");
const { test } = require("./harness");
const { startServer, openSite, evaluate, freshSession, onceLoaded } = require("./helpers");
const { clearSiteData } = require("../../src/main/session-policy");

let serverPromise = null;
const server = () => (serverPromise = serverPromise || startServer());
const quiet = { info() {}, error() {} };

async function seedStorage(wc) {
  await wc.executeJavaScript(`(async () => {
    localStorage.setItem("k", "v");
    document.cookie = "session=abc; max-age=3600";
    const cache = await caches.open("site-cache");
    await cache.put("/cached", new Response("cached"));
  })()`);
}

function readStorage(wc) {
  return wc.executeJavaScript(`(async () => ({
    local: localStorage.getItem("k"),
    cookie: document.cookie,
    caches: await caches.keys(),
  }))()`);
}

async function reload(wc) {
  const loaded = onceLoaded(wc);
  wc.reload();
  await loaded;
}

test("ephemeral: clears cookies, localStorage and Cache Storage for listed origins only", async () => {
  const s = await server();
  const ses = freshSession();
  const { win, wc } = await openSite({ config: {}, url: s.url("/blank.html"), ses });
  await seedStorage(wc);
  await ses.cookies.set({ url: s.otherSiteUrl("/"), name: "other", value: "keep" });
  assert.deepEqual(await readStorage(wc), { local: "v", cookie: "session=abc", caches: ["site-cache"] });

  await clearSiteData(ses, [new URL(s.url()).origin], quiet);
  await reload(wc);
  const after = await readStorage(wc);
  const otherCookies = await ses.cookies.get({ url: s.otherSiteUrl("/") });
  win.destroy();
  assert.deepEqual(after, { local: null, cookie: "", caches: [] });
  assert.deepEqual(otherCookies.map((c) => c.value), ["keep"], "other origins are untouched");
});

test("ephemeral: the old storage list left Cache Storage behind", async () => {
  // The previous code asked for "caches", which Electron silently ignores.
  const s = await server();
  const ses = freshSession();
  const { win, wc } = await openSite({ config: {}, url: s.url("/blank.html"), ses });
  await seedStorage(wc);
  await ses.clearStorageData({
    origin: new URL(s.url()).origin,
    storages: ["cookies", "localstorage", "caches", "indexdb", "websql", "serviceworkers"],
  });
  await reload(wc);
  const after = await readStorage(wc);
  win.destroy();
  assert.deepEqual(after.caches, ["site-cache"]);
});
