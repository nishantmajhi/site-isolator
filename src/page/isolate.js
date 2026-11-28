// "Keep only this": hides everything on the page except the `target` element
// and any `exceptions`, together with their ancestors and descendants.
//
// Only one thing needs hiding to make a subtree disappear: its root. So
// rather than touching every element on the page, walk up from each kept
// element and hide the siblings along the way. Everything hidden is the
// root of a subtree with nothing worth keeping in it.
//
// SPA frameworks often leave a cached, invisible copy of a previous page in
// the DOM, so the target is the first *rendered* match, not the first match.

const ISOLATE_SKIP_TAGS = new Set([
  "HEAD", "SCRIPT", "STYLE", "LINK", "META", "TEMPLATE", "NOSCRIPT", "BASE", "TITLE",
]);

function createIsolator({ target, exceptions, hiddenAttr }) {
  let hidden = new Set();

  function isRendered(el) {
    return el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  }

  function findTarget() {
    return safeQueryAll(target).find(isRendered) || null;
  }

  function computeHidden(roots) {
    const unique = Array.from(new Set(roots));
    // A root nested in another root is already kept by its outer root, and
    // treating it as separate would hide its outer root's other children.
    const disjoint = unique.filter((root) => !unique.some((other) => other !== root && other.contains(root)));
    const ancestors = new Set();
    for (const root of disjoint) {
      for (let el = root.parentElement; el; el = el.parentElement) ancestors.add(el);
    }
    const kept = new Set(disjoint);
    const next = new Set();
    for (const ancestor of ancestors) {
      for (const child of ancestor.children) {
        if (!ancestors.has(child) && !kept.has(child) && !ISOLATE_SKIP_TAGS.has(child.tagName)) {
          next.add(child);
        }
      }
    }
    return next;
  }

  function apply() {
    let targetEl = findTarget();
    if (!targetEl && hidden.size) {
      // The new target may be inside something we hid on the previous page.
      // Un-hide everything once and look again.
      hidden = syncMarked(hidden, new Set(), hiddenAttr);
      targetEl = findTarget();
    }
    if (!targetEl) return;
    const roots = [targetEl];
    for (const selector of exceptions) roots.push(...safeQueryAll(selector));
    hidden = syncMarked(hidden, computeHidden(roots), hiddenAttr);
  }

  function undo() {
    hidden = syncMarked(hidden, new Set(), hiddenAttr);
  }

  return { apply, undo, hiddenCount: () => hidden.size };
}
