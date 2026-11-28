# Notices

`sites/notices.js` builds **Notices**: a Facebook Page reduced to its posts,
for following a Page's announcements (it's seeded with
[TU Office of the Controller of Examinations](https://www.facebook.com/tuocoexam))
without the rest of Facebook.

```bash
npm run dev notices      # try it
npm run build notices    # package it (dist/notices/)
```

## What you see

- The Page's **Featured** (pinned) posts and its **post feed**, centred.
- No top bar, cover photo, profile header, tab bar, side column
  (Personal details / Intro / Photos) or floating Messenger button.
- No blank strip at the top where the top bar used to be.
- Reels, Marketplace, Messages, Notifications and Watch can't be opened:
  links to them do nothing, and in-app navigation to them is undone.
- Links that open a new tab go to your normal browser when they point at
  another website. Facebook sends many outbound links through its own
  `l.facebook.com` redirector, which counts as Facebook, so those can open
  in the app's window instead.

## First launch: logging in

The Page needs a logged-in Facebook account (logged out, it shows "This
content isn't available right now"). Facebook's login form lives in the top
bar, which this app hides, so use **Go → Log In…**: it opens Facebook's own
login page and returns you to the current Page afterwards. The session is
kept between launches (`ephemeral` is off).

## Several Pages

**File → Manage Facebook Pages…** (Ctrl/Cmd+M) adds, renames, deletes and
switches between Pages; **File → Switch Page** switches too. Only
`facebook.com` URLs are accepted, a bare `facebook.com/pagename` is fine, and
the last Page can't be deleted. The list is stored as `pages.json` in the
app's profile folder; the `url` in `sites/notices.js` only seeds it on first
launch.

## How the hiding works

Facebook's class names are generated and change with every deploy, so no
rule here uses them. Each rule is anchored on something Facebook uses for
meaning, which it has little reason to change:

| What | Anchor |
| --- | --- |
| Top bar | `role="banner"` |
| Header block, tab bar | the Page's `role="main"` area is *header, spacer, tab bar, content*; the tab bar is the child holding `role="tablist"`, the header is everything before it |
| Side column | the content row is *side column, feed*; the feed is the one holding posts, which carry `aria-posinset` |
| The blank strip | Facebook reserves the top bar's height through the CSS variable `--header-height` (the content's top offset, the tab bar's sticky position, …). The config sets it to `0px` |

Logged out, Facebook marks the same blocks with `data-pagelet` names instead
(`ProfileTabs`, `ProfileTilesFeed_*`, `TimelineFeedUnit_*`), so the config
carries both sets. Note that logged in, `role="article"` marks *comments*,
not posts: anchoring on it hides parts of posts.

These were measured on the live site, logged in and out, in September 2026.
`test/e2e/fixtures/facebook-logged-*.html` reproduce the measured structure,
and `npm test` checks the config against them.

## When Facebook changes

Symptoms: chrome reappears, the feed disappears, or a gap comes back.

1. Open the Page in a normal browser (logged in), open DevTools and inspect
   around the problem. Look for the anchors in the table above.
2. Update `test/e2e/fixtures/facebook-logged-in.html` to match what you see,
   and run `npm test`: the Notices tests should now fail the same way the
   app does.
3. Fix the selectors in `sites/notices.js` until `npm test` passes, then try
   it with `npm run dev notices`.

In the app itself, **View → Toggle Developer Tools** works too, and
`window.__siteIsolator` is not used by this site (it has no `target`), so
everything you see is the config's CSS.

## Not verified

- `[aria-label="New message"]` only matches Facebook in English.
- The `?next=` return after logging in depends on Facebook honouring it.
