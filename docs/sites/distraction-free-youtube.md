# Distraction Free YouTube

`sites/distraction-free-youtube.js` builds **Distraction Free YouTube**:
search and watch, with no recommendations, no Shorts, and nothing remembered
between launches.

```bash
npm run dev distraction-free-youtube
npm run build distraction-free-youtube
```

## What you see

- On a watch page: the player, the search bar, and the title/channel/
  description block. Recommendations, comments and the sidebar are hidden.
  Menus and dialogs opened from the page still appear, including "Video
  paused. Continue watching?", which would otherwise block playback unseen.
- Everywhere: no Shorts shelves, no Shorts in search results, no Shorts
  entry in the sidebar, no "Shorts" filter chip. Opening a Short does nothing.
- On every launch and quit, cookies, storage and cache for YouTube and
  Google sign-in are wiped: no login, history or personalised
  recommendations carry over.

## How it works

| Mechanism | Config | Notes |
| --- | --- | --- |
| Keep only the player (+ exceptions) | `target: "ytd-watch-flexy #movie_player"` | `#movie_player` is the player element itself. YouTube *moves* it between containers for theater mode and narrow windows; the old target, `#player-container-outer`, is left empty inside a hidden container in those layouts, so isolation silently switched off and recommendations came back. |
| Hide Shorts everywhere | `hideSelectors` | Matched by link target (`a[href^="/shorts"]`), not label, so they work in any language. |
| Hide the "Shorts" chip | `hideByText` | The chip has nothing to select on but its text. English UI only. |
| Refuse Shorts pages | `blockPaths: ["/shorts"]` | Also catches YouTube's in-app navigation, which never loads a new page. |
| Forget everything | `ephemeral`, `clearOrigins` | |

Checked against live youtube.com markup in September 2026;
`test/e2e/fixtures/youtube-*.html` reproduce it for `npm test`.

## Adjusting

- Keep comments: add `"ytd-comments"` to `exceptions`.
- Keep your login: set `ephemeral: false` (and remove `clearOrigins`).
- Something reappeared after a YouTube update: inspect it in DevTools, update
  the fixture to match, then the config (same loop as in
  [notices.md](notices.md#when-facebook-changes)).

Google may refuse to sign in from apps it considers embedded browsers. The
app sends a plain Chrome user agent, which usually avoids this, but it is
Google's call.
