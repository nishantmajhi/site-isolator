const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { validateSiteConfig, loadSiteConfig } = require("../../src/main/site-config");

const SITES_DIR = path.join(__dirname, "..", "..", "sites");
const minimal = { appTitle: "Test", url: "https://www.example.com" };

test("every config in sites/ (including the template) is valid", () => {
  const files = fs.readdirSync(SITES_DIR).filter((f) => f.endsWith(".js"));
  assert.ok(files.length >= 3);
  for (const file of files) {
    const id = file.startsWith("_") ? file.slice(1, -3) : file.slice(0, -3);
    assert.doesNotThrow(() => validateSiteConfig(require(path.join(SITES_DIR, file)), { id }), file);
  }
});

test("defaults are filled in", () => {
  const cfg = validateSiteConfig(minimal, { id: "test" });
  assert.equal(cfg.id, "test");
  assert.equal(cfg.appId, "com.siteisolator.test");
  assert.equal(cfg.target, null);
  assert.deepEqual(cfg.hideSelectors, []);
  assert.equal(cfg.css, "");
  assert.equal(cfg.multiPage, false);
  assert.equal(cfg.pageManagerLabel, "Manage Pages…");
  assert.deepEqual(cfg.clearOrigins, []);
  assert.ok(Object.isFrozen(cfg));
});

test("ephemeral without clearOrigins forgets the site's own origin", () => {
  const cfg = validateSiteConfig({ ...minimal, url: "https://www.example.com/start", ephemeral: true });
  assert.deepEqual(cfg.clearOrigins, ["https://www.example.com"]);
});

test("a validated config validates again unchanged (the generated snapshot)", () => {
  for (const name of ["notices", "distraction-free-youtube"]) {
    const once = validateSiteConfig(require(path.join(SITES_DIR, `${name}.js`)), { id: name });
    const twice = validateSiteConfig(JSON.parse(JSON.stringify(once)));
    assert.deepEqual(twice, once);
  }
});

test("unknown keys are rejected so typos can't fail silently", () => {
  assert.throws(() => validateSiteConfig({ ...minimal, hideSelector: ["x"] }), /Unknown key `hideSelector`/);
});

test("the removed scrollLock option explains what replaced it", () => {
  assert.throws(() => validateSiteConfig({ ...minimal, scrollLock: {} }), /scrollLock` was removed.*css/s);
});

test("all problems are reported together", () => {
  let error;
  try {
    validateSiteConfig({ url: "ftp://x", hideSelectors: "header", blockPaths: ["shorts"], ephemeral: "yes" }, { id: "bad" });
  } catch (err) {
    error = err;
  }
  assert.ok(error);
  assert.match(error.message, /Site config "bad" is invalid/);
  assert.match(error.message, /appTitle/);
  assert.match(error.message, /`url`/);
  assert.match(error.message, /hideSelectors/);
  assert.match(error.message, /blockPaths/);
  assert.match(error.message, /ephemeral/);
});

test("field-level checks", () => {
  const bad = (extra, pattern) => assert.throws(() => validateSiteConfig({ ...minimal, ...extra }), pattern);
  bad({ appId: "not an id" }, /appId/);
  bad({ target: "" }, /target/);
  bad({ exceptions: ["#x"] }, /exceptions` has no effect without `target/);
  bad({ hideSelectors: ["a { color: red } b"] }, /contains "\{" or "\}"/);
  bad({ css: 1 }, /`css`/);
  bad({ hideByText: [{ selector: "div" }] }, /hideByText/);
  bad({ blockPaths: ["/"], url: "https://www.example.com/" }, /blockPaths/); // "/" has no segments: never matches
  bad({ url: "https://www.example.com/shorts/x", blockPaths: ["/shorts"] }, /`url` is itself matched/);
  bad({ loginUrl: "javascript:alert(1)" }, /loginUrl/);
  bad({ ephemeral: true, clearOrigins: ["https://www.example.com/path"] }, /bare origin/);
  bad({ clearOrigins: ["https://www.example.com"] }, /no effect unless `ephemeral/);
  bad({ pageManagerLabel: "" }, /pageManagerLabel/);
});

test("loginUrl may contain the {home} placeholder", () => {
  const cfg = validateSiteConfig({ ...minimal, loginUrl: "https://www.example.com/login?next={home}" });
  assert.equal(cfg.loginUrl, "https://www.example.com/login?next={home}");
});

test("loadSiteConfig takes the id from the file name and re-reads the file", (t) => {
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "site-config-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "my-site.js");
  fs.writeFileSync(file, `module.exports = ${JSON.stringify(minimal)};`);
  assert.equal(loadSiteConfig(file).id, "my-site");
  fs.writeFileSync(file, `module.exports = ${JSON.stringify({ ...minimal, appTitle: "Changed" })};`);
  assert.equal(loadSiteConfig(file).appTitle, "Changed");
});
