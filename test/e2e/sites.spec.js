// The real site configs (sites/*.js) against fixtures that reproduce the
// markup measured on the live sites. If Facebook or YouTube change their
// markup, update the fixture from the live site first, then the config.

const assert = require("node:assert/strict");
const { test } = require("./harness");
const { startServer, openSite, evaluate, waitForPageScript, pageVisibility, sleep } = require("./helpers");

const notices = require("../../sites/notices");
const youtube = require("../../sites/distraction-free-youtube");

let serverPromise = null;
const server = () => (serverPromise = serverPromise || startServer());

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
const noticesPageConfig = pick(notices, ["hideSelectors", "css"]);
const youtubePageConfig = pick(youtube, ["target", "exceptions", "hideSelectors", "hideByText"]);

function layout() {
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), center: Math.round(r.left + r.width / 2) };
  };
  return {
    viewportCenter: Math.round(document.documentElement.clientWidth / 2),
    main: rect("#fb-main"),
    feed: rect("#fb-feed"),
    post: rect("#fb-post-1"),
  };
}

for (const variant of ["logged-in", "logged-out"]) {
  test(`notices (${variant}): only the feed is left, flush with the top and centred`, async () => {
    const { win, wc } = await openSite({ config: noticesPageConfig, url: (await server()).url(`/facebook-${variant}.html`) });
    const v = await evaluate(wc, pageVisibility, [
      "#fb-nav", "#fb-header", "#fb-tabs", "#fb-side", "#fb-feed", "#fb-post-1",
    ]);
    const box = await evaluate(wc, layout);
    win.destroy();
    assert.deepEqual(v, {
      "#fb-nav": false,
      "#fb-header": false,
      "#fb-tabs": false,
      "#fb-side": false,
      "#fb-feed": true,
      "#fb-post-1": true,
    });
    assert.equal(box.main.top, 0, "no blank strip where the top bar was");
    assert.ok(Math.abs(box.feed.center - box.viewportCenter) <= 1, "feed is centred once the side column is gone");
  });
}

test("notices (logged-in): posts keep every part, including reactions and comments", async () => {
  const { win, wc } = await openSite({ config: noticesPageConfig, url: (await server()).url("/facebook-logged-in.html") });
  const v = await evaluate(wc, pageVisibility, [
    "#fb-featured", "#fb-posts-header", "#fb-reactions-1", "#fb-comments-1", "#fb-comment-1", "#fb-post-2", "#fb-messenger",
  ]);
  win.destroy();
  assert.deepEqual(v, {
    "#fb-featured": true,
    "#fb-posts-header": true,
    // A selector anchored on role="article" hid this bar: logged in,
    // role="article" marks comments, not posts.
    "#fb-reactions-1": true,
    "#fb-comments-1": true,
    "#fb-comment-1": true,
    "#fb-post-2": true,
    "#fb-messenger": false,
  });
});

test("notices: the fixture reproduces Facebook's reserved gap without the css fix", async () => {
  // Guards the fixture itself: if this fails, the tests above prove nothing.
  const { win, wc } = await openSite({
    config: { hideSelectors: notices.hideSelectors },
    url: (await server()).url("/facebook-logged-in.html"),
  });
  const box = await evaluate(wc, layout);
  win.destroy();
  assert.equal(box.main.top, 56);
});

test("youtube: the watch page keeps player, search, title, and popups only", async () => {
  const { win, wc } = await openSite({ config: youtubePageConfig, url: (await server()).url("/youtube-watch.html") });
  await waitForPageScript(wc);
  const v = await evaluate(wc, pageVisibility, [
    "#movie_player", "#masthead-container", "ytd-watch-metadata", "#secondary", "ytd-comments", "#guide", "#mini-guide",
  ]);
  const popupsHidden = await evaluate(wc, () => document.getElementById("popups").hasAttribute("data-site-isolator-hidden"));
  win.destroy();
  assert.deepEqual(v, {
    "#movie_player": true,
    "#masthead-container": true,
    "ytd-watch-metadata": true,
    "#secondary": false,
    "ytd-comments": false,
    "#guide": false,
    "#mini-guide": false,
  });
  assert.equal(popupsHidden, false, "menus and the 'Continue watching?' dialog live here");
});

async function theaterMode(wc) {
  await evaluate(wc, () => {
    document.querySelector("ytd-watch-flexy").setAttribute("theater", "");
    document.getElementById("player-full-bleed-container").appendChild(document.getElementById("player-container"));
  });
  await sleep(250);
}

test("youtube: isolation keeps working in theater mode, where the player moves", async () => {
  const { win, wc } = await openSite({ config: youtubePageConfig, url: (await server()).url("/youtube-watch.html") });
  await waitForPageScript(wc);
  await theaterMode(wc);
  const v = await evaluate(wc, pageVisibility, ["#movie_player", "ytd-watch-metadata", "#secondary"]);
  win.destroy();
  assert.deepEqual(v, { "#movie_player": true, "ytd-watch-metadata": true, "#secondary": false });
});

test("youtube: the old target (#player-container-outer) stops isolating in theater mode", async () => {
  // Documents why the target changed: in theater mode the container is
  // left empty inside a hidden #player, so no rendered match exists and
  // isolation silently switched itself off (recommendations came back).
  const { win, wc } = await openSite({
    config: { ...youtubePageConfig, target: "ytd-watch-flexy #player-container-outer" },
    url: (await server()).url("/youtube-watch.html"),
  });
  await waitForPageScript(wc);
  await theaterMode(wc);
  const v = await evaluate(wc, pageVisibility, ["#secondary"]);
  win.destroy();
  assert.equal(v["#secondary"], true);
});

test("youtube: search results lose Shorts shelves, single Shorts, the Shorts chip and nav entry", async () => {
  const { win, wc } = await openSite({ config: youtubePageConfig, url: (await server()).url("/youtube-results.html") });
  await waitForPageScript(wc);
  const v = await evaluate(wc, pageVisibility, [
    "#chip-all", "#chip-shorts", "#chip-live", "#video-1", "#shorts-shelf", "#video-short", "#mini-home", "#mini-shorts",
  ]);
  win.destroy();
  assert.deepEqual(v, {
    "#chip-all": true,
    "#chip-shorts": false,
    "#chip-live": true,
    "#video-1": true,
    "#shorts-shelf": false,
    "#video-short": false,
    "#mini-home": true,
    // Matched by href, so it works with a non-English label ("Kurzvideos").
    "#mini-shorts": false,
  });
});
