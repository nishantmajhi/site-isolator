// Hides elements by their visible text, for elements that CSS can't reach
// because they have no id, class or attribute to select on (YouTube's
// "Shorts" filter chip is just <div>Shorts</div>).
//
// Matching is case-insensitive on the element's whole text, with whitespace
// collapsed. Re-evaluated on every pass, not just once, because frameworks
// recycle nodes: a chip that said "Shorts" may later say "Music", and must
// come back when it does.

function normalizeText(text) {
  return String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function createTextHider({ rules, hiddenAttr }) {
  const wanted = rules.map((rule) => ({ selector: rule.selector, text: normalizeText(rule.text) }));
  let hidden = new Set();

  function apply() {
    const next = new Set();
    for (const { selector, text } of wanted) {
      for (const el of safeQueryAll(selector)) {
        if (normalizeText(el.textContent) === text) next.add(el);
      }
    }
    hidden = syncMarked(hidden, next, hiddenAttr);
  }

  function undo() {
    hidden = syncMarked(hidden, new Set(), hiddenAttr);
  }

  return { apply, undo, hiddenCount: () => hidden.size };
}
