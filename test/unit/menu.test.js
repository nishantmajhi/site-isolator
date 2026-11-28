const test = require("node:test");
const assert = require("node:assert/strict");
const { buildMenuTemplate } = require("../../src/main/menu");

function recordingActions() {
  const calls = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  return {
    calls,
    actions: {
      openPageManager: record("openPageManager"),
      switchPage: record("switchPage"),
      goBack: record("goBack"),
      goForward: record("goForward"),
      goHome: record("goHome"),
      logIn: record("logIn"),
    },
  };
}

const find = (items, label) => items.find((item) => item.label === label);

test("single-page site: File has only Exit, plus Edit, View and Go", () => {
  const { actions } = recordingActions();
  const template = buildMenuTemplate({ platform: "win32", multiPage: false, hasLogin: false, actions });
  assert.deepEqual(
    template.map((m) => m.label || m.role),
    ["File", "editMenu", "viewMenu", "Go"],
  );
  assert.deepEqual(template[0].submenu.map((i) => i.label), ["Exit"]);
  assert.deepEqual(find(template, "Go").submenu.map((i) => i.label), ["Back", "Forward", "Home"]);
});

test("multi-page site lists pages as radio items and wires the actions", () => {
  const { actions, calls } = recordingActions();
  const template = buildMenuTemplate({
    platform: "win32",
    multiPage: true,
    pageManagerLabel: "Manage Facebook Pages…",
    pages: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ],
    activeId: "b",
    hasLogin: true,
    actions,
  });
  const file = template[0].submenu;
  assert.equal(file[0].label, "Manage Facebook Pages…");
  const switcher = find(file, "Switch Page");
  assert.equal(switcher.enabled, true);
  assert.deepEqual(switcher.submenu.map((i) => [i.label, i.type, i.checked]), [
    ["A", "radio", false],
    ["B", "radio", true],
  ]);
  file[0].click();
  switcher.submenu[0].click();
  const go = find(template, "Go").submenu;
  find(go, "Log In…").click();
  find(go, "Home").click();
  assert.deepEqual(calls, [["openPageManager"], ["switchPage", "a"], ["logIn"], ["goHome"]]);
});

test("Switch Page is disabled with a single page", () => {
  const { actions } = recordingActions();
  const template = buildMenuTemplate({
    platform: "linux",
    multiPage: true,
    pageManagerLabel: "Manage Pages…",
    pages: [{ id: "a", name: "A" }],
    activeId: "a",
    actions,
  });
  assert.equal(find(template[0].submenu, "Switch Page").enabled, false);
});

test("macOS gets the app menu, Cmd shortcuts, and no Exit item", () => {
  const { actions } = recordingActions();
  const single = buildMenuTemplate({ platform: "darwin", multiPage: false, actions });
  assert.equal(single[0].role, "appMenu");
  assert.ok(!find(single, "File"), "an empty File menu is left out");
  assert.equal(find(find(single, "Go").submenu, "Back").accelerator, "Cmd+[");

  const multi = buildMenuTemplate({ platform: "darwin", multiPage: true, pageManagerLabel: "M", pages: [], actions });
  assert.deepEqual(find(multi, "File").submenu.map((i) => i.label), ["M", "Switch Page"]);
});
