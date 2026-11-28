// Distraction Free YouTube: search and watch, with no recommendations, no
// Shorts and nothing remembered between launches.
// Guide: docs/sites/distraction-free-youtube.md
//
// Checked against live youtube.com markup in September 2026.
module.exports = {
  appTitle: "Distraction Free YouTube",
  appId: "com.you.distractionfreeyoutube",
  url: "https://www.youtube.com",

  // Watch page: the player stays, everything not listed in `exceptions` is
  // hidden. #movie_player is the player itself; YouTube moves it between
  // containers for theater mode and narrow windows, so selecting a
  // container (as #player-container-outer did) stops matching in those
  // layouts.
  target: "ytd-watch-flexy #movie_player",
  exceptions: [
    "#masthead-container", // logo, search box, sign-in
    "ytd-watch-metadata", // title, channel, like/subscribe, description
    // Menus and dialogs opened from the page ("…", Share, Save, and
    // "Video paused. Continue watching?", which blocks playback until
    // answered) render here.
    "ytd-popup-container",
    // Add "ytd-comments" to keep comments.
  ],

  // Hidden on every page (home, search, channel, watch). Matched by link
  // target rather than label, so they work in any YouTube language.
  hideSelectors: [
    "ytd-rich-shelf-renderer[is-shorts]", // home feed Shorts shelf
    "ytd-reel-shelf-renderer", // Shorts shelf variant
    'ytd-guide-entry-renderer:has(a[href^="/shorts"])', // sidebar entry
    'ytd-mini-guide-entry-renderer:has(a[href^="/shorts"])', // collapsed sidebar entry
    'ytd-search grid-shelf-view-model:has(a[href^="/shorts/"])', // Shorts shelf in search results
    'ytd-search ytd-video-renderer:has(a[href^="/shorts/"])', // single Shorts in search results
    // Catch-alls for any other card linking to a Short.
    'ytd-rich-item-renderer:has(a[href^="/shorts/"])',
    'ytd-compact-video-renderer:has(a[href^="/shorts/"])',
    'ytd-grid-video-renderer:has(a[href^="/shorts/"])',
  ],

  // The "Shorts" filter chip above search results has no attribute that
  // identifies it, only its text. (English UI only.)
  hideByText: [{ selector: "yt-chip-cloud-chip-renderer", text: "Shorts" }],

  // Opening a Short, by link or in-app navigation, goes back instead.
  blockPaths: ["/shorts"],

  // Cookies, storage and cache for these origins are wiped on every launch
  // and quit: no login, history or recommendations carry over.
  ephemeral: true,
  clearOrigins: [
    "https://www.youtube.com",
    "https://m.youtube.com",
    "https://accounts.google.com",
    "https://accounts.youtube.com",
    "https://consent.youtube.com",
  ],
};
