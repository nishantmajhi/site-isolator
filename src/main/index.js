// Electron entry point (package.json "main"). Wires the modules in this
// folder together; the behaviour itself lives in those modules.

const path = require("path");
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require("electron");

const { loadSiteConfig } = require("./site-config");
const { loadAdBlocker } = require("./ad-blocker");
const { applyPermissionPolicy, cleanUserAgent, clearSiteData } = require("./session-policy");
const { createSiteWindow } = require("./site-window");
const { historyOf } = require("./navigation");
const { buildMenuTemplate } = require("./menu");
const { makeStore } = require("./pages-store");
const { createPageSync, windowTitle } = require("./multi-page");
const { registerPagesIpc } = require("./pages-ipc");
const { openManageWindow, fitToContent } = require("./manage-window");

const ROOT = path.join(__dirname, "..", "..");
const IS_DEV = !app.isPackaged;
const SESSION_PARTITION = "persist:site-isolator";

// A packaged app always runs the config it was built with. In development
// SITE_ISOLATOR_CONFIG can point at any site file (that's what `npm run dev`
// does) and SITE_ISOLATOR_USER_DATA can redirect storage (the tests do).
const CONFIG_PATH =
  (IS_DEV && process.env.SITE_ISOLATOR_CONFIG) || path.join(ROOT, "generated", "current-site.js");

const EXTENSION_DIR = app.isPackaged
  ? path.join(process.resourcesPath, "extensions", "ublock-origin")
  : path.join(ROOT, "extensions", "ublock-origin");

function exitWithError(message) {
  console.error(message);
  app.whenReady().then(() => {
    dialog.showErrorBox("site-isolator", message);
    app.exit(1);
  });
}

function readConfig() {
  try {
    return loadSiteConfig(CONFIG_PATH);
  } catch (err) {
    const missing = err.code === "MODULE_NOT_FOUND" && err.message.includes(path.basename(CONFIG_PATH));
    exitWithError(
      missing
        ? "No site selected. Run `npm run dev <site>`, or `node scripts/set-site.js <site>` and then `npm start`."
        : err.message,
    );
    return null;
  }
}

function main() {
  const config = readConfig();
  if (!config) return;

  // In development every site would otherwise share one "site-isolator"
  // profile (cookies, pages list), unlike the packaged apps.
  if (IS_DEV) {
    app.setPath(
      "userData",
      process.env.SITE_ISOLATOR_USER_DATA || path.join(app.getPath("appData"), "site-isolator-dev", config.id || "site"),
    );
  }

  // Two copies of the same app would fight over the same profile directory.
  // (The lock is per profile, so it must come after the path is final.)
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.userAgentFallback = cleanUserAgent(app.userAgentFallback);

  let mainWindow = null;
  let manageWindow = null;
  let store = null;
  let pageSync = null;

  const managerTitle = config.pageManagerLabel.replace(/(…|\.\.\.)$/, "");
  const homeUrl = () => (store ? store.getActive().url : config.url);
  const liveWindow = (win) => (win && !win.isDestroyed() ? win : null);

  function openExternal(url) {
    shell.openExternal(url).catch((err) => console.error(`[open-external] ${url}:`, err));
  }

  function withContents(fn) {
    return () => {
      const win = liveWindow(mainWindow);
      if (win) fn(win.webContents);
    };
  }

  const actions = {
    openPageManager,
    switchPage(id) {
      store.setActive(id);
      onPagesChanged();
    },
    goBack: withContents((wc) => historyOf(wc).canGoBack() && historyOf(wc).goBack()),
    goForward: withContents((wc) => historyOf(wc).canGoForward() && historyOf(wc).goForward()),
    goHome: withContents((wc) => wc.loadURL(homeUrl())),
    logIn: withContents((wc) => wc.loadURL(config.loginUrl.replace("{home}", encodeURIComponent(homeUrl())))),
  };

  function rebuildMenu() {
    const template = buildMenuTemplate({
      platform: process.platform,
      multiPage: config.multiPage,
      pageManagerLabel: config.pageManagerLabel,
      pages: store ? store.list() : [],
      activeId: store ? store.getActive().id : null,
      hasLogin: !!config.loginUrl,
      actions,
    });
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  }

  function onPagesChanged() {
    pageSync.sync();
    rebuildMenu();
    const win = liveWindow(manageWindow);
    if (win) win.webContents.send("pages:changed");
  }

  function openPageManager() {
    const existing = liveWindow(manageWindow);
    if (existing) {
      existing.focus();
      return;
    }
    manageWindow = openManageWindow({
      parent: liveWindow(mainWindow),
      title: managerTitle,
    });
    manageWindow.on("closed", () => {
      manageWindow = null;
    });
  }

  function createMainWindow(ses) {
    const active = store ? store.getActive() : null;
    mainWindow = createSiteWindow({
      config,
      session: ses,
      url: active ? active.url : config.url,
      title: windowTitle(config.appTitle, active && active.name),
      getHomeUrl: homeUrl,
      openExternal,
    });
    if (active) pageSync.markShown(active);
    mainWindow.on("closed", () => {
      mainWindow = null;
    });
  }

  app.on("second-instance", () => {
    const win = liveWindow(mainWindow);
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(async () => {
    const ses = session.fromPartition(SESSION_PARTITION);
    ses.setUserAgent(cleanUserAgent(ses.getUserAgent()));
    applyPermissionPolicy(ses);
    const adBlocker = await loadAdBlocker(ses, EXTENSION_DIR, {
      cacheDir: path.join(app.getPath("userData"), "ad-blocker"),
    });

    // Wipe leftovers before anything loads, so an ephemeral site never shows
    // a previous session, even after a crash skipped the on-quit wipe.
    if (config.ephemeral) await clearSiteData(ses, config.clearOrigins);

    if (config.multiPage) {
      store = makeStore(app.getPath("userData"), config.url);
      pageSync = createPageSync({ store, appTitle: config.appTitle, getWindow: () => mainWindow });
      registerPagesIpc({
        ipcMain,
        store,
        info: { title: managerTitle, domain: store.allowedDomain },
        isTrustedSender: (sender) => !!liveWindow(manageWindow) && sender === manageWindow.webContents,
        onChange: onPagesChanged,
        onContentHeight: (height) => fitToContent(liveWindow(manageWindow), height),
      });
    }

    createMainWindow(ses);
    rebuildMenu();

    app.on("activate", () => {
      if (!BrowserWindow.getAllWindows().length) createMainWindow(ses);
    });

    if (IS_DEV && process.env.SITE_ISOLATOR_SMOKE_TEST) reportSmokeTest(mainWindow, adBlocker);
  });

  // Ephemeral sites are wiped on the way out too. Quitting waits for the wipe
  // (repeated quit requests while it runs are held, not let through).
  let wipe = null;
  app.on("before-quit", (event) => {
    if (!config.ephemeral || (wipe && wipe.done)) return;
    event.preventDefault();
    if (wipe) return;
    wipe = { done: false };
    clearSiteData(session.fromPartition(SESSION_PARTITION), config.clearOrigins).finally(() => {
      wipe.done = true;
      app.quit();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

// Used by the smoke test in test/e2e/app.spec.js: boots the real app,
// prints what loaded as one JSON line, and quits.
function reportSmokeTest(win, adBlocker) {
  win.webContents.once("did-finish-load", async () => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const page = await win.webContents
      .executeJavaScript("({ title: document.title, scriptInjected: typeof window.__siteIsolator === 'object' })")
      .catch((err) => ({ error: err.message }));
    const report = {
      url: win.webContents.getURL(),
      windowTitle: win.getTitle(),
      userAgent: win.webContents.getUserAgent(),
      adBlocker: adBlocker ? adBlocker.name : null,
      menu: Menu.getApplicationMenu().items.map((item) => item.label),
      page,
    };
    console.log(`SMOKE_TEST ${JSON.stringify(report)}`);
    app.quit();
  });
}

main();
