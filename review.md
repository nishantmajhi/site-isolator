# site-isolator: review

**2026-11-28.** Imported from `site-isolator.zip` (dated 2026-10-05) as a new
project at `Electron/site-isolator`, and brought up to the archive standard on
branch `cleanup/2026-11-28`. Nothing pushed, no remote added. The author
intends to publish it as `github.com/nishantmajhi/site-isolator`.

There was no earlier review. The code arrived in good shape: small modules,
decisions already separated from Electron, 77 unit tests and 44 Electron
tests, all passing. Most of this pass is the publishing work around it,
plus two real bugs.

## What is tracked

70 files: the source, the two site configs, tests and fixtures, docs,
`package.json` and `package-lock.json`, `LICENSE`, `README.md`, this file,
`.gitignore`, `.github/workflows/ci.yml` and `extensions/ublock-origin/.gitkeep`.

Checked before the first commit and again at the end: no credentials,
tokens, cookies, session or profile data, no personal paths, and no file
over 20 KB apart from the lockfile. The lockfile resolves only from
registry.npmjs.org. Deliberately not tracked, by the author's own
`.gitignore`:

- `extensions/ublock-origin/*`: uBlock Origin 1.72.0, 17 MB, GPLv3. It is on
  disk here (the e2e suite uses it), not in git.
- `generated/`: the config snapshot `npm run build` writes. Packaged apps need
  it inside the build, not in the repository.
- `dist/`, `node_modules/`.

Personal data in tracked files: the Notices config is seeded with a public
Facebook Page (`facebook.com/tuocoexam`, TU's exam office), and the fixtures
reproduce its structure and two post titles. One fixture comment carried a
real commenter's first name; it now says "Commenter". The YouTube fixture
uses the public "Me at the zoo" video title. Both app ids are
`com.you.<name>`, a placeholder the author chose; changing them would make
existing installs fail to upgrade, so they were left.

## Fixed

1. **`npm run build` failed on Windows with EBUSY** (`004a3e2`).
   `scripts/build.js` passed `...pkg.build` to electron-builder, which also
   reads package.json's `build` field and concatenates arrays when it merges.
   uBlock was listed under `extraResources` twice, both copies ran at once,
   and on Windows they collided ("EBUSY: resource busy or locked, copyfile
   ...", three runs in a row, a different file each time). Any build with
   uBlock installed failed. The per-site options moved to
   `scripts/build-config.js` and carry only productName, appId and output
   folder. The test runs them through electron-builder's own config loader
   (`app-builder-lib/out/util/config/config`), so it checks what a build
   really uses; on the original code it sees two entries. A full
   `node scripts/build.js notices --dir` now completes, with the snapshot in
   `app.asar` and all of uBlock under `resources/extensions`.
2. **Manage Pages let you save the seed page twice** (`7c5d679`). Duplicates
   were compared as strings, the seed is stored as the config writes it, and
   `new URL()` adds a slash to a bare origin. On a multiPage site with
   `url: "https://www.youtube.com"`, adding `www.youtube.com` went through.
   The comparison now canonicalizes the stored side; pages.json is not
   rewritten.
3. **The e2e suite leaked about 54 MB of temp folders per run on Windows**
   (`67f73df`). The patched uBlock copy was made with mkdtemp and never
   deleted, and the profile could not be deleted because Chromium still held
   it. The copy now lives in the profile, and each run deletes earlier runs'
   profiles. Two runs in a row leave one folder, not four.

Regression tests for 1 and 2 were written first and failed against the
original code. 3 was checked by running the suite twice and listing `%TEMP%`.

## Other changes

- **npm** (`c3c4998`): 6 moderate vulnerabilities and 4 deprecations, all
  inside electron-builder 26.18 (the latest). Overrides: `minimatch` >=7 to
  ^11.0.9 (GHSA-g3hv-75wg-m249 covers everything below 11.0.1), and
  app-builder-lib's `@electron/get` to ^5.1.0 (removes global-agent and the
  deprecated `boolean`; electron already uses 5.1.0). Verified with a full
  packaging build. `npm audit`: 0. `allowScripts` approves
  electron-winstaller's install script, which copies its bundled 7-Zip.
  The lockfile is new and was made with npm 11.17.
- **CI** (`350d46a`): unit tests on ubuntu-latest, Node 24. Run first from a
  fresh shallow clone in the `ci-check` WSL distro (Ubuntu 24.04, Node 24,
  npm 11.19): 80 pass. Its commit message says "4 of them skipped without
  uBlock"; the right number is 3.
- **LICENSE** (`e969b75`): copied word for word from `C/Live Server`;
  package.json `"license": "SEE LICENSE IN LICENSE"`, already private.
- **README** (`9ed2348`) rewritten against the code, and **docs/sites/notices.md**
  (`af89ded`) corrected. Both used to say that links to other sites open in
  your browser. That is only true for links that would open a new window
  (see the first question below).
- **Fixture** (`97bf8a1`): commenter's name removed.

## Left alone, and why

- **Three npm deprecation warnings remain**: `glob@7.2.3`, `inflight`,
  `rimraf@2.6.3`. They come from `@electron/asar` 3.4.1, which app-builder-lib
  pins exactly and which calls glob with a callback (glob 9+ dropped that),
  and from `temp` -> `rimraf` 2.6.3 under electron-winstaller, the Squirrel
  installer peer of app-builder-lib. Newer rimraf is promise-only, so an
  override would break `temp`. This clears once electron-builder updates.
- **Electron 44, not 45.** 44 is supported and audit-clean. Moving to 45
  would mean re-checking the uBlock compatibility layer for no immediate
  gain.
- **The e2e suite is not in CI.** It needs a display, a 100 MB download, and
  on Ubuntu 24.04 runners an AppArmor change for Chromium's sandbox. It was
  run here: 44 pass with uBlock installed (3 skip without it).
- **Comments and logging.** The comments explain decisions rather than
  narrate, and every `console.log` is CLI or test output. Nothing to strip.
- **Structure** already follows the Electron convention (`src/main`,
  `src/preload`, `src/renderer`, plus `src/page` for injected scripts).
- **The "Initial commit" trap** in the brief does not apply: nothing here
  reads an earlier commit. The regression tests assert only fixed behaviour.

## For the author to decide

1. **Cross-site navigation in the main window.** Links that would open a new
   window are routed to your browser when they point at another site. A link
   that navigates the window itself is followed anywhere, unless its path is
   blocked. That is needed for sign-in (`accounts.google.com` for YouTube),
   but it also means Facebook's outbound links (via `l.facebook.com`, which
   counts as Facebook) can take the Notices window to the outside site. A fix
   would send cross-site navigations to the browser except for an allowlist
   (the login and `clearOrigins` hosts). That is a behaviour change, so it was
   not made.
2. **Manage Pages accepts blocked paths.** You can add `facebook.com/watch`
   as a page, and switching to it loads it, because `loadURL` bypasses the
   navigation guard. Refusing it needs a new error message in the Manage
   Pages window (new copy), so it was not done. `navigation.js` already
   guards against a blocked home page when it undoes an in-page navigation.
3. **Distributing built apps.** A built app bundles uBlock Origin (GPLv3),
   and runs a modified copy of it (with `ublock-compat.js` injected). The
   personal-use LICENSE cannot cover uBlock. Publishing this repository is
   fine, since uBlock is not in it. Handing a built app to someone means
   complying with the GPLv3 for the uBlock part: its licence text (already in
   the folder), its source, and the compatibility script as part of that
   modified copy. This is a summary, not legal advice.

## Notes for whoever is next

- Electron downloads its binary on first run, to `%LOCALAPPDATA%\electron\Cache`
  by default (C:). For the test runs it was pointed at D: with
  `electron_config_cache=D:\dev-tools\electron-cache`. `npm run build`
  ignores that variable and puts its own copy of the Electron zip (about
  150 MB) in the C: cache anyway; the one from this pass's build was deleted
  afterwards.
- `npm` on this machine (Git Bash and PowerShell alike) resolves to an old
  global npm 9.7.1 in `%APPDATA%\npm`, which did not apply the overrides.
  Use Node's bundled npm 11:
  `node "D:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js"`.
- Test counts: unit 77 before, 80 after; Electron 44 before and after.
