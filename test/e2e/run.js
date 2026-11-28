// Entry point for the Electron tests: `npm run test:e2e [-- <name filter>]`.
// Runs every *.spec.js in this folder inside one Electron process with a
// throwaway profile directory.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { app } = require("electron");
const { run } = require("./harness");

const PROFILE_PREFIX = "site-isolator-e2e-";

// On Windows Chromium still holds the profile open when this process tries
// to delete it, so each run would leave its profile (and the uBlock copy in
// it, tens of MB) behind. Earlier runs' profiles are no longer locked: clear
// them first.
for (const entry of fs.readdirSync(os.tmpdir())) {
  if (entry.startsWith(PROFILE_PREFIX)) {
    try {
      fs.rmSync(path.join(os.tmpdir(), entry), { recursive: true, force: true });
    } catch {
      // In use by another run; leave it.
    }
  }
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX));
app.setPath("userData", profile);

// Keep the process alive when test windows close.
app.on("window-all-closed", () => {});

app.whenReady().then(async () => {
  for (const file of fs.readdirSync(__dirname).filter((f) => f.endsWith(".spec.js")).sort()) {
    require(path.join(__dirname, file));
  }
  const filter = process.argv.slice(2).find((arg) => !arg.startsWith("-") && !arg.endsWith(".js"));
  let failures = 1;
  try {
    failures = await run(filter);
  } finally {
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch {
      // Chromium may still hold files open on Windows; it's a temp dir.
    }
    app.exit(failures ? 1 : 0);
  }
});
