// UI for File → Manage Pages. Talks to the main process only through
// window.pagesAdmin (src/preload/manage-pages.js). Rows are built from
// <template>s with textContent/value, never innerHTML, so page names and
// URLs can't inject markup.

const api = window.pagesAdmin;
const listEl = document.getElementById("pageList");
const errorEl = document.getElementById("error");
const addForm = document.getElementById("addForm");
const newUrl = document.getElementById("newUrl");
const newName = document.getElementById("newName");
const rowTemplate = document.getElementById("rowTemplate");
const editTemplate = document.getElementById("editTemplate");

let editingId = null;
let errorTimer = null;

function showError(err) {
  errorEl.textContent = err && err.message ? err.message : String(err);
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => {
    errorEl.textContent = "";
  }, 6000);
}

function clearError() {
  clearTimeout(errorTimer);
  errorEl.textContent = "";
}

// Runs an action, then re-renders on success or shows its error.
async function run(action) {
  try {
    await action();
    clearError();
    await render();
  } catch (err) {
    showError(err);
  }
}

function buildRow(page, { isActive, isOnlyPage }) {
  const li = rowTemplate.content.firstElementChild.cloneNode(true);
  li.dataset.id = page.id;
  li.querySelector(".name").textContent = page.name;
  li.querySelector(".active-badge").hidden = !isActive;
  li.querySelector(".page-url").textContent = page.url;
  li.querySelector(".page-url").title = page.url;

  const switchBtn = li.querySelector(".switch-btn");
  switchBtn.disabled = isActive;
  switchBtn.addEventListener("click", () => run(() => api.switchTo(page.id)));

  li.querySelector(".edit-btn").addEventListener("click", () => {
    editingId = page.id;
    render();
  });

  const deleteBtn = li.querySelector(".delete-btn");
  deleteBtn.disabled = isOnlyPage;
  deleteBtn.addEventListener("click", () => {
    if (confirm(`Delete "${page.name}"?`)) run(() => api.remove(page.id));
  });
  return li;
}

function buildEditRow(page) {
  const li = editTemplate.content.firstElementChild.cloneNode(true);
  li.dataset.id = page.id;
  const urlInput = li.querySelector(".edit-url");
  const nameInput = li.querySelector(".edit-name");
  urlInput.value = page.url;
  nameInput.value = page.name;
  li.querySelector(".edit-form").addEventListener("submit", (event) => {
    event.preventDefault();
    run(async () => {
      await api.update(page.id, { url: urlInput.value, name: nameInput.value });
      editingId = null;
    });
  });
  li.querySelector(".cancel-btn").addEventListener("click", () => {
    editingId = null;
    render();
  });
  return li;
}

async function render() {
  const [pages, activeId] = await Promise.all([api.list(), api.getActiveId()]);
  const rows = pages.map((page) =>
    page.id === editingId
      ? buildEditRow(page)
      : buildRow(page, { isActive: page.id === activeId, isOnlyPage: pages.length <= 1 }),
  );
  listEl.replaceChildren(...rows);
}

addForm.addEventListener("submit", (event) => {
  event.preventDefault();
  run(async () => {
    await api.add({ url: newUrl.value, name: newName.value });
    newUrl.value = "";
    newName.value = "";
    newUrl.focus();
  });
});

async function init() {
  const info = await api.info();
  document.title = info.title;
  document.getElementById("heading").textContent = info.title;
  newUrl.placeholder = `${info.domain}/pagename`;
  api.onPagesChanged(() => render().catch(showError));
  await render();
  newUrl.focus();

  // Let the main process size the window to fit the list instead of
  // scrolling inside it.
  const reportHeight = () => api.reportContentHeight(document.body.scrollHeight);
  new ResizeObserver(reportHeight).observe(document.body);
  reportHeight();
}

init().catch(showError);
