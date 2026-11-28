// Navigation guards and permissions on a real webContents.

const assert = require("node:assert/strict");
const { BrowserWindow } = require("electron");
const { test } = require("./harness");
const { startServer, openSite, evaluate, waitFor, sleep } = require("./helpers");

let serverPromise = null;
const server = () => (serverPromise = serverPromise || startServer());

async function navSite() {
  const s = await server();
  const site = await openSite({ config: { blockPaths: ["/blocked"] }, url: s.url("/nav.html") });
  return { ...site, s };
}

const click = (wc, id) => evaluate(wc, (elementId) => document.getElementById(elementId).click(), id);

test("navigation: a link to a blocked path is cancelled", async () => {
  const { win, wc, s } = await navSite();
  await click(wc, "blocked");
  await sleep(400);
  const url = wc.getURL();
  win.destroy();
  assert.equal(url, s.url("/nav.html"));
});

test("navigation: segment matching lets look-alike paths through", async () => {
  const { win, wc, s } = await navSite();
  await click(wc, "blocked-lookalike");
  await waitFor(() => wc.getURL() === s.url("/blockedness"), { message: "navigation to /blockedness" });
  win.destroy();
});

test("navigation: an in-page (pushState) route change to a blocked path is undone", async () => {
  const { win, wc, s } = await navSite();
  await evaluate(wc, () => history.pushState({}, "", "/blocked/spa"));
  await waitFor(() => wc.getURL() === s.url("/nav.html"), { message: "going back from /blocked/spa" });
  win.destroy();
});

test("navigation: target=_blank to the same site opens in the same window", async () => {
  const { win, wc, s, opened } = await navSite();
  const windowsBefore = BrowserWindow.getAllWindows().length;
  await click(wc, "blank-same");
  await waitFor(() => wc.getURL() === s.url("/popup-target"), { message: "same-window navigation" });
  const windowsAfter = BrowserWindow.getAllWindows().length;
  win.destroy();
  assert.equal(windowsAfter, windowsBefore, "no new window");
  assert.deepEqual(opened, []);
});

test("navigation: target=_blank to another site goes to the system browser", async () => {
  const { win, wc, s, opened } = await navSite();
  const windowsBefore = BrowserWindow.getAllWindows().length;
  await click(wc, "blank-ext");
  await waitFor(() => opened.length === 1, { message: "openExternal" });
  const url = wc.getURL();
  const windowsAfter = BrowserWindow.getAllWindows().length;
  win.destroy();
  assert.deepEqual(opened, [s.otherSiteUrl("/ext")]);
  assert.equal(url, s.url("/nav.html"));
  assert.equal(windowsAfter, windowsBefore);
});

test("navigation: window.open to a blocked path does nothing", async () => {
  const { win, wc, s, opened } = await navSite();
  const result = await evaluate(wc, () => window.open("/blocked/2") === null);
  await sleep(300);
  const url = wc.getURL();
  win.destroy();
  assert.equal(result, true);
  assert.equal(url, s.url("/nav.html"));
  assert.deepEqual(opened, []);
});

test("permissions: notifications, location and camera are refused", async () => {
  const { win, wc } = await navSite();
  const answers = await wc.executeJavaScript(`(async () => ({
    notification: await Notification.requestPermission(),
    geolocation: await new Promise((resolve) =>
      navigator.geolocation.getCurrentPosition(() => resolve("granted"), (err) => resolve(err.code === err.PERMISSION_DENIED ? "denied" : "error:" + err.code))),
    camera: await navigator.mediaDevices.getUserMedia({ video: true }).then(() => "granted", (err) => err.name),
  }))()`);
  win.destroy();
  assert.equal(answers.notification, "denied");
  assert.equal(answers.geolocation, "denied");
  assert.notEqual(answers.camera, "granted");
});
