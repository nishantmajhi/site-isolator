// Template for a new site. Copy to sites/<your-site>.js (lowercase, dashes),
// fill in, then `npm run dev <your-site>`. Files starting with "_" are never
// offered as sites. Every key except appTitle and url is optional; unknown
// keys are rejected so typos don't fail silently.
module.exports = {
  // Window title, and the app's name when packaged.
  appTitle: "My Site",
  // Packaged app id (reverse-DNS). Defaults to com.siteisolator.<file name>.
  // appId: "com.example.mysite",

  // Page the app opens (and Go → Home returns to).
  url: "https://www.example.com",

  // Keep only this element (plus its ancestors and descendants) and hide
  // everything else, on pages where it is present. Omit to hide nothing
  // this way.
  // target: "#main-content",
  // More elements to keep alongside `target`.
  // exceptions: ["#search"],

  // CSS selectors hidden on every page.
  hideSelectors: [],
  // Extra CSS injected on every page, e.g. to remove space a hidden
  // element leaves behind.
  // css: "",
  // Elements CSS can't select, matched by their exact text.
  // hideByText: [{ selector: "button", text: "Upgrade" }],

  // Path segments this app refuses to open, e.g. ["/shorts"].
  blockPaths: [],

  // Keep a list of pages (same site) editable from File → Manage Pages….
  // `url` then only seeds the list.
  // multiPage: true,
  // pageManagerLabel: "Manage Pages…",

  // Adds Go → Log In… ({home} becomes the current page URL, encoded).
  // loginUrl: "https://www.example.com/login?next={home}",

  // Forget everything for these origins on every launch and quit.
  // ephemeral: true,
  // clearOrigins: ["https://www.example.com"],
};
