// Session-level settings for the site's browsing session.

// Electron grants every permission request (camera, microphone, location,
// notifications, ...) unless told otherwise. Only what a reading/watching
// app needs is allowed.
const ALLOWED_PERMISSIONS = new Set(["fullscreen", "clipboard-sanitized-write"]);

function isPermissionAllowed(permission) {
  return ALLOWED_PERMISSIONS.has(permission);
}

function applyPermissionPolicy(ses) {
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(isPermissionAllowed(permission));
  });
  ses.setPermissionCheckHandler((webContents, permission) => isPermissionAllowed(permission));
}

// Electron's default user agent adds "<app name>/<version>" and
// "Electron/<version>" to Chrome's. Sites sniff for those: Google sign-in
// refuses "embedded browsers", others serve degraded pages. This makes it
// the user agent the same Chrome version sends, including Chrome's own
// "<major>.0.0.0" version reduction.
function cleanUserAgent(userAgent) {
  return userAgent
    .replace(/\(KHTML, like Gecko\).*?Chrome\//, "(KHTML, like Gecko) Chrome/")
    .replace(/Chrome\/(\d+)\.[\d.]+/, "Chrome/$1.0.0.0")
    .replace(/ Electron\/\S+/, "");
}

// Storage types Electron's clearStorageData accepts. (Unknown names are
// silently ignored, which is how "caches" never cleared Cache Storage.)
const CLEARABLE_STORAGES = [
  "cookies",
  "filesystem",
  "indexdb",
  "localstorage",
  "shadercache",
  "websql",
  "serviceworkers",
  "cachestorage",
];

// Wipes only the listed origins, never the whole session, so the ad
// blocker's own chrome-extension:// storage survives. The HTTP cache can't be
// cleared per origin, so it is cleared entirely; nothing needs to persist in
// it.
async function clearSiteData(ses, origins, log = console) {
  const failed = [];
  for (const origin of origins) {
    try {
      await ses.clearStorageData({ origin, storages: CLEARABLE_STORAGES });
    } catch (err) {
      failed.push(origin);
      log.error(`[ephemeral] failed clearing ${origin}:`, err);
    }
  }
  try {
    await ses.clearCache();
  } catch (err) {
    log.error("[ephemeral] failed clearing HTTP cache:", err);
  }
  if (origins.length) log.info(`[ephemeral] cleared site data for: ${origins.join(", ")}`);
  return { failed };
}

module.exports = {
  isPermissionAllowed,
  applyPermissionPolicy,
  cleanUserAgent,
  clearSiteData,
  CLEARABLE_STORAGES,
};
