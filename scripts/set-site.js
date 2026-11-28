// Usage: node scripts/set-site.js <site>
//
// Validates sites/<site>.js and writes it to generated/current-site.js, which
// is what `npm start` and packaged builds run.

const { selectSite, runCli } = require("./sites");

runCli(() => {
  const name = process.argv[2];
  const { outFile } = selectSite(name);
  console.log(`Selected "${name}" (${outFile})`);
});
