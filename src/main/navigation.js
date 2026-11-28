// Keeps the main window on the site it was built for.
//
//  - blockPaths: full navigations are cancelled before they happen
//    (will-navigate / will-redirect). Client-side route changes (pushState,
//    which is how Facebook and YouTube move between pages) can't be
//    cancelled, only observed (did-navigate-in-page), so those are undone by
//    going back, or home if there is nothing to go back to.
//  - New windows (target=_blank, window.open): a bare BrowserWindow would
//    have none of this app's hiding or blocking, so none are created.
//    Same-site links open in the main window, other http(s)/mailto links in
//    the system browser, and anything else is dropped.

const { isBlockedUrl, isSameSite, parseHttpUrl } = require("./url-rules");

function createNavigationPolicy({ siteUrl, blockPaths }) {
  function isBlocked(url) {
    return isSameSite(url, siteUrl) && isBlockedUrl(url, blockPaths);
  }

  // "same-window" | "external" | "deny"
  function classifyNewWindow(url) {
    if (parseHttpUrl(url)) {
      if (!isSameSite(url, siteUrl)) return "external";
      return isBlocked(url) ? "deny" : "same-window";
    }
    return /^mailto:/i.test(url) ? "external" : "deny";
  }

  return { isBlocked, classifyNewWindow };
}

// Electron 32 moved canGoBack/goBack/... onto webContents.navigationHistory
// (deprecating the old ones). That object already exists in Electron 29-31
// but without those methods, so test for the method, not the object.
function historyOf(webContents) {
  const history = webContents.navigationHistory;
  return history && typeof history.canGoBack === "function" ? history : webContents;
}

function attachNavigationGuards(webContents, { policy, getHomeUrl, openExternal, log = console }) {
  const cancelIfBlocked = (event, url) => {
    if (policy.isBlocked(url)) {
      event.preventDefault();
      log.info(`[blockPaths] cancelled navigation to ${url}`);
    }
  };
  webContents.on("will-navigate", cancelIfBlocked);
  webContents.on("will-redirect", cancelIfBlocked);

  webContents.on("did-navigate-in-page", (event, url, isMainFrame) => {
    if (!isMainFrame || !policy.isBlocked(url)) return;
    log.info(`[blockPaths] left in-page navigation to ${url}`);
    const history = historyOf(webContents);
    const home = getHomeUrl();
    if (history.canGoBack()) history.goBack();
    else if (!policy.isBlocked(home)) webContents.loadURL(home);
  });

  webContents.setWindowOpenHandler(({ url }) => {
    const kind = policy.classifyNewWindow(url);
    if (kind === "same-window") webContents.loadURL(url);
    else if (kind === "external") openExternal(url);
    else log.info(`[new-window] dropped ${url}`);
    return { action: "deny" };
  });
}

module.exports = { createNavigationPolicy, attachNavigationGuards, historyOf };
