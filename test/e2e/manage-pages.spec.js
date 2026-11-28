// The Manage Pages window end to end: real preload, real IPC, real store.

const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ipcMain } = require("electron");
const { test } = require("./harness");
const { evaluate, waitFor, onceLoaded, startServer, openSite } = require("./helpers");
const { makeStore } = require("../../src/main/pages-store");
const { registerPagesIpc } = require("../../src/main/pages-ipc");
const { openManageWindow } = require("../../src/main/manage-window");

const SEED = "https://www.facebook.com/tuocoexam";

async function openManager() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "manage-pages-"));
  const store = makeStore(dir, SEED, { log: { warn() {} } });
  const changes = [];
  let win = null;
  const unregister = registerPagesIpc({
    ipcMain,
    store,
    info: { title: "Manage Facebook Pages", domain: store.allowedDomain },
    isTrustedSender: (sender) => !!win && sender === win.webContents,
    onChange: () => {
      changes.push(store.getActive().id);
      if (win && !win.isDestroyed()) win.webContents.send("pages:changed");
    },
    onContentHeight() {},
  });
  win = openManageWindow({ title: "Manage Facebook Pages", show: false });
  await onceLoaded(win.webContents);
  const wc = win.webContents;
  await waitFor(() => evaluate(wc, () => document.querySelectorAll("#pageList li").length > 0), { message: "first render" });
  const close = () => {
    win.destroy();
    unregister();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { wc, store, changes, close };
}

function rows(wc) {
  return evaluate(wc, () =>
    [...document.querySelectorAll("#pageList li")].map((li) => ({
      name: (li.querySelector(".name") || {}).textContent,
      url: (li.querySelector(".page-url") || {}).textContent,
      active: !!li.querySelector(".active-badge") && !li.querySelector(".active-badge").hidden,
      editing: li.classList.contains("editing"),
      switchDisabled: !!li.querySelector(".switch-btn") && li.querySelector(".switch-btn").disabled,
      deleteDisabled: !!li.querySelector(".delete-btn") && li.querySelector(".delete-btn").disabled,
    })),
  );
}

function submitAdd(wc, url, name = "") {
  return evaluate(wc, (u, n) => {
    document.getElementById("newUrl").value = u;
    document.getElementById("newName").value = n;
    document.getElementById("addForm").requestSubmit();
  }, url, name);
}

test("manage pages: shows the seeded page with its title and domain hint", async () => {
  const { wc, close } = await openManager();
  const header = await evaluate(wc, () => ({
    title: document.title,
    heading: document.getElementById("heading").textContent,
    placeholder: document.getElementById("newUrl").placeholder,
  }));
  const list = await rows(wc);
  close();
  assert.deepEqual(header, {
    title: "Manage Facebook Pages",
    heading: "Manage Facebook Pages",
    placeholder: "facebook.com/pagename",
  });
  assert.deepEqual(list, [
    { name: "tuocoexam", url: SEED, active: true, editing: false, switchDisabled: true, deleteDisabled: true },
  ]);
});

test("manage pages: errors are shown as plain messages", async () => {
  const { wc, close } = await openManager();
  await submitAdd(wc, "youtube.com/whatever");
  const error = await waitFor(() => evaluate(wc, () => document.getElementById("error").textContent), {
    message: "error message",
  });
  close();
  // Not "Error invoking remote method 'pages:add': Error: ...".
  assert.equal(error, "Only facebook.com URLs are supported");
});

test("manage pages: add, edit, switch and delete through the UI", async () => {
  const { wc, store, changes, close } = await openManager();

  await submitAdd(wc, "facebook.com/other", "Other Page");
  await waitFor(async () => (await rows(wc)).length === 2, { message: "added row" });
  assert.equal(await evaluate(wc, () => document.getElementById("newUrl").value), "", "form is cleared");

  // Edit the new page's name.
  await evaluate(wc, () => document.querySelectorAll("#pageList .edit-btn")[1].click());
  await waitFor(async () => (await rows(wc)).some((r) => r.editing), { message: "edit form" });
  await evaluate(wc, () => {
    document.querySelector(".edit-name").value = "Renamed";
    document.querySelector(".edit-form").requestSubmit();
  });
  await waitFor(async () => (await rows(wc))[1].name === "Renamed" && !(await rows(wc))[1].editing, { message: "rename" });

  // Switch to it.
  await evaluate(wc, () => document.querySelectorAll("#pageList .switch-btn")[1].click());
  await waitFor(async () => (await rows(wc))[1].active, { message: "switch" });
  assert.equal(store.getActive().name, "Renamed");

  // Delete it (confirm() answered yes).
  await evaluate(wc, () => {
    window.confirm = () => true;
    document.querySelectorAll("#pageList .delete-btn")[1].click();
  });
  await waitFor(async () => (await rows(wc)).length === 1, { message: "delete" });
  const final = await rows(wc);
  close();
  assert.equal(final[0].active, true, "the remaining page becomes active");
  assert.equal(changes.length, 4, "every change is reported to the main process");
});

test("manage pages: the site's own window has no access to the page API", async () => {
  const s = await startServer();
  const { win, wc } = await openSite({ config: {}, url: s.url("/blank.html") });
  const exposed = await evaluate(wc, () => typeof window.pagesAdmin);
  win.destroy();
  await s.close();
  assert.equal(exposed, "undefined");
});
