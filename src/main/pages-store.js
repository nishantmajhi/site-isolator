// Persisted list of pages for `multiPage: true` sites, stored as JSON in the
// app's userData directory:
//
//   { "activeId": "seed", "pages": [{ "id": "seed", "name": "tuocoexam", "url": "https://..." }] }
//
// The file is re-read on every call (the list is a handful of items, and it
// keeps the store trivially consistent) and written atomically (temp file +
// rename) so a crash mid-write can't truncate it. An unreadable file is moved
// aside rather than overwritten, so a corrupt store never silently destroys
// the user's list.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { baseDomain, normalizePageUrl } = require("./url-rules");

const FILE_NAME = "pages.json";

function nameFromUrl(url) {
  try {
    const u = new URL(url);
    const slug = u.pathname.replace(/^\/+|\/+$/g, "");
    return slug || u.hostname;
  } catch {
    return url;
  }
}

function isValidPage(page) {
  return (
    page &&
    typeof page.id === "string" &&
    page.id !== "" &&
    typeof page.name === "string" &&
    typeof page.url === "string"
  );
}

function makeStore(userDataDir, seedUrl, { log = console } = {}) {
  const filePath = path.join(userDataDir, FILE_NAME);
  const allowedDomain = baseDomain(new URL(seedUrl).hostname);

  function seed() {
    return { activeId: "seed", pages: [{ id: "seed", name: nameFromUrl(seedUrl), url: seedUrl }] };
  }

  function write(data) {
    fs.mkdirSync(userDataDir, { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
    fs.renameSync(tmp, filePath);
  }

  function quarantine(reason) {
    const backup = `${filePath}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(filePath, backup);
      log.warn(`[pages] ${reason}; moved it to ${backup} and started a fresh list`);
    } catch (err) {
      log.warn(`[pages] ${reason}; could not back it up (${err.message})`);
    }
  }

  function read() {
    let raw;
    try {
      raw = fs.readFileSync(filePath, "utf-8");
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
      const fresh = seed();
      write(fresh);
      return fresh;
    }

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      quarantine(`${FILE_NAME} is not valid JSON`);
      const fresh = seed();
      write(fresh);
      return fresh;
    }

    const pages = Array.isArray(data && data.pages) ? data.pages.filter(isValidPage) : [];
    if (!pages.length) {
      quarantine(`${FILE_NAME} has no usable pages`);
      const fresh = seed();
      write(fresh);
      return fresh;
    }
    const activeId = pages.some((p) => p.id === data.activeId) ? data.activeId : pages[0].id;
    return { activeId, pages };
  }

  function find(data, id) {
    const page = data.pages.find((p) => p.id === id);
    if (!page) throw new Error(`No page with id ${id}`);
    return page;
  }

  // Stored URLs are compared in canonical form: the seed comes from the
  // config as written ("https://www.youtube.com"), while added pages are
  // already normalized ("https://www.youtube.com/").
  function canonical(url) {
    try {
      const parsed = new URL(url);
      parsed.hash = "";
      return parsed.toString();
    } catch {
      return url;
    }
  }

  function assertUnique(data, url, exceptId) {
    const clash = data.pages.find((p) => canonical(p.url) === url && p.id !== exceptId);
    if (clash) throw new Error(`That page is already saved as "${clash.name}"`);
  }

  return {
    allowedDomain,
    filePath,

    list() {
      return read().pages;
    },

    getActive() {
      const data = read();
      return data.pages.find((p) => p.id === data.activeId);
    },

    add({ name, url } = {}) {
      const data = read();
      const normalizedUrl = normalizePageUrl(url, allowedDomain);
      assertUnique(data, normalizedUrl);
      const page = {
        id: crypto.randomUUID(),
        name: String(name == null ? "" : name).trim() || nameFromUrl(normalizedUrl),
        url: normalizedUrl,
      };
      data.pages.push(page);
      write(data);
      return page;
    },

    update(id, { name, url } = {}) {
      const data = read();
      const page = find(data, id);
      if (url !== undefined) {
        const normalizedUrl = normalizePageUrl(url, allowedDomain);
        assertUnique(data, normalizedUrl, id);
        page.url = normalizedUrl;
      }
      if (name !== undefined) page.name = String(name == null ? "" : name).trim() || page.name;
      write(data);
      return page;
    },

    remove(id) {
      const data = read();
      find(data, id);
      if (data.pages.length <= 1) throw new Error("Can't delete the last remaining page");
      data.pages = data.pages.filter((p) => p.id !== id);
      if (data.activeId === id) data.activeId = data.pages[0].id;
      write(data);
      return data.pages;
    },

    setActive(id) {
      const data = read();
      const page = find(data, id);
      data.activeId = id;
      write(data);
      return page;
    },
  };
}

module.exports = { makeStore, nameFromUrl };
