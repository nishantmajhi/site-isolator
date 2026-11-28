const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { makeStore, nameFromUrl } = require("../../src/main/pages-store");

const SEED = "https://www.facebook.com/tuocoexam";
const quietLog = { warn() {}, info() {}, error() {} };

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pages-store-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function readJson(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, "pages.json"), "utf-8"));
}

test("first run seeds the store from the site URL", (t) => {
  const dir = tempDir(t);
  const store = makeStore(dir, SEED, { log: quietLog });
  assert.deepEqual(store.list(), [{ id: "seed", name: "tuocoexam", url: SEED }]);
  assert.equal(store.getActive().id, "seed");
  assert.equal(store.allowedDomain, "facebook.com");
  assert.equal(readJson(dir).activeId, "seed");
});

test("add, update, switch and remove persist across store instances", (t) => {
  const dir = tempDir(t);
  const store = makeStore(dir, SEED, { log: quietLog });
  const added = store.add({ name: " Other ", url: "facebook.com/other" });
  assert.equal(added.name, "Other");
  assert.equal(added.url, "https://facebook.com/other");

  store.setActive(added.id);
  store.update(added.id, { name: "Renamed" });

  const reopened = makeStore(dir, SEED, { log: quietLog });
  assert.equal(reopened.getActive().name, "Renamed");
  assert.equal(reopened.list().length, 2);

  reopened.remove(added.id);
  assert.equal(reopened.getActive().id, "seed", "removing the active page activates the first remaining one");
  assert.equal(reopened.list().length, 1);
});

test("add derives a name from the URL when none is given", (t) => {
  const store = makeStore(tempDir(t), SEED, { log: quietLog });
  assert.equal(store.add({ url: "facebook.com/some.page/" }).name, "some.page");
  assert.equal(store.add({ name: "   ", url: "m.facebook.com/x" }).name, "x");
});

test("URLs are validated against the seed's domain and duplicates are refused", (t) => {
  const store = makeStore(tempDir(t), SEED, { log: quietLog });
  assert.throws(() => store.add({ url: "youtube.com/x" }), /Only facebook\.com URLs/);
  assert.throws(() => store.add({ url: "" }), /URL is required/);
  assert.throws(() => store.add(), /URL is required/);
  assert.throws(() => store.add({ url: SEED }), /already saved as "tuocoexam"/);
  const other = store.add({ url: "facebook.com/other" });
  assert.throws(() => store.update(other.id, { url: SEED }), /already saved/);
  // Re-saving a page with its own URL is not a duplicate.
  assert.doesNotThrow(() => store.update(other.id, { url: other.url, name: "Same" }));
});

test("update keeps the old name when given a blank one and tolerates null", (t) => {
  const store = makeStore(tempDir(t), SEED, { log: quietLog });
  assert.equal(store.update("seed", { name: "  " }).name, "tuocoexam");
  assert.equal(store.update("seed", { name: null }).name, "tuocoexam");
});

test("unknown ids and deleting the last page are errors", (t) => {
  const store = makeStore(tempDir(t), SEED, { log: quietLog });
  assert.throws(() => store.update("nope", { name: "x" }), /No page with id nope/);
  assert.throws(() => store.setActive("nope"), /No page with id nope/);
  assert.throws(() => store.remove("nope"), /No page with id nope/);
  assert.throws(() => store.remove("seed"), /last remaining page/);
});

test("a corrupt file is backed up, not silently overwritten", (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, "pages.json"), "{ not json");
  const warnings = [];
  const store = makeStore(dir, SEED, { log: { ...quietLog, warn: (m) => warnings.push(m) } });
  assert.equal(store.list()[0].id, "seed");
  const backups = fs.readdirSync(dir).filter((f) => f.startsWith("pages.json.corrupt-"));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, backups[0]), "utf-8"), "{ not json");
  assert.match(warnings[0], /not valid JSON/);
});

test("invalid entries are dropped and a dangling activeId falls back", (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(
    path.join(dir, "pages.json"),
    JSON.stringify({
      activeId: "gone",
      pages: [{ id: "a", name: "A", url: "https://facebook.com/a" }, { id: 5 }, null],
    }),
  );
  const store = makeStore(dir, SEED, { log: quietLog });
  assert.deepEqual(store.list().map((p) => p.id), ["a"]);
  assert.equal(store.getActive().id, "a");
});

test("an empty page list is treated as unusable and reseeded", (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, "pages.json"), JSON.stringify({ activeId: null, pages: [] }));
  const store = makeStore(dir, SEED, { log: quietLog });
  assert.equal(store.list().length, 1);
});

test("writes are atomic: no temp files are left behind", (t) => {
  const dir = tempDir(t);
  const store = makeStore(dir, SEED, { log: quietLog });
  store.add({ url: "facebook.com/x" });
  assert.deepEqual(fs.readdirSync(dir), ["pages.json"]);
});

test("nameFromUrl", () => {
  assert.equal(nameFromUrl("https://www.facebook.com/"), "www.facebook.com");
  assert.equal(nameFromUrl("https://www.facebook.com/a/b/"), "a/b");
  assert.equal(nameFromUrl("not a url"), "not a url");
});

test("a seed URL written without a trailing slash still counts as a duplicate", (t) => {
  // new URL() adds the slash to a bare origin, so the seed as written in the
  // config and the same page typed into Manage Pages differ as strings.
  const store = makeStore(tempDir(t), "https://www.youtube.com", { log: quietLog });
  assert.throws(() => store.add({ url: "https://www.youtube.com/" }), /already saved as "www.youtube.com"/);
  assert.throws(() => store.add({ url: "www.youtube.com" }), /already saved/);
  const other = store.add({ url: "youtube.com/feed" });
  assert.throws(() => store.update(other.id, { url: "https://www.youtube.com#top" }), /already saved/);
});
