# site-isolator

Turns a website into a single-purpose desktop app that shows only the parts
you choose. Each app is built from one small config file, blocks ads with
uBlock Origin, and stays on the part of the site it was built for.

Two apps come with it:

- **Notices**: a Facebook Page reduced to its posts, for several Pages you
  switch between.
- **Distraction Free YouTube**: search and watch. No recommendations,
  comments or Shorts, and nothing remembered between launches.

Repository: [github.com/nishantmajhi/site-isolator](https://github.com/nishantmajhi/site-isolator)

## How it works, in one table

A website is a document someone else writes, shown by a program you
control. There are four points where that program, not the site, has the
last word, and site-isolator is an Electron browser that reads each of them
from a config file:

| The browser decides… | So the app can… | Config keys | Mechanism |
| --- | --- | --- | --- |
| what is fetched | skip ads and trackers | *(always on)* | uBlock Origin, loaded into the app's session |
| what is shown | hide what you don't want, or keep only what you do | `hideSelectors`, `css`, `target` + `exceptions`, `hideByText` | CSS injected into every page, plus a small script for what CSS can't express |
| where you can go | keep you on the app's purpose | `blockPaths` | navigation guards in the main process |
| what is remembered | forget everything between launches | `ephemeral`, `clearOrigins` | wiping the site's storage on launch and quit |

Three constraints shaped the code:

1. **Sites change their markup all the time.** Large sites generate class
   names (`x1ja2u2z`) that change with every deploy. Rules here anchor on
   what a site keeps stable for its own reasons: ARIA roles, `data-*`
   attributes, CSS variables and link targets. The included configs were
   measured on the live sites, and the tests replay that markup, so a site
   change shows up as a failing test.
2. **A broken rule should fail small and loudly.** Each hide rule gets its
   own stylesheet, so a typo breaks only that rule. An unknown config key is
   an error, not a silently ignored typo. An invalid selector in the page
   script is skipped with a console warning.
3. **One app, one site, one config.** A packaged app runs only the config
   snapshot built into it and has its own profile folder.

## Requirements

- [Node.js](https://nodejs.org) 22.12 or newer.
- Windows, macOS or Linux. Electron downloads itself (about 100 MB) the
  first time it runs.
- Optional: uBlock Origin, downloaded once by hand (see
  [Ad blocking](#ad-blocking)). Without it the apps work the same, with ads.

## Install and run

```bash
git clone https://github.com/nishantmajhi/site-isolator.git
cd site-isolator
npm install

npm run dev notices              # run a site straight from sites/notices.js
npm run build notices            # package it: an installer in dist/notices/
npm run build notices -- --dir   # an unpacked app folder instead (faster)
```

`npm run dev` reads the site file directly, so you can edit it and
relaunch. `npm run build` validates the site, writes a snapshot of it to
`generated/current-site.js`, and packages that snapshot. `npm run site
<name>` followed by `npm start` runs the snapshot without packaging.

Build targets are set in `package.json`: an NSIS installer on Windows, an
AppImage on Linux, electron-builder's default on macOS. The apps are not
code-signed and use Electron's default icon.

## Included sites

| Site | What it's for | Guide |
| --- | --- | --- |
| `notices` | A Facebook Page's posts and nothing else, for several Pages managed from the File menu. Needs a Facebook login (**Go → Log In…**). | [docs/sites/notices.md](docs/sites/notices.md) |
| `distraction-free-youtube` | Search and watch, with no recommendations, comments or Shorts. Login and history are wiped on every launch. | [docs/sites/distraction-free-youtube.md](docs/sites/distraction-free-youtube.md) |

## Making your own site

1. Copy `sites/_template.js` to `sites/my-site.js`. The file name
   (lowercase letters, digits, dashes) is the site's id. Files starting
   with `_` are never treated as sites.
2. Set `appTitle` and `url`, then pick mechanisms:

   | You want to… | Use |
   | --- | --- |
   | hide specific things on every page | `hideSelectors` |
   | keep one thing and lose everything else, on pages that have it | `target`, plus `exceptions` for anything else to keep |
   | close a gap a hidden element leaves behind | `css`, usually zeroing a CSS variable or offset (the Notices guide has a real one) |
   | hide something that has only its text to identify it | `hideByText` |
   | keep the app out of parts of the site | `blockPaths` |
   | log in after hiding the site's own login link | `loginUrl` |
   | switch between several pages of the site | `multiPage` |
   | forget everything between launches | `ephemeral`, plus `clearOrigins` for sign-in domains |

3. Find selectors in a normal browser's DevTools. Prefer ids and `data-*`
   attributes, then ARIA attributes, then `href` patterns, then element
   names. Avoid generated class names, and avoid visible labels if the site
   is translated.
4. `npm run dev my-site`. A config mistake stops the app with a list of
   every problem found.
5. Worth doing: save the relevant part of the page as a fixture in
   `test/e2e/fixtures/` and add a test to `test/e2e/sites.spec.js`, as the
   included sites do.
6. `npm run build my-site`. The app's name and id come from `appTitle` and
   `appId`; nothing needs adding to `package.json`.

## Configuration reference

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `appTitle` | string | *required* | Window title, and the app's name when packaged. |
| `url` | http(s) URL | *required* | The page the app opens, and **Go → Home**. With `multiPage`, it only seeds the page list. Must not be matched by `blockPaths`. |
| `appId` | reverse-DNS string | `com.siteisolator.<id>` | Packaged app id. Keep it stable: installers use it to recognise upgrades. |
| `hideSelectors` | string[] | `[]` | CSS selectors hidden on every page. May not contain `{` or `}`. |
| `css` | string | `""` | Extra CSS injected on every page. |
| `target` | selector | none | On pages where it matches a rendered element, hide everything except that element, its ancestors and descendants. The first *rendered* match counts. |
| `exceptions` | string[] | `[]` | More elements to keep alongside `target`. An error without `target`. |
| `hideByText` | `{ selector, text }[]` | `[]` | Hide elements matching `selector` whose whole text is `text`, ignoring case and extra whitespace. |
| `blockPaths` | string[] | `[]` | Paths the app refuses to open on its own site, matched as whole path segments anywhere in the path: `"/reel"` blocks `/reel/1` and `/page/reel`, not `/reels` or `/reelnews`. Query strings are ignored. |
| `loginUrl` | URL | none | Adds **Go → Log In…**. `{home}` is replaced by the current home page, URL-encoded. |
| `multiPage` | boolean | `false` | Keep a list of same-site pages, edited from **File → Manage Pages…** (Ctrl/Cmd+M). |
| `pageManagerLabel` | string | `"Manage Pages…"` | Label for that menu item and window. |
| `ephemeral` | boolean | `false` | Wipe cookies, storage, service workers and Cache Storage for `clearOrigins` on launch and on quit, and the whole HTTP cache. |
| `clearOrigins` | origin[] | the `url`'s origin | Origins to wipe, e.g. `"https://accounts.google.com"`. Listing any without `ephemeral` is an error. |

"Same site" means the same base domain: `www.facebook.com` and
`l.facebook.com` are one site. It is decided by a heuristic (the last two
labels, or three for `co.uk`-style country domains), not the full Public
Suffix List.

## What happens at runtime

1. **Config.** The app loads one config and validates it strictly. In
   development that is the site file `npm run dev` points it at; a packaged
   app reads only `generated/current-site.js` and ignores the development
   variables (`SITE_ISOLATOR_*`).
2. **Session.** Each app has one persistent browser profile. Before
   anything loads, the app:
   - sends a plain Chrome user agent (Electron's names itself, and Google
     sign-in and other sites reject it);
   - denies every permission request except fullscreen and clipboard
     writes (Electron grants camera, microphone, location and the rest by
     default);
   - loads uBlock Origin, if present;
   - wipes the ephemeral origins, so a crash that skipped the on-quit wipe
     still starts clean.
3. **Window.** The site runs sandboxed and context-isolated, with no
   preload, so it has no powers a normal web page doesn't have. Only one
   copy of each app runs at a time; starting a second focuses the first.
4. **Every page load.**
   - When a new document commits, before it paints, the hide rules go in as
     *user-origin* stylesheets. User-origin `!important` beats the site's own
     `!important`, inline styles included.
   - At DOM-ready the page script goes in (only if the config uses `target`
     or `hideByText`). It marks elements with an attribute and the
     stylesheet hides marked ones, so the site's own styles are never
     modified. A `MutationObserver`, throttled to one pass per 100 ms, keeps
     up with single-page apps.
5. **Navigation.**
   - Full navigations and redirects to a blocked path are cancelled.
   - In-app route changes (`pushState`, which is how Facebook and YouTube
     move between pages) can't be cancelled, so they are undone by going
     back, or home if there is no history.
   - The app never opens a second window. A link that would open one goes
     to the main window if it is on the same site and not blocked, to your
     default browser if it is an http(s) or `mailto:` link to another site,
     and nowhere otherwise.
   - A link that navigates the main window itself is followed wherever it
     goes, other sites included, unless its path is blocked. Sign-in pages
     such as `accounts.google.com` rely on this.
6. **Pages** (`multiPage`). The list is `pages.json` in the profile folder,
   written atomically. A corrupt file is set aside as
   `pages.json.corrupt-<time>` and a fresh list started. Only URLs on the
   seed's base domain are accepted, without a username or password, and the
   same page can't be saved twice. The Manage Pages window has its own
   preload, and the main process answers page-management calls from that
   window only.

In a running app, DevTools are under **View → Toggle Developer Tools**. On
sites that use `target` or `hideByText`, `__siteIsolator.pause()` in the
console undoes that hiding and `__siteIsolator.resume()` re-applies it. CSS
hides stay on either way.

## Ad blocking

uBlock Origin is not in this repository. To add it:

1. From [uBlock's releases](https://github.com/gorhill/uBlock/releases),
   download `uBlock0_<version>.chromium.zip`.
2. Copy the *contents* of its `uBlock0.chromium` folder into
   `extensions/ublock-origin/`, so that
   `extensions/ublock-origin/manifest.json` exists. If you copy the folder
   itself, the app says so on startup and names the folder to move.

To update, replace the folder's contents with a newer release. Tested with
uBlock Origin 1.72.0.

**Why the app patches uBlock.** Electron implements only part of Chrome's
extension API. During startup uBlock calls five of the missing parts
without checking for them (toolbar badge, context menus, privacy settings,
windows, frame navigation info), crashes, and never registers its filters.
So the app loads its own copy, kept in the profile folder under
`ad-blocker/` and refreshed when uBlock or the patch changes. Before each of
uBlock's background scripts, that copy runs
[`src/extension/ublock-compat.js`](src/extension/ublock-compat.js), which
fills the gaps with stand-ins that do nothing. It also provides
`tabs.insertCSS`, which uBlock's element hiding needs, through a content
script.

Limits:

- There is no uBlock settings screen (Electron has no extension toolbar or
  popups), so uBlock runs with its default filter lists. Use a site's
  `hideSelectors` for anything else.
- Generic cosmetic filtering (hiding based on uBlock's scan of class names)
  was not observed working. Request blocking and site-specific element
  hiding were.
- Never add `session.webRequest` listeners to the site's session. Electron
  gives its own listeners precedence and silently switches uBlock's off.

**uBlock Origin is GPLv3, and a built app contains it.** `npm run build`
copies `extensions/` into the app, and the app runs a modified copy (with
the compatibility script added). This project's licence does not cover
uBlock Origin and cannot. If you pass a built app to anyone else, the GPLv3
applies to the uBlock Origin inside it: keep its `LICENSE.txt` in place,
make its source available to the people you give the app to, and treat the
compatibility script as part of that modified copy. Building without
uBlock installed produces an app that contains none of it.

## Security model

- **The site's window** has sandbox and context isolation on, and no
  preload. The page cannot reach Node.js or the app's IPC.
- **Permissions** are denied except fullscreen and clipboard writes.
- **New windows** are never created; see Navigation above.
- **The Manage Pages window** is a local page with a strict
  Content-Security-Policy. It can't be navigated away, and every IPC call
  is checked to come from it.
- **A packaged app** ignores the development environment variables and
  runs only the config it was built with.

## Tests

```bash
npm test                      # both suites
npm run test:unit             # plain Node, under a second
npm run test:e2e              # inside Electron: real layout, sessions and IPC
npm run test:e2e -- youtube   # only browser tests whose name contains "youtube"
```

- **Unit tests** (`test/unit/`, 80 tests, `node:test`) cover everything
  with no browser in it: config validation, URL and path matching, the page
  store, menus, IPC checks, navigation decisions, the uBlock patching, the
  CLI scripts and the electron-builder configuration.
- **Browser tests** (`test/e2e/`, 44 tests) run inside Electron with a small
  runner of their own, since `node:test` can't drive windows. They cover
  isolation and text hiding on real layouts, CSS timing and precedence, the
  included sites against fixtures of their live markup, navigation blocking,
  popups and permissions, ephemeral wiping, the Manage Pages window end to
  end, uBlock inside Electron, and a smoke test that boots the real entry
  point. The three uBlock tests are skipped when uBlock isn't installed.

GitHub Actions runs the unit tests on every push
(`.github/workflows/ci.yml`). The browser tests need a display and are run
locally.

When a site changes, update its fixture to match the live page first, so
the failure shows up in the tests, then fix the config.

## Project layout

```
sites/                  one config per app (_template.js documents every key)
src/
  main/                 Electron main process
    index.js            entry point: wires the modules below together
    site-config.js      loading and strict validation of site configs
    site-window.js      the site's window: CSS/script injection, guards
    page-scripts.js     builds the injected CSS and script from a config
    navigation.js       blockPaths and new-window policy
    url-rules.js        domain, path and URL helpers
    session-policy.js   user agent, permissions, ephemeral wiping
    ad-blocker.js       loads uBlock (patched copy)
    menu.js             application menu template
    pages-store.js      multiPage: the saved page list
    pages-ipc.js        multiPage: IPC for the Manage Pages window
    multi-page.js       multiPage: keeps the window on the active page
    manage-window.js    multiPage: the Manage Pages window
  page/                 scripts injected into the site (browser JS)
  preload/              preload for the Manage Pages window only
  renderer/             the Manage Pages window's UI
  extension/            uBlock compatibility script
scripts/                dev, set-site and build commands
test/unit/              Node tests
test/e2e/               Electron tests, runner and fixtures
docs/sites/             a guide per included site
generated/              (not committed) the config snapshot for builds
extensions/             (not committed) uBlock Origin, see Ad blocking
dist/                   (not committed) built apps, one folder per site
```

## Troubleshooting

- **"No site selected."** You ran `npm start` without selecting a site.
  Use `npm run dev <site>`, or `npm run site <site>` and then `npm start`.
- **"Site config … is invalid."** The message lists every problem, by key.
- **Something hidden is back, or the page is blank.** The site changed its
  markup. The guides in `docs/sites/` describe how to find new anchors.
- **"Electron failed to install correctly."** Delete
  `node_modules/electron` and run `npm install` again, or fetch the binary
  with `npx install-electron`.
- **Where is the data?** Packaged apps use the normal app-data folder under
  their own name, e.g. `%APPDATA%\Notices` on Windows. Development runs use
  `site-isolator-dev/<site>` in the same place, one folder per site.

## Known limitations

- Hiding is visual only: hidden content is still downloaded (unless uBlock
  blocks it) and can be revealed with DevTools.
- `blockPaths` only sees navigations. A site that swaps content without
  changing the URL can't be blocked by path; hide its entry points with
  `hideSelectors` instead.
- Pages added through Manage Pages are not checked against `blockPaths`,
  and switching to one loads it.
- Text matching (`hideByText`) and label-based selectors only work in the
  language they were written for.

## License

Source-available under a personal-use licence, not open source. You may use,
study and modify it for your own non-commercial use; you may not
redistribute it. See [LICENSE](LICENSE).

uBlock Origin, which you download separately and which built apps bundle,
is its own project under the GPLv3 (see [Ad blocking](#ad-blocking)).
