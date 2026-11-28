// Creates the main browser window for a site and wires up everything that
// makes it "isolated": injected CSS and scripts, and navigation guards.

const { BrowserWindow } = require("electron");
const { buildSiteStyles, buildPageScript } = require("./page-scripts");
const { createNavigationPolicy, attachNavigationGuards, historyOf } = require("./navigation");

const ERR_ABORTED = -3; // a navigation replaced by another one, or cancelled by us

function attachPageCustomizations(webContents, config, log) {
  const styles = buildSiteStyles(config);
  const script = buildPageScript(config);

  // did-navigate fires as soon as a new document commits, before it renders
  // anything, so hidden elements never flash on screen. insertCSS styles
  // persist for the life of the document, including SPA route changes.
  webContents.on("did-navigate", () => {
    for (const css of styles) {
      webContents.insertCSS(css, { cssOrigin: "user" }).catch((err) => log.error("[css] insertCSS failed:", err));
    }
  });

  // Scripts need the DOM, so they go in at dom-ready; from then on their own
  // MutationObserver keeps up with SPA changes. Injected through the frame:
  // webContents.executeJavaScript would hold the script back until every
  // image and iframe has loaded, leaving the page unfiltered until then.
  if (script) {
    webContents.on("dom-ready", () => {
      webContents.mainFrame
        .executeJavaScript(script)
        .catch((err) => log.error("[page-script] injection failed:", err));
    });
  }
}

function createSiteWindow({
  config,
  session,
  url,
  title,
  getHomeUrl,
  openExternal,
  log = console,
  windowOptions = {},
}) {
  const { webPreferences: extraPreferences, ...extraOptions } = windowOptions;
  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    title,
    ...extraOptions,
    webPreferences: {
      session,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      ...extraPreferences,
    },
  });

  // Keep the app's own title; by default every page load replaces it with
  // the page's <title>.
  win.on("page-title-updated", (event) => event.preventDefault());

  attachPageCustomizations(win.webContents, config, log);
  attachNavigationGuards(win.webContents, {
    policy: createNavigationPolicy({ siteUrl: config.url, blockPaths: config.blockPaths }),
    getHomeUrl,
    openExternal,
    log,
  });

  win.webContents.on("did-fail-load", (event, code, description, validatedURL, isMainFrame) => {
    if (isMainFrame && code !== ERR_ABORTED) {
      log.error(`[did-fail-load] ${validatedURL}: ${description} (${code})`);
    }
  });

  // Mouse back/forward buttons (Windows and Linux).
  win.on("app-command", (event, command) => {
    const history = historyOf(win.webContents);
    if (command === "browser-backward" && history.canGoBack()) history.goBack();
    if (command === "browser-forward" && history.canGoForward()) history.goForward();
  });

  win.loadURL(url);
  return win;
}

module.exports = { createSiteWindow };
