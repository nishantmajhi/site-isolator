// Loads uBlock Origin (unpacked, from extensions/ublock-origin) into the
// site's session. The app works without it, just without ad blocking, so
// every problem is reported and skipped rather than thrown.
//
// uBlock doesn't run in Electron as shipped: it crashes on startup on
// extension APIs Electron lacks (see src/extension/ublock-compat.js). So the
// app loads its own copy with a small compatibility script added, kept in
// the profile folder and refreshed whenever uBlock or the script changes.
// The copy lives at a fixed path because an unpacked extension's id (and so
// its storage) is derived from its path.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const COMPAT_SCRIPT = path.join(__dirname, "..", "extension", "ublock-compat.js");
const COMPAT_FILE = "site-isolator-compat.js";
const STAMP_FILE = ".site-isolator-stamp";

// Returns null when `dir` holds an unpacked extension, otherwise a message
// saying what is wrong and how to fix it.
function describeExtensionDir(dir) {
  if (fs.existsSync(path.join(dir, "manifest.json"))) return null;
  if (!fs.existsSync(dir)) {
    return `No ad blocker found at ${dir}; continuing without one (see README: "Ad blocking").`;
  }
  // Most common setup mistake: copying the zip's wrapper folder instead of
  // its contents, leaving manifest.json one level too deep.
  const nested = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(dir, entry.name))
    .find((sub) => fs.existsSync(path.join(sub, "manifest.json")));
  if (nested) {
    return (
      `The ad blocker's manifest.json is one folder too deep (${nested}). ` +
      `Move the contents of that folder up into ${dir}; continuing without ad blocking.`
    );
  }
  return `${dir} has no manifest.json; continuing without ad blocking (see README: "Ad blocking").`;
}

// Makes (or reuses) the patched copy of `sourceDir` under `cacheDir` and
// returns its path. Extensions without a background *page* (e.g. a
// Manifest V3 build) are returned unpatched: there is nowhere to add the
// script, and they don't use the APIs it stands in for.
function preparePatchedCopy(sourceDir, cacheDir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(sourceDir, "manifest.json"), "utf-8"));
  const backgroundPage = manifest.background && manifest.background.page;
  if (!backgroundPage) return sourceDir;

  const compat = fs.readFileSync(COMPAT_SCRIPT, "utf-8");
  const stamp = crypto
    .createHash("sha256")
    .update(`${manifest.name}\n${manifest.version}\n${compat}`)
    .digest("hex");
  const target = path.join(cacheDir, path.basename(sourceDir));
  const stampPath = path.join(target, STAMP_FILE);
  if (fs.existsSync(stampPath) && fs.readFileSync(stampPath, "utf-8") === stamp) return target;

  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(sourceDir, target, { recursive: true });
  fs.writeFileSync(path.join(target, COMPAT_FILE), compat);
  // Before *every* script, not just the first: newer Electron versions swap
  // in a fresh `chrome` object after the page's first script has run, which
  // drops anything added to the old one. The script only fills in what is
  // missing, so running it repeatedly is harmless.
  const pagePath = path.join(target, backgroundPage);
  const html = fs.readFileSync(pagePath, "utf-8");
  if (!/<script\b/i.test(html)) throw new Error(`${backgroundPage} has no <script> to run before`);
  const tag = `<script src="/${COMPAT_FILE}"></script>`;
  fs.writeFileSync(pagePath, html.replace(/<script\b/gi, `${tag}\n<script`));
  // Written last: a copy interrupted half-way is redone next launch.
  fs.writeFileSync(stampPath, stamp);
  return target;
}

async function loadAdBlocker(ses, dir, { cacheDir, log = console } = {}) {
  const problem = describeExtensionDir(dir);
  if (problem) {
    log.warn(`[ad-blocker] ${problem}`);
    return null;
  }
  // Electron 36 moved extension loading to session.extensions.
  const api = ses.extensions && typeof ses.extensions.loadExtension === "function" ? ses.extensions : ses;
  try {
    const loadFrom = cacheDir ? preparePatchedCopy(dir, cacheDir) : dir;
    return await api.loadExtension(loadFrom);
  } catch (err) {
    log.error("[ad-blocker] failed to load:", err);
    return null;
  }
}

module.exports = { describeExtensionDir, preparePatchedCopy, loadAdBlocker, COMPAT_FILE };
