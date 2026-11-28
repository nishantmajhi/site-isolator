const test = require("node:test");
const assert = require("node:assert/strict");
const { registerPagesIpc, CHANNELS } = require("../../src/main/pages-ipc");

function fakeIpcMain() {
  const handlers = new Map();
  const listeners = new Map();
  return {
    handlers,
    listeners,
    handle: (channel, fn) => handlers.set(channel, fn),
    removeHandler: (channel) => handlers.delete(channel),
    on: (channel, fn) => listeners.set(channel, fn),
    removeListener: (channel) => listeners.delete(channel),
  };
}

function setup(storeOverrides = {}) {
  const ipcMain = fakeIpcMain();
  const trusted = { id: "manage-window" };
  const changes = [];
  const heights = [];
  const store = {
    list: () => [{ id: "a" }],
    getActive: () => ({ id: "a" }),
    add: (page) => ({ id: "new", ...page }),
    update: (id, page) => ({ id, ...page }),
    remove: () => [],
    setActive: (id) => ({ id }),
    ...storeOverrides,
  };
  const unregister = registerPagesIpc({
    ipcMain,
    store,
    info: { title: "Manage", domain: "facebook.com" },
    isTrustedSender: (sender) => sender === trusted,
    onChange: () => changes.push(true),
    onContentHeight: (h) => heights.push(h),
  });
  const call = (channel, sender, ...args) => ipcMain.handlers.get(channel)({ sender }, ...args);
  return { ipcMain, trusted, changes, heights, call, unregister };
}

test("registers every channel", () => {
  const { ipcMain } = setup();
  assert.deepEqual([...ipcMain.handlers.keys()].sort(), [...CHANNELS].sort());
});

test("replies { ok, value }; reads don't count as changes, writes do", () => {
  const { trusted, changes, call } = setup();
  assert.deepEqual(call("pages:info", trusted), { ok: true, value: { title: "Manage", domain: "facebook.com" } });
  assert.deepEqual(call("pages:list", trusted), { ok: true, value: [{ id: "a" }] });
  assert.deepEqual(call("pages:getActiveId", trusted), { ok: true, value: "a" });
  assert.equal(changes.length, 0);
  assert.deepEqual(call("pages:add", trusted, { url: "u" }), { ok: true, value: { id: "new", url: "u" } });
  call("pages:update", trusted, "a", { name: "n" });
  call("pages:remove", trusted, "a");
  call("pages:switchTo", trusted, "a");
  assert.equal(changes.length, 4);
});

test("calls from any other sender are refused", () => {
  const { call, changes } = setup();
  const stranger = { id: "site-window" };
  for (const channel of CHANNELS) {
    assert.deepEqual(call(channel, stranger, "a", {}), { ok: false, error: "Not allowed" }, channel);
  }
  assert.equal(changes.length, 0);
});

test("a store error is replied as a message and is not reported as a change", () => {
  const { trusted, changes, call } = setup({
    add() {
      throw new Error("Only facebook.com URLs are supported");
    },
  });
  assert.deepEqual(call("pages:add", trusted, {}), { ok: false, error: "Only facebook.com URLs are supported" });
  assert.equal(changes.length, 0);
});

test("content height is only accepted from the trusted sender, as a number", () => {
  const { ipcMain, trusted, heights } = setup();
  const onHeight = ipcMain.listeners.get("admin:contentHeight");
  onHeight({ sender: trusted }, 420);
  onHeight({ sender: {} }, 999);
  onHeight({ sender: trusted }, "9999");
  onHeight({ sender: trusted }, NaN);
  assert.deepEqual(heights, [420]);
});

test("unregister removes everything", () => {
  const { ipcMain, unregister } = setup();
  unregister();
  assert.equal(ipcMain.handlers.size, 0);
  assert.equal(ipcMain.listeners.size, 0);
});
