// A minimal test runner for code that has to run inside Electron (node:test
// can't drive BrowserWindows). test() registers, run() executes in order and
// reports in the same ✔/✖ style as node:test.

const tests = [];

function test(name, fn, { skip = false, timeout = 30000 } = {}) {
  tests.push({ name, fn, skip, timeout });
}

function withTimeout(promise, ms, name) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms: ${name}`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function run(filter) {
  const selected = tests.filter((t) => !filter || t.name.includes(filter));
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const t of selected) {
    const skipReason = typeof t.skip === "function" ? t.skip() : t.skip;
    if (skipReason) {
      skipped++;
      console.log(`﹣ ${t.name} # SKIP ${skipReason === true ? "" : skipReason}`);
      continue;
    }
    const start = Date.now();
    try {
      await withTimeout(Promise.resolve().then(t.fn), t.timeout, t.name);
      passed++;
      console.log(`✔ ${t.name} (${Date.now() - start}ms)`);
    } catch (err) {
      failed++;
      console.log(`✖ ${t.name} (${Date.now() - start}ms)`);
      console.log(`  ${String((err && err.stack) || err).replace(/\n/g, "\n  ")}`);
    }
  }
  console.log(`ℹ tests ${selected.length}\nℹ pass ${passed}\nℹ fail ${failed}\nℹ skipped ${skipped}`);
  return failed;
}

module.exports = { test, run };
