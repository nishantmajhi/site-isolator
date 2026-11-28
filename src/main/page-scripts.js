// Turns a site config into the two things injected into every page:
//
//  - CSS, via webContents.insertCSS with cssOrigin "user". User-origin
//    !important rules beat the site's own !important rules (inline ones
//    included), and insertCSS is not subject to the page's CSP.
//  - A script (src/page/*.js concatenated into one IIFE) for the things CSS
//    can't express: `target`/`exceptions` isolation and `hideByText`.

const fs = require("fs");
const path = require("path");

const PAGE_DIR = path.join(__dirname, "..", "page");
// Order matters: helpers first, bootstrap (which uses the others) last.
const PAGE_FILES = ["dom-utils.js", "isolate.js", "hide-by-text.js", "bootstrap.js"];

const ISOLATE_ATTR = "data-site-isolator-hidden";
const TEXT_ATTR = "data-site-isolator-text-hidden";
const THROTTLE_MS = 100;

// Returns a list of stylesheets, one per hide selector. A selector list is
// all-or-nothing (one invalid selector voids the whole rule), and an
// unbalanced bracket in one rule swallows every rule after it in the same
// stylesheet, so each selector is isolated in its own sheet: a typo only
// ever breaks itself.
function buildSiteStyles(config) {
  const sheets = [
    `[${ISOLATE_ATTR}], [${TEXT_ATTR}] { display: none !important; }`,
    ...config.hideSelectors.map((selector) => `${selector} { display: none !important; }`),
  ];
  if (config.css.trim()) sheets.push(config.css.trim());
  return sheets;
}

let pageSource = null;
function readPageSource() {
  if (pageSource === null) {
    pageSource = PAGE_FILES.map((file) => fs.readFileSync(path.join(PAGE_DIR, file), "utf-8")).join("\n");
  }
  return pageSource;
}

// Returns null when the config needs no script at all.
function buildPageScript(config) {
  if (!config.target && !config.hideByText.length) return null;
  const options = {
    target: config.target,
    exceptions: config.exceptions,
    hideByText: config.hideByText,
    isolateAttr: ISOLATE_ATTR,
    textAttr: TEXT_ATTR,
    throttleMs: THROTTLE_MS,
  };
  // The IIFE keeps helpers out of the page's globals (only
  // window.__siteIsolator is exposed) and ends in `true` so
  // executeJavaScript resolves with a cloneable value.
  return `(() => {\n${readPageSource()}\nbootSiteIsolator(${JSON.stringify(options)});\nreturn true;\n})();`;
}

module.exports = { buildSiteStyles, buildPageScript, ISOLATE_ATTR, TEXT_ATTR, THROTTLE_MS };
