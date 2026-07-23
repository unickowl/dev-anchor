import { createMemoStore } from '../shared/storage.js';
import { filterMemos, sortMemos } from './list-logic.js';
import { ICON_SPRITE } from './icons.js';
import { debounce } from './debounce.js';
import { buildQuickAddMemo } from './quick-add.js';
import { createMemo, updateMemo, STATUSES } from '../shared/memo.js';
import { matchUrl } from '../shared/adapters.js';
import { exportToMarkdown, parseMarkdown } from '../shared/markdown.js';
import { diffImport } from '../shared/import-merge.js';
import { t, STATUS_LABEL_KEYS } from './strings.js';

// Theme: extension pages can't run inline <script> blocks (the default MV3
// CSP for extension_pages is script-src 'self', with no way to relax it),
// so the initial theme has to be set here rather than in a <head> script —
// this file is loaded via <script type="module" src="...">, which IS
// allowed. Also keeps it in sync if the OS theme changes while open.
function applyPreferredTheme(mql) {
  document.documentElement.dataset.theme = mql.matches ? 'dark' : 'light';
}
const darkSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
applyPreferredTheme(darkSchemeQuery);
darkSchemeQuery.addEventListener('change', applyPreferredTheme);

document.getElementById('icon-defs').innerHTML = ICON_SPRITE;

// Locale: translate every static label once at boot. Dynamic content
// generated later (renderCard, dialogs) calls t() directly.
document.querySelectorAll('[data-i18n]').forEach((el) => {
  el.textContent = t(el.dataset.i18n);
});

const store = createMemoStore();
const listEl = document.getElementById('memo-list');
const pinnedEl = document.getElementById('pinned-section');
const emptyEl = document.getElementById('empty-state');
const searchInput = document.getElementById('search-input');
const statusFilterEl = document.getElementById('status-filter');
const addBtn = document.getElementById('add-btn');
const quickAddBtn = document.getElementById('quick-add-btn');

searchInput.placeholder = t('searchPlaceholder');

let allMemos = [];
let pinnedIds = [];
let currentStatusFilter = 'all';
let isEditingLocally = false;

document.addEventListener('focusin', (e) => {
  if (e.target.matches('.title, .content')) isEditingLocally = true;
});
document.addEventListener('focusout', (e) => {
  if (e.target.matches('.title, .content')) isEditingLocally = false;
});

statusFilterEl.addEventListener('click', (event) => {
  const seg = event.target.closest('.seg');
  if (!seg) return;
  currentStatusFilter = seg.dataset.status;
  statusFilterEl.querySelectorAll('.seg').forEach((el) => el.classList.toggle('active', el === seg));
  render();
});

const debouncedSavers = new Map();

function getDebouncedSaver(memoId) {
  if (!debouncedSavers.has(memoId)) {
    debouncedSavers.set(
      memoId,
      debounce(async (memo) => {
        await store.upsert(memo);
        const indicator = document.querySelector(`.card[data-id="${memo.id}"] .saved-indicator`);
        if (indicator) {
          indicator.style.opacity = '1';
          setTimeout(() => (indicator.style.opacity = '0'), 1200);
        }
      }, 600)
    );
  }
  return debouncedSavers.get(memoId);
}

function statusOptionsHtml(current) {
  return STATUSES.map((s) => `<option value="${s}" ${s === current ? 'selected' : ''}>${t(STATUS_LABEL_KEYS[s])}</option>`).join('');
}

function renderCard(memo, { pinned = false } = {}) {
  const card = document.createElement('div');
  card.className = pinned ? 'card pinned' : 'card';
  card.dataset.id = memo.id;

  const linksHtml = memo.links
    .map(
      (link) =>
        `<a class="chip" href="${escapeAttr(link.url)}" target="_blank" rel="noopener"><svg class="icon icon-2xs"><use href="#i-${
          link.adapterId === 'github_pr' ? 'pr' : 'link'
        }"/></svg>${escapeHtml(link.identifier)}</a>`
    )
    .join('');

  card.innerHTML = `
    <div class="card-top">
      <div class="title" contenteditable="true">${escapeHtml(memo.title)}</div>
      <div class="card-actions">
        <div class="toggle" data-action="toggle"><svg class="icon icon-2xs"><use href="#i-chevron-down"/></svg>${t('expand')}</div>
        <div class="delete-btn" data-action="delete" title="${escapeAttr(t('deleteTitle'))}"><svg class="icon icon-2xs"><use href="#i-trash"/></svg></div>
      </div>
    </div>
    <div class="meta">
      <select class="status-select">${statusOptionsHtml(memo.status)}</select>
      <span class="saved-indicator" style="opacity:0;font-size:10px;color:var(--status-done-text);">${t('savedIndicator')}</span>
    </div>
    <div class="content collapsed" contenteditable="true">${escapeHtml(memo.content)}</div>
    <div class="links">${linksHtml}<span class="chip add" data-action="add-link"><svg class="icon icon-2xs"><use href="#i-plus"/></svg>${t('addLink')}</span></div>
  `;

  const titleEl = card.querySelector('.title');
  const contentEl = card.querySelector('.content');
  const statusEl = card.querySelector('.status-select');
  const toggleEl = card.querySelector('.toggle');
  const deleteEl = card.querySelector('[data-action="delete"]');

  function currentMemo() {
    return allMemos.find((m) => m.id === memo.id);
  }

  titleEl.addEventListener('input', () => {
    const updated = updateMemo(currentMemo(), { title: titleEl.textContent });
    allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
    getDebouncedSaver(updated.id)(updated);
  });

  contentEl.addEventListener('input', () => {
    const updated = updateMemo(currentMemo(), { content: contentEl.textContent });
    allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
    getDebouncedSaver(updated.id)(updated);
  });

  statusEl.addEventListener('change', async () => {
    const updated = updateMemo(currentMemo(), { status: statusEl.value });
    allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
    await store.upsert(updated);
    render();
  });

  toggleEl.addEventListener('click', () => {
    contentEl.classList.toggle('collapsed');
    toggleEl.innerHTML = contentEl.classList.contains('collapsed')
      ? `<svg class="icon icon-2xs"><use href="#i-chevron-down"/></svg>${t('expand')}`
      : `<svg class="icon icon-2xs"><use href="#i-chevron-up"/></svg>${t('collapse')}`;
  });

  deleteEl.addEventListener('click', async () => {
    if (!window.confirm(t('deleteConfirm'))) return;
    await store.remove(memo.id);
    allMemos = allMemos.filter((m) => m.id !== memo.id);
    debouncedSavers.delete(memo.id);
    render();
  });

  card.querySelector('[data-action="add-link"]').addEventListener('click', async () => {
    const url = window.prompt(t('promptLink'));
    if (!url) return;
    const detected = matchUrl(url);
    if (!detected) {
      window.alert(t('unrecognizedLink'));
      return;
    }
    const updated = updateMemo(currentMemo(), {
      links: [...currentMemo().links, { adapterId: detected.adapterId, identifier: detected.identifier, url }],
    });
    allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
    await store.upsert(updated);
    render();
  });

  return card;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, '&quot;');
}

async function refresh() {
  allMemos = await store.getAll();
  render();
}

function render() {
  pinnedEl.innerHTML = '';
  const pinnedMemos = allMemos.filter((m) => pinnedIds.includes(m.id));
  if (pinnedMemos.length > 0) {
    const label = document.createElement('div');
    label.className = 'section-label';
    label.innerHTML = `<svg class="icon icon-2xs"><use href="#i-anchor"/></svg>${t('pinnedLabel')}`;
    pinnedEl.appendChild(label);
    for (const memo of pinnedMemos) pinnedEl.appendChild(renderCard(memo, { pinned: true }));
  }

  const nonPinnedMemos = allMemos.filter((m) => !pinnedIds.includes(m.id));
  const filtered = sortMemos(filterMemos(nonPinnedMemos, { query: searchInput.value, status: currentStatusFilter }));
  listEl.innerHTML = '';
  for (const memo of filtered) listEl.appendChild(renderCard(memo));
  emptyEl.style.display = allMemos.length === 0 ? 'block' : 'none';
}

function highlightCard(memoId) {
  const card = document.querySelector(`.card[data-id="${memoId}"]`);
  if (card) {
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1200);
  }
}

async function refreshPinnedForActiveTab() {
  const state = await chrome.runtime.sendMessage({ type: 'DEVANCHOR_GET_STATE_FOR_ACTIVE_TAB' });
  pinnedIds = state?.memoIds ?? [];
  return state;
}

// Creates a memo pre-attached to `link`, unless one already exists — in that
// case the existing memo is highlighted instead of creating a duplicate.
// Always re-renders exactly once; callers should not render() again after.
async function applyQuickAddLink(link) {
  const existing = allMemos.find((m) => m.links.some((l) => l.adapterId === link.adapterId && l.identifier === link.identifier));
  if (existing) {
    render();
    highlightCard(existing.id);
    return;
  }
  const memo = buildQuickAddMemo(link);
  allMemos = [memo, ...allMemos];
  await store.upsert(memo);
  render();
}

async function consumePendingQuickAdd() {
  const link = await chrome.runtime.sendMessage({ type: 'DEVANCHOR_CONSUME_PENDING_QUICK_ADD' });
  if (link) {
    await applyQuickAddLink(link);
    return true;
  }
  return false;
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'DEVANCHOR_PENDING_QUICK_ADD') {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(async ([activeTab]) => {
      if (activeTab && activeTab.id === message.tabId) {
        await applyQuickAddLink(message.link);
      }
    });
  }
});

// Cross-tab/window sync: if a memo is created/edited/deleted from another
// window's side panel, chrome.storage.onChanged fires here too (it's a
// native, push-based event — no polling), so pick up the change and
// re-render. Skipped while the user has an active title/content edit in
// this panel, so a remote change never yanks focus/cursor mid-typing.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (isEditingLocally) return;
  refresh();
});

addBtn.addEventListener('click', async () => {
  const memo = createMemo();
  allMemos = [memo, ...allMemos];
  await store.upsert(memo);
  render();
});

quickAddBtn.addEventListener('click', async () => {
  const state = await refreshPinnedForActiveTab();
  if (state?.recognized && state.adapterId) {
    const url = (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.url;
    await applyQuickAddLink({ adapterId: state.adapterId, identifier: state.identifier, url });
  } else {
    const memo = createMemo();
    allMemos = [memo, ...allMemos];
    await store.upsert(memo);
    render();
  }
});

searchInput.addEventListener('input', render);
chrome.tabs.onActivated.addListener(async () => {
  await refreshPinnedForActiveTab();
  render();
});
chrome.tabs.onUpdated.addListener(async (_id, changeInfo) => {
  if (changeInfo.url) {
    await refreshPinnedForActiveTab();
    render();
  }
});

const menuBtn = document.getElementById('menu-btn');
const dropdown = document.getElementById('dropdown');
const exportItem = document.getElementById('export-item');
const importItem = document.getElementById('import-item');
const importFileInput = document.getElementById('import-file-input');
const importDialog = document.getElementById('import-dialog');
const importDesc = document.getElementById('import-desc');
const countInsert = document.getElementById('count-insert');
const countUpdate = document.getElementById('count-update');
const countSkip = document.getElementById('count-skip');
const importCancel = document.getElementById('import-cancel');
const importConfirm = document.getElementById('import-confirm');

menuBtn.addEventListener('click', () => {
  dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
});

exportItem.addEventListener('click', () => {
  dropdown.style.display = 'none';
  const markdown = exportToMarkdown(allMemos);
  const blob = new Blob([markdown], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `devanchor-export-${date}.md`;
  a.click();
  URL.revokeObjectURL(url);
});

importItem.addEventListener('click', () => {
  dropdown.style.display = 'none';
  importFileInput.click();
});

let pendingImportDiff = null;

importFileInput.addEventListener('change', async () => {
  const file = importFileInput.files[0];
  if (!file) return;
  const text = await file.text();
  const imported = parseMarkdown(text);
  pendingImportDiff = diffImport(allMemos, imported);
  importDesc.textContent = t('importDesc', file.name, imported.length);
  countInsert.textContent = t('countSuffix', pendingImportDiff.toInsert.length);
  countUpdate.textContent = t('countSuffix', pendingImportDiff.toUpdate.length);
  countSkip.textContent = t('countSuffix', pendingImportDiff.toSkip.length);
  importDialog.style.display = 'flex';
  importFileInput.value = '';
});

importCancel.addEventListener('click', () => {
  importDialog.style.display = 'none';
  pendingImportDiff = null;
});

importConfirm.addEventListener('click', async () => {
  if (!pendingImportDiff) return;
  for (const memo of [...pendingImportDiff.toInsert, ...pendingImportDiff.toUpdate]) {
    await store.upsert(memo);
  }
  importDialog.style.display = 'none';
  pendingImportDiff = null;
  await refresh();
});

await refresh();
await refreshPinnedForActiveTab();
const handledPendingQuickAdd = await consumePendingQuickAdd();
if (!handledPendingQuickAdd) render();
