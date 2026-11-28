// Whole-app checks: every selector in every site config is valid CSS in
// this Chromium, uBlock Origin actually blocks inside Electron, and the
// real entry point boots.

const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { app, session, webContents } = require("electron");
const { test } = require("./harness");
const { startServer, openSite, evaluate, sleep, waitFor } = require("./helpers");
const { listSites, loadSite } = require("../../scripts/sites");
const { loadAdBlocker } = require("../../src/main/ad-blocker");

const ROOT = path.join(__dirname, "..", "..");
const UBLOCK_DIR = path.join(ROOT, "extensions", "ublock-origin");
const hasUblock = () => (fs.existsSync(path.join(UBLOCK_DIR, "manifest.json")) ? false : "uBlock Origin not installed");

let serverPromise = null;
const server = () => (serverPromise = serverPromise || startServer());

test("sites: every selector in every site config parses in Chromium", async () => {
  const { win, wc } = await openSite({ config: {}, url: (await server()).url("/blank.html") });
  const problems = [];
  for (const name of listSites()) {
    const config = loadSite(name);
    const selectors = [
      ...(config.target ? [config.target] : []),
      ...config.exceptions,
      ...config.hideSelectors,
      ...config.hideByText.map((rule) => rule.selector),
    ];
    const invalid = await evaluate(wc, (list) => list.filter((sel) => {
      try {
        document.querySelector(sel);
        return false;
      } catch {
        return true;
      }
    }), selectors);
    const cssOk = await evaluate(wc, (css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      return sheet.cssRules.length > 0;
    }, config.css || "x{}");
    invalid.forEach((sel) => problems.push(`${name}: ${sel}`));
    if (!cssOk) problems.push(`${name}: css`);
  }
  win.destroy();
  assert.deepEqual(problems, []);
});

// One uBlock instance for all ublock tests: it takes a few seconds to start.
let ublockPromise = null;
function startUblock() {
  if (ublockPromise) return ublockPromise;
  ublockPromise = (async () => {
    const startupErrors = [];
    const onCreated = (event, contents) => {
      if (contents.getType() !== "backgroundPage") return;
      contents.on("console-message", (event) => {
        if (event.level === "error") startupErrors.push(event.message);
      });
    };
    app.on("web-contents-created", onCreated);
    // Extensions only load into persistent sessions (the app uses one too).
    const ses = session.fromPartition(`persist:e2e-ublock-${process.pid}`);
    // Inside the throwaway profile, so it is removed with it.
    const cacheDir = path.join(app.getPath("userData"), "ad-blocker");
    const extension = await loadAdBlocker(ses, UBLOCK_DIR, { cacheDir, log: { warn() {}, error: console.error } });
    const background = () => webContents.getAllWebContents().find((c) => c.getType() === "backgroundPage");
    await waitFor(() => background() && background().executeJavaScript("chrome.webRequest.onBeforeRequest.hasListeners()"), {
      timeout: 20000,
      message: "uBlock to register its request filters",
    });
    app.removeListener("web-contents-created", onCreated);
    // uBlock may reload its background page, so look it up on each use.
    return { ses, extension, background, startupErrors };
  })();
  return ublockPromise;
}

test("ublock: starts inside Electron without errors", async () => {
  const { extension, startupErrors } = await startUblock();
  assert.equal(extension.name, "uBlock Origin");
  // Without src/extension/ublock-compat.js this is
  // "Cannot read properties of undefined (reading 'setBadgeBackgroundColor')"
  // and uBlock never registers its filters.
  assert.deepEqual(startupErrors, []);
}, { skip: hasUblock, timeout: 60000 });

test("ublock: blocks an ad request", async () => {
  const s = await server();
  s.route("/ad-page", (req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end('<!DOCTYPE html><iframe id="ad" src="https://googleads.g.doubleclick.net/pagead/ads?client=test"></iframe>');
  });
  const { ses } = await startUblock();
  const { win, wc } = await openSite({ config: {}, url: s.url("/blank.html"), ses });
  const ERR_BLOCKED_BY_CLIENT = -20;
  let blocked = false;
  wc.on("did-fail-load", (e, code, desc, url, isMainFrame) => {
    if (!isMainFrame && code === ERR_BLOCKED_BY_CLIENT) blocked = true;
  });
  // Filter lists may still be compiling on a first start; retry a while.
  for (let attempt = 0; attempt < 20 && !blocked; attempt++) {
    await wc.loadURL(s.url("/ad-page")).catch(() => {});
    await sleep(1000);
  }
  win.destroy();
  assert.ok(blocked, "the doubleclick iframe was blocked by the extension");
}, { skip: hasUblock, timeout: 60000 });

test("ublock: element hiding works through the insertCSS stand-in", async () => {
  const s = await server();
  s.route("/probe", (req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end('<!DOCTYPE html><div id="probe">ad slot</div><div id="other">content</div>');
  });
  const { ses, background } = await startUblock();
  const { win, wc } = await openSite({ config: {}, url: s.url("/probe"), ses });
  const call = (method) =>
    background().executeJavaScript(
      `new Promise((resolve) => chrome.tabs.${method}(${wc.id}, { code: "#probe { display: none !important; }", frameId: 0 }, resolve))`,
    );
  const display = () => evaluate(wc, () => ["probe", "other"].map((id) => getComputedStyle(document.getElementById(id)).display));
  await call("insertCSS");
  const inserted = await display();
  await call("insertCSS"); // inserting the same CSS twice adds it once
  const styles = await evaluate(wc, () => document.querySelectorAll("style[data-ublock-css]").length);
  await call("removeCSS");
  const removed = await display();
  win.destroy();
  assert.deepEqual(inserted, ["none", "block"]);
  assert.equal(styles, 1);
  assert.deepEqual(removed, ["block", "block"]);
}, { skip: hasUblock, timeout: 60000 });

test("smoke: the real entry point boots a site and reports what loaded", async () => {
  const s = await server();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-"));
  const configFile = path.join(dir, "smoke-site.js");
  fs.writeFileSync(
    configFile,
    `module.exports = ${JSON.stringify({ appTitle: "Smoke Test", url: s.url("/isolate.html"), target: "#target" })};`,
  );
  const env = { ...process.env, SITE_ISOLATOR_CONFIG: configFile, SITE_ISOLATOR_USER_DATA: path.join(dir, "profile"), SITE_ISOLATOR_SMOKE_TEST: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(process.execPath, [ROOT], { env });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const code = await new Promise((resolve) => child.on("exit", resolve));
  fs.rmSync(dir, { recursive: true, force: true });
  const line = output.split(/\r?\n/).find((l) => l.startsWith("SMOKE_TEST "));
  assert.ok(line, `no SMOKE_TEST line (exit ${code}):\n${output}`);
  const report = JSON.parse(line.slice("SMOKE_TEST ".length));
  assert.equal(code, 0);
  assert.equal(report.url, s.url("/isolate.html"));
  assert.equal(report.windowTitle, "Smoke Test");
  assert.equal(report.page.scriptInjected, true);
  assert.deepEqual(report.menu.filter(Boolean), process.platform === "darwin" ? ["Smoke Test", "Edit", "View", "Go"] : ["File", "Edit", "View", "Go"]);
  assert.doesNotMatch(report.userAgent, /Electron|site-isolator|Smoke Test/);
  assert.match(report.userAgent, /Chrome\/\d+\.0\.0\.0 Safari/);
  if (!hasUblock()) assert.equal(report.adBlocker, "uBlock Origin");
}, { timeout: 60000 });
