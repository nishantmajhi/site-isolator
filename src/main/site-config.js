// Loads and validates a site config (sites/<id>.js, or the snapshot that
// scripts/set-site.js writes to generated/current-site.js).
//
// Validation is strict on purpose: a config-driven tool's main failure mode
// is a typo ("hideSelector") or a misplaced option that silently does
// nothing. Every problem found is reported at once, with the key's name.

const path = require("path");
const { parseHttpUrl, isBlockedUrl } = require("./url-rules");

const DEFAULTS = {
  appId: null,
  target: null,
  exceptions: [],
  hideSelectors: [],
  css: "",
  hideByText: [],
  blockPaths: [],
  multiPage: false,
  pageManagerLabel: "Manage Pages…",
  loginUrl: null,
  ephemeral: false,
  clearOrigins: null,
};

const KNOWN_KEYS = new Set(["id", "appTitle", "url", ...Object.keys(DEFAULTS)]);

const REMOVED_KEYS = {
  scrollLock:
    "`scrollLock` was removed. Hide the header with `hideSelectors` and collapse the space " +
    "it reserved with `css` (see sites/notices.js for a worked example).",
};

const APP_ID = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const SITE_ID = /^[a-z0-9][a-z0-9-]*$/;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function validateSiteConfig(raw, { id } = {}) {
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Site config must export an object");
  }
  const cfg = { ...DEFAULTS, ...raw };
  const siteId = raw.id || id || null;

  for (const key of Object.keys(raw)) {
    if (REMOVED_KEYS[key]) errors.push(REMOVED_KEYS[key]);
    else if (!KNOWN_KEYS.has(key)) errors.push(`Unknown key \`${key}\` (typo?)`);
  }

  if (siteId !== null && !SITE_ID.test(siteId)) {
    errors.push(`Site id "${siteId}" must be lowercase letters, digits and dashes`);
  }
  if (!isNonEmptyString(cfg.appTitle)) errors.push("`appTitle` must be a non-empty string");
  if (!parseHttpUrl(cfg.url)) errors.push("`url` must be an http:// or https:// URL");
  if (cfg.appId !== null && !(typeof cfg.appId === "string" && APP_ID.test(cfg.appId))) {
    errors.push("`appId` must look like a reverse-DNS id, e.g. com.example.mysite");
  }
  if (cfg.target !== null && !isNonEmptyString(cfg.target)) {
    errors.push("`target` must be a CSS selector string (or omitted to turn isolation off)");
  }

  const selectorList = (key) => {
    const value = cfg[key];
    if (!Array.isArray(value) || !value.every(isNonEmptyString)) {
      errors.push(`\`${key}\` must be an array of non-empty strings`);
      return;
    }
    // Each selector becomes its own CSS rule, so braces would break out of it.
    for (const selector of value) {
      if (/[{}]/.test(selector)) errors.push(`\`${key}\` entry contains "{" or "}": ${selector}`);
    }
  };
  selectorList("exceptions");
  selectorList("hideSelectors");
  if (cfg.target === null && Array.isArray(cfg.exceptions) && cfg.exceptions.length) {
    errors.push("`exceptions` has no effect without `target`");
  }

  if (typeof cfg.css !== "string") errors.push("`css` must be a string");

  if (
    !Array.isArray(cfg.hideByText) ||
    !cfg.hideByText.every((rule) => rule && isNonEmptyString(rule.selector) && isNonEmptyString(rule.text))
  ) {
    errors.push("`hideByText` must be an array of { selector, text } objects with non-empty strings");
  }

  const isBlockPath = (p) => isNonEmptyString(p) && p.startsWith("/") && p.split("/").some(Boolean);
  if (!Array.isArray(cfg.blockPaths) || !cfg.blockPaths.every(isBlockPath)) {
    errors.push('`blockPaths` must be an array of paths like "/shorts" (at least one segment)');
  } else if (parseHttpUrl(cfg.url) && isBlockedUrl(cfg.url, cfg.blockPaths)) {
    errors.push("`url` is itself matched by `blockPaths`");
  }

  for (const key of ["multiPage", "ephemeral"]) {
    if (typeof cfg[key] !== "boolean") errors.push(`\`${key}\` must be true or false`);
  }
  if (!isNonEmptyString(cfg.pageManagerLabel)) errors.push("`pageManagerLabel` must be a non-empty string");

  if (cfg.loginUrl !== null && !parseHttpUrl(String(cfg.loginUrl).replace("{home}", ""))) {
    errors.push("`loginUrl` must be an http:// or https:// URL");
  }

  if (cfg.clearOrigins !== null) {
    if (!Array.isArray(cfg.clearOrigins)) {
      errors.push("`clearOrigins` must be an array of origins");
    } else {
      for (const origin of cfg.clearOrigins) {
        const parsed = parseHttpUrl(origin);
        if (!parsed || parsed.origin !== origin) {
          errors.push(`\`clearOrigins\` entry "${origin}" must be a bare origin like https://www.example.com`);
        }
      }
    }
    if (!cfg.ephemeral && Array.isArray(cfg.clearOrigins) && cfg.clearOrigins.length) {
      errors.push("`clearOrigins` has no effect unless `ephemeral: true`");
    }
  }

  if (errors.length) {
    const label = siteId ? `Site config "${siteId}"` : "Site config";
    throw new Error(`${label} is invalid:\n  - ${errors.join("\n  - ")}`);
  }

  return Object.freeze({
    ...cfg,
    id: siteId,
    appId: cfg.appId || (siteId ? `com.siteisolator.${siteId}` : null),
    // Ephemeral with no explicit list still means "forget this site".
    clearOrigins: cfg.ephemeral ? cfg.clearOrigins || [new URL(cfg.url).origin] : [],
  });
}

function loadSiteConfig(filePath) {
  const resolved = path.resolve(filePath);
  delete require.cache[resolved];
  const raw = require(resolved);
  return validateSiteConfig(raw, { id: path.basename(resolved, ".js") });
}

module.exports = { validateSiteConfig, loadSiteConfig, DEFAULTS };
