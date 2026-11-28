const test = require("node:test");
const assert = require("node:assert/strict");
const { createPageSync, windowTitle } = require("../../src/main/multi-page");

function fakeStore(pages, activeId) {
  const state = { pages, activeId };
  return {
    state,
    getActive: () => state.pages.find((p) => p.id === state.activeId),
  };
}

function fakeWindow() {
  return {
    titles: [],
    loads: [],
    destroyed: false,
    setTitle(t) {
      this.titles.push(t);
    },
    loadURL(u) {
      this.loads.push(u);
    },
    isDestroyed() {
      return this.destroyed;
    },
  };
}

test("windowTitle", () => {
  assert.equal(windowTitle("Notices", "TU Exams"), "Notices - TU Exams");
  assert.equal(windowTitle("Notices", null), "Notices");
});

test("renaming the active page updates the title without reloading", () => {
  const store = fakeStore([{ id: "a", name: "A", url: "https://x.com/a" }], "a");
  const win = fakeWindow();
  const sync = createPageSync({ store, appTitle: "App", getWindow: () => win });
  sync.markShown(store.getActive());
  store.state.pages[0].name = "Renamed";
  sync.sync();
  assert.deepEqual(win.titles, ["App - Renamed"]);
  assert.deepEqual(win.loads, []);
});

test("changing the active page's URL, or which page is active, reloads", () => {
  const store = fakeStore(
    [
      { id: "a", name: "A", url: "https://x.com/a" },
      { id: "b", name: "B", url: "https://x.com/b" },
    ],
    "a",
  );
  const win = fakeWindow();
  const sync = createPageSync({ store, appTitle: "App", getWindow: () => win });
  sync.markShown(store.getActive());

  store.state.pages[0].url = "https://x.com/a2";
  sync.sync();
  store.state.activeId = "b";
  sync.sync();
  sync.sync(); // nothing changed since: no extra reload
  assert.deepEqual(win.loads, ["https://x.com/a2", "https://x.com/b"]);
});

test("deleting the active page moves the window to the new active page", () => {
  const store = fakeStore(
    [
      { id: "a", name: "A", url: "https://x.com/a" },
      { id: "b", name: "B", url: "https://x.com/b" },
    ],
    "b",
  );
  const win = fakeWindow();
  const sync = createPageSync({ store, appTitle: "App", getWindow: () => win });
  sync.markShown(store.getActive());
  store.state.pages = store.state.pages.filter((p) => p.id !== "b");
  store.state.activeId = "a";
  sync.sync();
  assert.deepEqual(win.loads, ["https://x.com/a"]);
  assert.deepEqual(win.titles, ["App - A"]);
});

test("does nothing without a live window", () => {
  const store = fakeStore([{ id: "a", name: "A", url: "https://x.com/a" }], "a");
  const win = fakeWindow();
  win.destroyed = true;
  const sync = createPageSync({ store, appTitle: "App", getWindow: () => win });
  assert.equal(sync.sync().id, "a");
  assert.deepEqual(win.loads, []);
  assert.equal(createPageSync({ store, appTitle: "App", getWindow: () => null }).sync().id, "a");
});
