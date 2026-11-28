// Runs first in uBlock Origin's background page. src/main/ad-blocker.js
// inserts it into the app's own copy of the extension.
//
// Electron implements only part of Chrome's extension API. uBlock touches
// several of the missing namespaces while it starts up, without checking
// that they exist: browserAction (toolbar badge), contextMenus (right-click
// menu), privacy (browser settings), windows (window focus) and
// webNavigation (frame bookkeeping). The first one throws, uBlock stops
// initialising before it registers its request filters, and nothing is ever
// blocked.
//
// These stand-ins let startup finish. They do nothing: this app has no
// toolbar, context menu or settings for uBlock to drive, and uBlock treats
// "no frame/window info" (null) as a normal answer.

(() => {
  const event = () => ({
    addListener() {},
    removeListener() {},
    hasListener: () => false,
    hasListeners: () => false,
  });
  // Supports both calling styles: callback last, or returned promise.
  const answer = (value) => (...args) => {
    const callback = args.find((arg) => typeof arg === "function");
    if (callback) {
      callback(value);
      return undefined;
    }
    return Promise.resolve(value);
  };

  if (!chrome.browserAction) {
    chrome.browserAction = {
      setBadgeBackgroundColor: answer(),
      setBadgeTextColor: answer(),
      setBadgeText: answer(),
      setIcon: answer(),
      setTitle: answer(),
      onClicked: event(),
    };
  }

  if (!chrome.webNavigation) {
    chrome.webNavigation = {
      getFrame: answer(null),
      getAllFrames: answer(null),
      onCommitted: event(),
      onCreatedNavigationTarget: event(),
      onDOMContentLoaded: event(),
    };
  }

  if (!chrome.contextMenus) {
    let nextId = 1;
    chrome.contextMenus = {
      create: (properties, callback) => {
        if (callback) callback();
        return (properties && properties.id) || nextId++;
      },
      update: answer(),
      remove: answer(),
      removeAll: answer(),
      onClicked: event(),
    };
  }

  if (!chrome.privacy) {
    const setting = () => ({ get: answer({ value: undefined }), set: answer(), clear: answer(), onChange: event() });
    chrome.privacy = {
      network: { networkPredictionEnabled: setting(), webRTCIPHandlingPolicy: setting() },
      websites: { hyperlinkAuditingEnabled: setting() },
    };
  }

  // Element hiding ("cosmetic filtering": hiding ad slots and placeholders
  // that network blocking leaves empty) goes through tabs.insertCSS, which
  // Electron lacks. It does have tabs.executeScript, so add and remove the
  // CSS as a <style> element from a content script instead.
  if (chrome.tabs && typeof chrome.tabs.insertCSS !== "function" && typeof chrome.tabs.executeScript === "function") {
    const styleCode = (css, add) =>
      `(${(text, adding) => {
        const root = document.documentElement;
        if (!root) return;
        const existing = [...document.querySelectorAll("style[data-ublock-css]")].find((el) => el.textContent === text);
        if (existing && !adding) existing.remove();
        if (!existing && adding) {
          const style = document.createElement("style");
          style.setAttribute("data-ublock-css", "");
          style.textContent = text;
          (document.head || root).appendChild(style);
        }
      }})(${JSON.stringify(css)}, ${add})`;
    const viaScript = (add) => (tabId, details, callback) => {
      const done = () => {
        void chrome.runtime.lastError; // a closed tab or frame is not an error here
        if (callback) callback();
      };
      if (!details || typeof details.code !== "string") return done();
      chrome.tabs.executeScript(
        tabId,
        {
          code: styleCode(details.code, add),
          allFrames: !!details.allFrames,
          frameId: details.frameId,
          matchAboutBlank: !!details.matchAboutBlank,
          runAt: details.runAt || "document_start",
        },
        done,
      );
    };
    chrome.tabs.insertCSS = viaScript(true);
    chrome.tabs.removeCSS = viaScript(false);
  }

  if (!chrome.windows) {
    chrome.windows = {
      WINDOW_ID_NONE: -1,
      WINDOW_ID_CURRENT: -2,
      get: answer(null),
      create: answer(null),
      update: answer(null),
      onFocusChanged: event(),
      onRemoved: event(),
    };
  }
})();
