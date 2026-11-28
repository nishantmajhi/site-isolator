const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("vm");
const { validateSiteConfig } = require("../../src/main/site-config");
const { buildSiteStyles, buildPageScript, ISOLATE_ATTR, TEXT_ATTR } = require("../../src/main/page-scripts");

const config = (extra) => validateSiteConfig({ appTitle: "T", url: "https://example.com", ...extra });

test("each hide selector gets its own stylesheet so a bad one can't void the rest", () => {
  const sheets = buildSiteStyles(config({ hideSelectors: ["header", "#ads", "::bogus("] }));
  assert.equal(sheets[0], `[${ISOLATE_ATTR}], [${TEXT_ATTR}] { display: none !important; }`);
  assert.deepEqual(sheets.slice(1), [
    "header { display: none !important; }",
    "#ads { display: none !important; }",
    "::bogus( { display: none !important; }",
  ]);
});

test("extra css comes last, as its own stylesheet", () => {
  const sheets = buildSiteStyles(config({ hideSelectors: ["header"], css: "  :root { --x: 0 }  " }));
  assert.deepEqual(sheets.slice(1), ["header { display: none !important; }", ":root { --x: 0 }"]);
  assert.equal(buildSiteStyles(config({})).length, 1);
});

test("no script is built when the config needs none", () => {
  assert.equal(buildPageScript(config({ hideSelectors: ["header"] })), null);
});

test("the script is valid JavaScript and embeds the options", () => {
  const script = buildPageScript(
    config({ target: "#main", exceptions: ["#nav"], hideByText: [{ selector: "a", text: "Shorts" }] }),
  );
  assert.doesNotThrow(() => new vm.Script(script));
  assert.match(script, /bootSiteIsolator\(\{"target":"#main","exceptions":\["#nav"\]/);
  assert.match(script, /return true;\n\}\)\(\);$/);
});

test("selectors can't break out of the JSON-embedded options", () => {
  const script = buildPageScript(config({ target: '"]); alert(1); (["' }));
  assert.doesNotThrow(() => new vm.Script(script));
  assert.ok(script.includes(JSON.stringify('"]); alert(1); (["')));
});
