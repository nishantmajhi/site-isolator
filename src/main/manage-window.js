// The Manage Pages window: a small local page (src/renderer/manage-pages)
// with its own preload. The site's window never gets this preload, so the
// site can't reach the page-management API.

const path = require("path");
const { BrowserWindow, screen } = require("electron");

const MIN_HEIGHT = 300;

function openManageWindow({ parent, title, show = true }) {
  const win = new BrowserWindow({
    width: 560,
    height: 560,
    minWidth: 420,
    minHeight: MIN_HEIGHT,
    title,
    show,
    parent: parent || undefined,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "..", "preload", "manage-pages.js"),
    },
  });
  win.setMenuBarVisibility(false);
  // Dropping a link or file on the window would otherwise navigate it, and
  // hand the page-management preload to whatever loaded.
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.loadFile(path.join(__dirname, "..", "renderer", "manage-pages", "index.html"));
  return win;
}

// Grows/shrinks the window to fit its content instead of scrolling
// internally, within 90% of the screen's height.
function fitToContent(win, contentHeight) {
  if (!win || win.isDestroyed()) return;
  const workArea = screen.getDisplayMatching(win.getBounds()).workAreaSize;
  const maxHeight = Math.floor(workArea.height * 0.9);
  const target = Math.min(maxHeight, Math.max(MIN_HEIGHT, Math.ceil(contentHeight) + 2));
  const [width, height] = win.getContentSize();
  if (Math.abs(height - target) > 2) win.setContentSize(width, target);
}

module.exports = { openManageWindow, fitToContent };
