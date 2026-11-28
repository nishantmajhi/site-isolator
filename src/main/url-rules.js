// Pure URL helpers used by the navigation guards, the site-config validator
// and the pages store. No Electron imports, so everything here is
// unit-testable in plain Node.

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

// Second-level labels that sit under a two-letter country TLD and act as a
// public suffix ("co.uk", "com.np", "edu.au", ...). A heuristic, not the full
// Public Suffix List, but it covers the common cases without a dependency.
const COUNTRY_SECOND_LEVEL = new Set([
  "ac", "co", "com", "edu", "go", "gob", "gov", "mil", "ne", "net", "or", "org",
]);

// "www.facebook.com" -> "facebook.com", "news.bbc.co.uk" -> "bbc.co.uk".
// IP addresses and single-label hosts ("localhost") are returned unchanged.
function baseDomain(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (IPV4.test(host) || host.includes(":") || host.startsWith("[")) return host;
  const labels = host.split(".");
  if (labels.length <= 2) return host;
  const [secondLevel, topLevel] = labels.slice(-2);
  const keep = topLevel.length === 2 && COUNTRY_SECOND_LEVEL.has(secondLevel) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

function parseHttpUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
}

// True when both URLs are http(s) and share a base domain.
function isSameSite(a, b) {
  const ua = parseHttpUrl(a);
  const ub = parseHttpUrl(b);
  return !!ua && !!ub && baseDomain(ua.hostname) === baseDomain(ub.hostname);
}

function pathSegments(pathname) {
  return pathname.toLowerCase().split("/").filter(Boolean);
}

// A block path matches when its segments appear as a contiguous run of whole
// segments anywhere in the URL's path: "/reel" matches "/reel/123" and
// "/somepage/reel", but not "/reels" or "/reeltalk". Query string and hash are
// ignored, so "?next=/watch" never triggers "/watch".
function pathMatches(pathname, blockPath) {
  const haystack = pathSegments(pathname);
  const needle = pathSegments(blockPath);
  if (!needle.length) return false;
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    if (needle.every((segment, j) => haystack[i + j] === segment)) return true;
  }
  return false;
}

function isBlockedUrl(value, blockPaths) {
  if (!blockPaths || !blockPaths.length) return false;
  const url = parseHttpUrl(value);
  if (!url) return false;
  let pathname = url.pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // Malformed percent-encoding: match against the raw path instead.
  }
  return blockPaths.some((blockPath) => pathMatches(pathname, blockPath));
}

// Turns user input from the Manage Pages window into a canonical URL, or
// throws a message that is safe to show the user as-is.
function normalizePageUrl(input, allowedDomain) {
  const trimmed = String(input == null ? "" : input).trim();
  if (!trimmed) throw new Error("URL is required");
  // Accept a bare "facebook.com/pagename" without the scheme.
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(`"${trimmed}" is not a valid URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported");
  }
  if (url.username || url.password) {
    throw new Error("URLs containing a username or password are not supported");
  }
  if (baseDomain(url.hostname) !== allowedDomain) {
    throw new Error(`Only ${allowedDomain} URLs are supported`);
  }
  url.hash = "";
  return url.toString();
}

module.exports = {
  baseDomain,
  isSameSite,
  pathMatches,
  isBlockedUrl,
  normalizePageUrl,
  parseHttpUrl,
};
