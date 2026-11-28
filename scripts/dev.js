// Usage: npm run dev <site>
//
// Runs a site straight from sites/<site>.js without selecting it for builds.
// Each site gets its own development profile, so cookies and saved pages
// don't leak between sites.

const { spawn } = require("child_process");
const electron = require("electron");
const { loadSite, sitePath, runCli, ROOT } = require("./sites");

runCli(() => {
  const name = process.argv[2];
  loadSite(name); // validate first: a readable error beats a crashed window
  const child = spawn(electron, [ROOT, ...process.argv.slice(3)], {
    stdio: "inherit",
    env: { ...process.env, SITE_ISOLATOR_CONFIG: sitePath(name) },
  });
  child.on("exit", (code) => process.exit(code === null ? 1 : code));
});
