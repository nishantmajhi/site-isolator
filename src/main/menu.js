// Builds the application menu template. Pure (no Electron imports) so the
// structure is unit-testable; index.js passes the result to
// Menu.buildFromTemplate.
//
// Setting an application menu replaces Electron's default one, so anything
// the default provided that the app still needs (copy/paste on macOS, reload,
// DevTools, zoom) has to be listed here explicitly.

function buildMenuTemplate({
  platform,
  multiPage,
  pageManagerLabel,
  pages = [],
  activeId = null,
  hasLogin,
  actions,
}) {
  const isMac = platform === "darwin";
  const template = [];
  if (isMac) template.push({ role: "appMenu" });

  const fileItems = [];
  if (multiPage) {
    fileItems.push(
      { label: pageManagerLabel, accelerator: "CmdOrCtrl+M", click: () => actions.openPageManager() },
      {
        label: "Switch Page",
        enabled: pages.length > 1,
        submenu: pages.map((page) => ({
          label: page.name,
          type: "radio",
          checked: page.id === activeId,
          click: () => actions.switchPage(page.id),
        })),
      },
    );
  }
  if (!isMac) {
    if (fileItems.length) fileItems.push({ type: "separator" });
    fileItems.push({ label: "Exit", accelerator: "CmdOrCtrl+Q", role: "quit" });
  }
  if (fileItems.length) template.push({ label: "File", submenu: fileItems });

  template.push({ role: "editMenu" }, { role: "viewMenu" });

  const goItems = [
    { label: "Back", accelerator: isMac ? "Cmd+[" : "Alt+Left", click: () => actions.goBack() },
    { label: "Forward", accelerator: isMac ? "Cmd+]" : "Alt+Right", click: () => actions.goForward() },
    { label: "Home", accelerator: isMac ? "Cmd+Shift+H" : "Alt+Home", click: () => actions.goHome() },
  ];
  if (hasLogin) goItems.push({ type: "separator" }, { label: "Log In…", click: () => actions.logIn() });
  template.push({ label: "Go", submenu: goItems });

  return template;
}

module.exports = { buildMenuTemplate };
