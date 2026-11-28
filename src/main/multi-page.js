// Keeps the main window in step with the pages store for `multiPage: true`
// sites. After any change (add, edit, delete, switch), sync() makes the
// window show the active page: it reloads only when the active page or its
// URL actually changed, and just updates the title for a rename. Deleting the
// active page therefore moves the window to the new active page, and
// renaming a page doesn't throw away your scroll position.

function windowTitle(appTitle, pageName) {
  return pageName ? `${appTitle} - ${pageName}` : appTitle;
}

function createPageSync({ store, appTitle, getWindow }) {
  let shown = null; // { id, url } of the page the window was last pointed at

  return {
    // Call once the window has been created with `active.url`.
    markShown(page) {
      shown = { id: page.id, url: page.url };
    },

    sync() {
      const active = store.getActive();
      const win = getWindow();
      if (!win || win.isDestroyed()) return active;
      win.setTitle(windowTitle(appTitle, active.name));
      if (!shown || shown.id !== active.id || shown.url !== active.url) {
        win.loadURL(active.url);
        shown = { id: active.id, url: active.url };
      }
      return active;
    },
  };
}

module.exports = { createPageSync, windowTitle };
