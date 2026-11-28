// target/exceptions isolation and hideByText, in a real Chromium page.

const assert = require("node:assert/strict");
const { test } = require("./harness");
const { buildPageScript } = require("../../src/main/page-scripts");
const { validateSiteConfig } = require("../../src/main/site-config");
const { startServer, openSite, evaluate, waitFor, waitForPageScript, pageVisibility, sleep } = require("./helpers");

let serverPromise = null;
const server = () => (serverPromise = serverPromise || startServer());

async function site(config, page = "/isolate.html") {
  const s = await openSite({ config, url: (await server()).url(page) });
  await waitForPageScript(s.wc);
  return s;
}

const visible = (wc, selectors) => evaluate(wc, pageVisibility, selectors);

// Replaces the page body, then waits for the page script to react.
async function setBody(wc, html) {
  await evaluate(wc, (markup) => {
    document.body.innerHTML = markup;
  }, html);
  await sleep(250);
}

test("isolate: keeps target and exceptions with their ancestors and descendants, hides the rest (any tag)", async () => {
  const { win, wc } = await site({ target: "#target", exceptions: ["#meta"] });
  const v = await visible(wc, [
    "#target", "#target-child", "#stage", "#main", "#app", "#meta",
    "#top", "#nav", "#stage-sibling", "#related", "#paragraph", "#footer",
  ]);
  win.destroy();
  for (const kept of ["#target", "#target-child", "#stage", "#main", "#app", "#meta"]) assert.ok(v[kept], `${kept} visible`);
  // #nav is a custom element and #paragraph a <p>: the old version only hid div/span.
  for (const gone of ["#top", "#nav", "#stage-sibling", "#related", "#paragraph", "#footer"]) assert.ok(!v[gone], `${gone} hidden`);
});

test("isolate: an exception inside the target doesn't hide the target's other children", async () => {
  const { win, wc } = await site({ target: "#target", exceptions: ["#nested-exception"] });
  const v = await visible(wc, ["#target-child", "#nested-exception", "#stage-sibling"]);
  win.destroy();
  assert.ok(v["#target-child"]);
  assert.ok(v["#nested-exception"]);
  assert.ok(!v["#stage-sibling"]);
});

test("isolate: when the target goes away, the site's own inline styles come back intact", async () => {
  const { win, wc } = await site({ target: "#target" });
  assert.ok(!(await visible(wc, ["#related"]))["#related"]);
  await evaluate(wc, () => document.getElementById("target").remove());
  await waitFor(async () => (await visible(wc, ["#related"]))["#related"], { message: "#related to reappear" });
  const related = await evaluate(wc, () => {
    const el = document.getElementById("related");
    return { inline: el.getAttribute("style"), display: getComputedStyle(el).display };
  });
  win.destroy();
  // The old undo() wrote style.display = "", wiping the site's display:flex.
  assert.equal(related.inline, "display: flex");
  assert.equal(related.display, "flex");
});

test("isolate: pages without the target are left alone", async () => {
  const { win, wc } = await site({ target: "#no-such-element" });
  const v = await visible(wc, ["#top", "#related", "#footer"]);
  const hidden = await evaluate(wc, () => window.__siteIsolator.hiddenCount());
  win.destroy();
  assert.deepEqual(Object.values(v), [true, true, true]);
  assert.equal(hidden, 0);
});

test("isolate: a rendered match wins over an earlier, hidden (cached) one", async () => {
  const { win, wc } = await site({ target: ".player" }, "/blank.html");
  await setBody(
    wc,
    `<div id="cache" style="display:none"><div class="player" id="stale">stale</div></div>
     <div id="live-wrap"><div class="player" id="live">live</div></div>
     <div id="other">other</div>`,
  );
  const v = await visible(wc, ["#live", "#other"]);
  win.destroy();
  assert.ok(v["#live"]);
  assert.ok(!v["#other"]);
});

test("isolate: follows the target into a part of the page it had hidden", async () => {
  const { win, wc } = await site({ target: ".player" }, "/blank.html");
  await setBody(
    wc,
    `<div id="a"><div class="player" id="pa">A</div></div>
     <div id="b"><div class="player" id="pb" style="display:none">B</div></div>`,
  );
  assert.ok(!(await visible(wc, ["#b"]))["#b"], "#b is hidden while A is the target");
  // The site switches pages: A's player hides, B's shows (inside hidden #b).
  await evaluate(wc, () => {
    document.getElementById("pa").style.display = "none";
    document.getElementById("pb").style.display = "";
    document.body.appendChild(document.createElement("i")); // a DOM change, as a real switch would make
  });
  await waitFor(async () => (await visible(wc, ["#pb"]))["#pb"], { message: "B's player to show" });
  const v = await visible(wc, ["#a", "#pb"]);
  win.destroy();
  assert.ok(!v["#a"]);
});

test("isolate: keeps up with a page that never stops changing (throttled, not debounced)", async () => {
  const { win, wc } = await site({ target: "#target" });
  await evaluate(wc, () => {
    window.__ticker = setInterval(() => {
      const el = document.createElement("div");
      el.className = "late";
      el.textContent = "late";
      document.body.appendChild(el);
    }, 30);
  });
  await sleep(500);
  // A 150ms debounce would never have run while mutations arrive every 30ms.
  const lateHidden = await evaluate(wc, () => {
    const first = document.querySelector(".late");
    return first.getClientRects().length === 0;
  });
  await evaluate(wc, () => clearInterval(window.__ticker));
  win.destroy();
  assert.ok(lateHidden);
});

test("isolate: injecting twice keeps one controller and one observer", async () => {
  const { win, wc, config } = await site({ target: "#target" });
  await evaluate(wc, () => {
    window.__siteIsolator.marker = "first";
  });
  const before = await evaluate(wc, () => window.__siteIsolator.hiddenCount());
  await wc.executeJavaScript(buildPageScript(validateSiteConfig({ ...config })));
  const after = await evaluate(wc, () => ({ marker: window.__siteIsolator.marker, count: window.__siteIsolator.hiddenCount() }));
  win.destroy();
  assert.equal(after.marker, "first");
  assert.equal(after.count, before);
});

test("isolate: an invalid selector is skipped, not fatal", async () => {
  const { win, wc } = await site({ target: "#target", exceptions: [":::nope", "#meta"] });
  const v = await visible(wc, ["#meta", "#footer"]);
  win.destroy();
  assert.ok(v["#meta"]);
  assert.ok(!v["#footer"]);
});

test("isolate: pause() shows the whole page and resume() re-applies", async () => {
  const { win, wc } = await site({ target: "#target" });
  await evaluate(wc, () => window.__siteIsolator.pause());
  const paused = await visible(wc, ["#footer"]);
  await evaluate(wc, () => document.body.appendChild(document.createElement("i")));
  await sleep(250);
  const stillPaused = await visible(wc, ["#footer"]);
  await evaluate(wc, () => window.__siteIsolator.resume());
  const resumed = await visible(wc, ["#footer"]);
  win.destroy();
  assert.ok(paused["#footer"]);
  assert.ok(stillPaused["#footer"], "DOM changes while paused don't re-hide");
  assert.ok(!resumed["#footer"]);
});

test("hideByText: matches whole text, case- and whitespace-insensitively", async () => {
  const { win, wc } = await site({ hideByText: [{ selector: "chip-x", text: "Shorts" }] }, "/blank.html");
  await setBody(
    wc,
    `<chip-x id="c1"><div>All</div></chip-x>
     <chip-x id="c2"><div>
        Shorts
     </div></chip-x>
     <chip-x id="c3"><div>SHORTS</div></chip-x>
     <chip-x id="c4"><div>Shorts and more</div></chip-x>`,
  );
  const v = await visible(wc, ["#c1", "#c2", "#c3", "#c4"]);
  win.destroy();
  assert.deepEqual(v, { "#c1": true, "#c2": false, "#c3": false, "#c4": true });
});

test("hideByText: re-evaluates when a recycled element's text changes in place", async () => {
  const { win, wc } = await site({ hideByText: [{ selector: "chip-x", text: "Shorts" }] }, "/blank.html");
  await setBody(wc, `<chip-x id="c1"><div>Shorts</div></chip-x><chip-x id="c2"><div>Music</div></chip-x>`);
  assert.deepEqual(await visible(wc, ["#c1", "#c2"]), { "#c1": false, "#c2": true });
  // Frameworks reuse chip elements and just swap the text node's data,
  // which is a characterData mutation, not a childList one.
  await evaluate(wc, () => {
    document.querySelector("#c1 div").firstChild.data = "Music";
    document.querySelector("#c2 div").firstChild.data = "Shorts";
  });
  await sleep(250);
  const v = await visible(wc, ["#c1", "#c2"]);
  win.destroy();
  assert.deepEqual(v, { "#c1": true, "#c2": false });
});

test("isolate: applies at DOM-ready, not after every image and iframe has loaded", async () => {
  const s = await server();
  let imageSent = false;
  s.route("/slow-image", (req, res) => {
    setTimeout(() => {
      imageSent = true;
      res.writeHead(404);
      res.end();
    }, 3000);
  });
  s.route("/slow-resources", (req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end('<!DOCTYPE html><div id="target">keep</div><div id="other">hide</div><img src="/slow-image">');
  });
  const config = validateSiteConfig({ appTitle: "E2E", url: s.url("/"), target: "#target" });
  const { createSiteWindow } = require("../../src/main/site-window");
  const { freshSession } = require("./helpers");
  const win = createSiteWindow({
    config,
    session: freshSession(),
    url: s.url("/slow-resources"),
    title: "E2E",
    getHomeUrl: () => config.url,
    openExternal() {},
    log: { info() {}, warn() {}, error() {} },
    windowOptions: { show: false, webPreferences: { backgroundThrottling: false } },
  });
  const wc = win.webContents;
  await new Promise((resolve) => wc.once("dom-ready", resolve));
  // Inspect through the frame: webContents.executeJavaScript itself waits
  // for loading to finish.
  const hiddenWhileLoading = await waitFor(
    () => wc.mainFrame.executeJavaScript("document.getElementById('other').getClientRects().length === 0"),
    { timeout: 2000, message: "#other hidden during load" },
  ).catch(() => false);
  const stillLoading = !imageSent;
  win.destroy();
  assert.ok(stillLoading, "the check ran while the image was still loading");
  assert.ok(hiddenWhileLoading);
});
