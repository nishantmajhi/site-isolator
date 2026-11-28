const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("events");
const { createNavigationPolicy, attachNavigationGuards } = require("../../src/main/navigation");

const policy = createNavigationPolicy({
  siteUrl: "https://www.facebook.com/tuocoexam",
  blockPaths: ["/reel", "/watch"],
});

test("policy blocks listed paths on the site only", () => {
  assert.ok(policy.isBlocked("https://www.facebook.com/reel/1"));
  assert.ok(policy.isBlocked("https://m.facebook.com/watch/?v=1"));
  assert.ok(!policy.isBlocked("https://www.facebook.com/tuocoexam"));
  assert.ok(!policy.isBlocked("https://www.facebook.com/watchmojo"));
  // Another site's /watch is not this site's Watch section.
  assert.ok(!policy.isBlocked("https://www.youtube.com/watch?v=1"));
});

test("policy routes new windows", () => {
  assert.equal(policy.classifyNewWindow("https://www.facebook.com/other"), "same-window");
  assert.equal(policy.classifyNewWindow("https://www.facebook.com/reel/1"), "deny");
  assert.equal(policy.classifyNewWindow("https://example.com/article"), "external");
  assert.equal(policy.classifyNewWindow("mailto:someone@example.com"), "external");
  assert.equal(policy.classifyNewWindow("file:///C:/Windows/System32/calc.exe"), "deny");
  assert.equal(policy.classifyNewWindow("ms-settings:privacy"), "deny");
  assert.equal(policy.classifyNewWindow("about:blank"), "deny");
});

function fakeContents({ canGoBack = false } = {}) {
  const wc = new EventEmitter();
  wc.loaded = [];
  wc.wentBack = 0;
  wc.loadURL = (url) => wc.loaded.push(url);
  wc.navigationHistory = { canGoBack: () => canGoBack, goBack: () => wc.wentBack++ };
  wc.setWindowOpenHandler = (handler) => {
    wc.openHandler = handler;
  };
  return wc;
}

function attach(wc) {
  const opened = [];
  attachNavigationGuards(wc, {
    policy,
    getHomeUrl: () => "https://www.facebook.com/tuocoexam",
    openExternal: (url) => opened.push(url),
    log: { info() {} },
  });
  return opened;
}

function navigateEvent() {
  return {
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
  };
}

test("full navigations and redirects to blocked paths are cancelled", () => {
  const wc = fakeContents();
  attach(wc);
  for (const eventName of ["will-navigate", "will-redirect"]) {
    const blocked = navigateEvent();
    wc.emit(eventName, blocked, "https://www.facebook.com/reel/1");
    assert.ok(blocked.prevented, eventName);
    const allowed = navigateEvent();
    wc.emit(eventName, allowed, "https://www.facebook.com/other");
    assert.ok(!allowed.prevented, eventName);
  }
});

test("in-page (SPA) navigation to a blocked path goes back when it can", () => {
  const wc = fakeContents({ canGoBack: true });
  attach(wc);
  wc.emit("did-navigate-in-page", {}, "https://www.facebook.com/reel/1", true);
  assert.equal(wc.wentBack, 1);
  assert.deepEqual(wc.loaded, []);
});

test("in-page navigation to a blocked path goes home when there is no history", () => {
  const wc = fakeContents({ canGoBack: false });
  attach(wc);
  wc.emit("did-navigate-in-page", {}, "https://www.facebook.com/watch/", true);
  assert.deepEqual(wc.loaded, ["https://www.facebook.com/tuocoexam"]);
});

test("in-page navigation in subframes or to allowed paths is left alone", () => {
  const wc = fakeContents({ canGoBack: true });
  attach(wc);
  wc.emit("did-navigate-in-page", {}, "https://www.facebook.com/reel/1", false);
  wc.emit("did-navigate-in-page", {}, "https://www.facebook.com/tuocoexam/about", true);
  assert.equal(wc.wentBack, 0);
  assert.deepEqual(wc.loaded, []);
});

test("new windows are never created", () => {
  const wc = fakeContents();
  const opened = attach(wc);
  for (const url of ["https://www.facebook.com/other", "https://example.com/", "file:///etc/passwd"]) {
    assert.deepEqual(wc.openHandler({ url }), { action: "deny" });
  }
  assert.deepEqual(wc.loaded, ["https://www.facebook.com/other"]);
  assert.deepEqual(opened, ["https://example.com/"]);
});

test("falls back to webContents history methods on older Electron", () => {
  // No navigationHistory (Electron < 29), and navigationHistory without
  // canGoBack (Electron 29-31).
  for (const navigationHistory of [undefined, { length: () => 2, getActiveIndex: () => 1 }]) {
    const wc = fakeContents();
    wc.navigationHistory = navigationHistory;
    let back = 0;
    wc.canGoBack = () => true;
    wc.goBack = () => back++;
    attach(wc);
    wc.emit("did-navigate-in-page", {}, "https://www.facebook.com/reel/1", true);
    assert.equal(back, 1);
  }
});
