// Shared helpers for the page scripts. These files are concatenated into one
// IIFE by src/main/page-scripts.js and run in the page via executeJavaScript,
// so they are plain browser JS: no require, no exports.

const warnedSelectors = new Set();

// querySelectorAll that survives an invalid selector (it logs once and
// matches nothing) instead of throwing and taking the whole script down.
function safeQueryAll(selector) {
  try {
    return Array.from(document.querySelectorAll(selector));
  } catch (err) {
    if (!warnedSelectors.has(selector)) {
      warnedSelectors.add(selector);
      console.warn(`[site-isolator] ignoring invalid selector ${JSON.stringify(selector)}: ${err.message}`);
    }
    return [];
  }
}

// Elements are hidden by setting a marker attribute; a user-origin stylesheet
// (inserted by the main process) turns the attribute into display:none. That
// leaves the site's own inline styles untouched, so un-hiding is lossless.
// Returns the new set so callers can keep it as their state.
function syncMarked(previous, next, attr) {
  for (const el of previous) {
    if (!next.has(el)) el.removeAttribute(attr);
  }
  for (const el of next) {
    if (!el.hasAttribute(attr)) el.setAttribute(attr, "");
  }
  return next;
}
