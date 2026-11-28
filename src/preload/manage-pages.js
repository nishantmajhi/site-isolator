// Preload for the Manage Pages window only; the site's own window has no
// preload at all. Exposes a narrow page-management API as window.pagesAdmin.

const { contextBridge, ipcRenderer } = require("electron");

// The main process replies { ok, value } or { ok: false, error }, where
// error is a message written for the user (see src/main/pages-ipc.js).
async function invoke(channel, ...args) {
  const reply = await ipcRenderer.invoke(channel, ...args);
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}

contextBridge.exposeInMainWorld("pagesAdmin", {
  info: () => invoke("pages:info"),
  list: () => invoke("pages:list"),
  getActiveId: () => invoke("pages:getActiveId"),
  add: (page) => invoke("pages:add", page),
  update: (id, page) => invoke("pages:update", id, page),
  remove: (id) => invoke("pages:remove", id),
  switchTo: (id) => invoke("pages:switchTo", id),
  onPagesChanged: (callback) => {
    const handler = () => callback();
    ipcRenderer.on("pages:changed", handler);
    return () => ipcRenderer.removeListener("pages:changed", handler);
  },
  reportContentHeight: (height) => ipcRenderer.send("admin:contentHeight", height),
});
