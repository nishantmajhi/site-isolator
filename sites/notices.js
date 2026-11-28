// Notices: a Facebook Page reduced to its post feed, for checking a Page's
// announcements without the rest of Facebook. Guide: docs/sites/notices.md
//
// Every selector below is anchored on something Facebook uses for meaning
// (ARIA roles, data-pagelet names, the --header-height variable), never on
// its generated class names, which change with every deploy. Checked
// against live facebook.com markup, logged in and out, in September 2026.
module.exports = {
  appTitle: "Notices",
  appId: "com.you.notices",

  // Only seeds the page list on first launch. After that, pages are
  // managed at runtime from File → Manage Facebook Pages….
  url: "https://www.facebook.com/tuocoexam",
  multiPage: true,
  pageManagerLabel: "Manage Facebook Pages…",

  // The login form lives in the top bar, which is hidden below, so the app
  // needs its own way to reach it: Go → Log In…. {home} returns you to the
  // current page after logging in.
  loginUrl: "https://www.facebook.com/login/?next={home}",

  // A Page's main area is: [header block, spacer, sticky tab bar, content],
  // and the content is a centred row of [side column, feed column]. Feed
  // posts carry aria-posinset. (Logged in, role="article" marks comments,
  // not posts, so it is not used here.)
  hideSelectors: [
    // Top bar: logo, search, menus (and the login form when logged out).
    '[role="banner"]',
    // Everything above the tab bar: cover photo, profile picture, name,
    // follower count, Follow/Message buttons.
    '[role="main"] > :has(~ * [role="tablist"])',
    // The tab bar itself (All / About / Reels / Photos / …).
    '[role="main"] > :has([role="tablist"]):not(:has([aria-posinset]))',
    // Side column (Personal details, Intro, Photos): the first of two
    // siblings whose second holds the feed. The feed re-centres once it's
    // gone. "Featured" (pinned posts) sits in the feed column and stays.
    '[role="main"] div:first-child:not(:has([aria-posinset])):has(+ div:last-child [aria-posinset])',
    // Logged out, Facebook marks the same blocks with data-pagelet names
    // instead; these cover public Pages viewed without an account.
    '[role="main"] > :has(~ * [data-pagelet="ProfileTabs"])',
    '[role="main"] > :has([data-pagelet="ProfileTabs"])',
    '[role="main"] div:has([data-pagelet^="ProfileTilesFeed"]):has(+ * [data-pagelet^="TimelineFeedUnit"])',
    // Floating Messenger button (the label is English-only).
    '[aria-label="New message"]',
  ],

  // Facebook reserves room for the top bar through this variable (the
  // content's top offset, the sticky tab bar's `top`, many min-heights).
  // Hiding the bar leaves that room behind as a blank strip; zeroing the
  // variable removes it everywhere at once.
  css: ":root, .__fb-light-mode, .__fb-dark-mode { --header-height: 0px !important; }",

  // Checked per path segment: "/reel" blocks /reel/123 but not /reelnews.
  blockPaths: ["/reel", "/reels", "/marketplace", "/messages", "/notifications", "/watch"],
};
