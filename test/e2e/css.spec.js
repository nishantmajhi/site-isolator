// hideSelectors / css injection, as wired by createSiteWindow.

const assert = require("node:assert/strict");
const { test } = require("./harness");
const { startServer, openSite, evaluate, pageVisibility } = require("./helpers");

let serverPromise = null;
const server = () => (serverPromise = serverPromise || startServer());

test("css: hideSelectors win over the site's own !important inline styles", async () => {
  const { win, wc } = await openSite({ config: { hideSelectors: ["#stubborn"] }, url: (await server()).url("/isolate.html") });
  const v = await evaluate(wc, pageVisibility, ["#stubborn"]);
  win.destroy();
  assert.ok(!v["#stubborn"]);
});

test("css: one invalid selector doesn't stop the others from applying", async () => {
  const { win, wc } = await openSite({
    config: { hideSelectors: ["::not-a-thing(", "#footer", "#top:has(> #search)"] },
    url: (await server()).url("/isolate.html"),
  });
  const v = await evaluate(wc, pageVisibility, ["#footer", "#top", "#main"]);
  win.destroy();
  assert.deepEqual(v, { "#footer": false, "#top": false, "#main": true });
});

test("css: styles are in place before the page's own scripts run (no flash)", async () => {
  const s = await server();
  // Stream the page slowly, like a real site over a network: head first,
  // body later. The hide rule must already apply when the body is parsed.
  s.route("/slow", (req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.write("<!DOCTYPE html><html><head><title>slow</title></head><body>");
    setTimeout(() => {
      res.end(
        '<div id="early">x</div><script>window.__earlyDisplay = getComputedStyle(document.getElementById("early")).display;</script></body></html>',
      );
    }, 400);
  });
  const { win, wc } = await openSite({ config: { hideSelectors: ["#early"] }, url: s.url("/slow") });
  const early = await evaluate(wc, () => window.__earlyDisplay);
  win.destroy();
  assert.equal(early, "none");
});

test("css: extra css is injected", async () => {
  const { win, wc } = await openSite({
    config: { css: "#main { outline: 3px solid rgb(255, 0, 0) }" },
    url: (await server()).url("/isolate.html"),
  });
  const outline = await evaluate(wc, () => getComputedStyle(document.getElementById("main")).outlineColor);
  win.destroy();
  assert.equal(outline, "rgb(255, 0, 0)");
});

test("window: keeps the app's title instead of the page's", async () => {
  const { win } = await openSite({ config: {}, url: (await server()).url("/isolate.html") });
  const title = win.getTitle();
  win.destroy();
  assert.equal(title, "E2E Window");
});
