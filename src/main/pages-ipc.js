// IPC surface for the Manage Pages window. Every handler checks the sender
// first: only the Manage Pages window may call these, never the site itself.
//
// Handlers reply { ok: true, value } or { ok: false, error } rather than
// throwing. A throw would make Electron log a stack trace for every typo'd
// URL and wrap the message in "Error invoking remote method ..."; the store's
// messages are written for the user and are passed through as-is.

const CHANNELS = [
  "pages:info",
  "pages:list",
  "pages:getActiveId",
  "pages:add",
  "pages:update",
  "pages:remove",
  "pages:switchTo",
];

function registerPagesIpc({ ipcMain, store, info, isTrustedSender, onChange, onContentHeight }) {
  const handle = (channel, fn, { mutates = false } = {}) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isTrustedSender(event.sender)) return { ok: false, error: "Not allowed" };
      let value;
      try {
        value = fn(...args);
      } catch (err) {
        return { ok: false, error: err.message };
      }
      if (mutates) onChange();
      return { ok: true, value };
    });
  };

  handle("pages:info", () => info);
  handle("pages:list", () => store.list());
  handle("pages:getActiveId", () => store.getActive().id);
  handle("pages:add", (page) => store.add(page), { mutates: true });
  handle("pages:update", (id, page) => store.update(id, page), { mutates: true });
  handle("pages:remove", (id) => store.remove(id), { mutates: true });
  handle("pages:switchTo", (id) => store.setActive(id), { mutates: true });

  const heightListener = (event, height) => {
    if (isTrustedSender(event.sender) && Number.isFinite(height)) onContentHeight(height);
  };
  ipcMain.on("admin:contentHeight", heightListener);

  return function unregister() {
    CHANNELS.forEach((channel) => ipcMain.removeHandler(channel));
    ipcMain.removeListener("admin:contentHeight", heightListener);
  };
}

module.exports = { registerPagesIpc, CHANNELS };
