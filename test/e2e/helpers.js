// Shared helpers for the Electron tests: a local HTTP server for fixtures,
// site windows built with the app's real createSiteWindow, and polling.

const fs = require("fs");
const http = require("http");
const path = require("path");
const { session } = require("electron");
const { validateSiteConfig } = require("../../src/main/site-config");
const { createSiteWindow } = require("../../src/main/site-window");
const { applyPermissionPolicy } = require("../../src/main/session-policy");

const FIXTURES = path.join(__dirname, "fixtures");

// Serves test/e2e/fixtures/<name> at /<name>; any other path serves
// index.html's sibling `fallback.html`, so SPA-style URLs (/blocked/x)
// still get a page. Extra routes can be added with server.route().
async function startServer() {
  const routes = new Map();
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://x").pathname;
    if (routes.has(pathname)) return routes.get(pathname)(req, res);
    const file = path.join(FIXTURES, pathname.replace(/^\/+/, ""));
    const target = file.startsWith(FIXTURES) && fs.existsSync(file) && fs.statSync(file).isFile()
      ? file
      : path.join(FIXTURES, "fallback.html");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    fs.createReadStream(target).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    port,
    // 127.0.0.1 is "the site"; localhost is a different site (for
    // same-site vs external checks).
    url: (p = "/") => `http://127.0.0.1:${port}${p}`,
    otherSiteUrl: (p = "/") => `http://localhost:${port}${p}`,
    route: (p, handler) => routes.set(p, handler),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

let partitionCounter = 0;
function freshSession() {
  const ses = session.fromPartition(`e2e-${process.pid}-${++partitionCounter}`);
  applyPermissionPolicy(ses);
  return ses;
}

// Opens `url` in a hidden window wired exactly like the app's main window.
async function openSite({ config: overrides, url, siteUrl, ses = freshSession() }) {
  const config = validateSiteConfig({ appTitle: "E2E", url: siteUrl || url, ...overrides });
  const opened = [];
  const win = createSiteWindow({
    config,
    session: ses,
    url,
    title: "E2E Window",
    getHomeUrl: () => config.url,
    openExternal: (u) => opened.push(u),
    log: { info() {}, warn() {}, error() {} },
    windowOptions: { show: false, webPreferences: { backgroundThrottling: false } },
  });
  await onceLoaded(win.webContents);
  return { win, wc: win.webContents, opened, config, ses };
}

function onceLoaded(wc) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      wc.removeListener("did-finish-load", ok);
      wc.removeListener("did-fail-load", fail);
    };
    const ok = () => {
      cleanup();
      resolve();
    };
    const fail = (e, code, desc, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      cleanup();
      reject(new Error(`load failed: ${desc} ${url}`));
    };
    wc.on("did-finish-load", ok);
    wc.on("did-fail-load", fail);
  });
}

// Runs fn(...args) in the page and returns its (JSON-cloneable) result.
function evaluate(wc, fn, ...args) {
  return wc.executeJavaScript(`(${fn.toString()})(...${JSON.stringify(args)})`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, { timeout = 5000, interval = 50, message = "condition" } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await check();
    if (last) return last;
    await sleep(interval);
  }
  throw new Error(`timed out waiting for ${message} (last value: ${JSON.stringify(last)})`);
}

// Waits for the page scripts' first pass (they are injected at dom-ready,
// asynchronously).
function waitForPageScript(wc) {
  return waitFor(() => evaluate(wc, () => typeof window.__siteIsolator === "object"), {
    message: "page script injection",
  });
}

// In-page helpers, passed to evaluate(): visibility as the user sees it.
function pageVisibility(selectors) {
  const out = {};
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    out[selector] = !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  }
  return out;
}

module.exports = {
  startServer,
  freshSession,
  openSite,
  onceLoaded,
  evaluate,
  waitFor,
  waitForPageScript,
  pageVisibility,
  sleep,
};
