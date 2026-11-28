// Entry point for the page scripts: builds the hiders the site config asks
// for and keeps them up to date as the page changes.
//
// Safe to inject more than once into the same document: later calls just
// trigger a refresh, so there is only ever one observer per page.
//
// Updates are throttled, not debounced. A debounce restarts its timer on every
// mutation, and pages that never stop mutating (a playing video, a live feed)
// would starve it forever. A throttle runs at most once per `throttleMs` and
// is guaranteed to run within `throttleMs` of the first change.

function bootSiteIsolator(options) {
  if (window.__siteIsolator) {
    window.__siteIsolator.refresh();
    return;
  }

  const parts = [];
  if (options.target) {
    parts.push(
      createIsolator({
        target: options.target,
        exceptions: options.exceptions,
        hiddenAttr: options.isolateAttr,
      }),
    );
  }
  if (options.hideByText.length) {
    parts.push(createTextHider({ rules: options.hideByText, hiddenAttr: options.textAttr }));
  }
  if (!parts.length) return;

  let paused = false;
  let timer = null;

  function refresh() {
    if (paused) return;
    for (const part of parts) {
      try {
        part.apply();
      } catch (err) {
        console.error("[site-isolator]", err);
      }
    }
  }

  function schedule() {
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      refresh();
    }, options.throttleMs);
  }

  // Our own changes are attribute changes, which this observer ignores, so
  // hiding things can't trigger another pass.
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    // Text edited in place (no node added/removed) only matters to hideByText.
    characterData: options.hideByText.length > 0,
  });

  const api = {
    refresh,
    // Show the untouched page (handy from DevTools), then put it back.
    pause() {
      paused = true;
      parts.forEach((part) => part.undo());
    },
    resume() {
      paused = false;
      refresh();
    },
    hiddenCount: () => parts.reduce((sum, part) => sum + part.hiddenCount(), 0),
  };
  window.__siteIsolator = api;
  refresh();
}
