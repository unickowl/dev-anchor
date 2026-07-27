import { createMemoStore, MEMOS_STORAGE_KEY } from '../shared/storage.js';
import { filterMemos, sortMemos } from './list-logic.js';
import { ICON_SPRITE } from './icons.js';
import { debounce } from './debounce.js';
import { buildQuickAddMemo } from './quick-add.js';
import { createMemo, updateMemo, STATUSES, isValidStatus } from '../shared/memo.js';
import { matchUrl } from '../shared/adapters.js';
import { exportToMarkdown, parseMarkdown } from '../shared/markdown.js';
import { diffImport } from '../shared/import-merge.js';
import { t, setLocale, STATUS_LABEL_KEYS } from './strings.js';

const THEME_OVERRIDE_KEY = 'devanchor_theme_override';
const LOCALE_OVERRIDE_KEY = 'devanchor_locale_override';

document.getElementById('icon-defs').innerHTML = ICON_SPRITE;

const store = createMemoStore();
const listEl = document.getElementById('memo-list');
const pinnedEl = document.getElementById('pinned-section');
const emptyEl = document.getElementById('empty-state');
const searchInput = document.getElementById('search-input');
const statusFilterEl = document.getElementById('status-filter');
const addBtn = document.getElementById('add-btn');
const quickAddBtn = document.getElementById('quick-add-btn');
const themeSelect = document.getElementById('theme-select');
const localeSelect = document.getElementById('locale-select');

let allMemos = [];
let pinnedIds = [];
let myWindowId = null; // the window THIS side panel document is docked to
let currentTabState = null; // last known {recognized, adapterId, identifier, memoIds, matchedMemos} for the active tab
let currentStatusFilter = 'all';
let isEditingLocally = false;
let themeOverride = 'auto'; // 'auto' | 'dark' | 'light'
let localeOverride = 'auto'; // 'auto' | 'zh-TW' | 'en'

// --- Theme ---------------------------------------------------------------
// Extension pages can't run inline <script> blocks (the default MV3 CSP for
// extension_pages is script-src 'self', with no way to relax it), so theme
// setup has to live here rather than in a <head> script.
const darkSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const theme = themeOverride !== 'auto' ? themeOverride : darkSchemeQuery.matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
}

function updateThemeSelectorUI() {
  themeSelect.querySelectorAll('.mini-seg').forEach((el) => el.classList.toggle('active', el.dataset.value === themeOverride));
}

darkSchemeQuery.addEventListener('change', () => {
  if (themeOverride === 'auto') applyTheme();
});

themeSelect.addEventListener('click', async (event) => {
  const seg = event.target.closest('.mini-seg');
  if (!seg) return;
  themeOverride = seg.dataset.value;
  if (themeOverride === 'auto') await chrome.storage.local.remove(THEME_OVERRIDE_KEY);
  else await chrome.storage.local.set({ [THEME_OVERRIDE_KEY]: themeOverride });
  applyTheme();
  updateThemeSelectorUI();
});

// --- Locale ----------------------------------------------------------------
function localizeStaticText() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  searchInput.placeholder = t('searchPlaceholder');
}

function updateLocaleSelectorUI() {
  localeSelect.querySelectorAll('.mini-seg').forEach((el) => el.classList.toggle('active', el.dataset.value === localeOverride));
}

localeSelect.addEventListener('click', async (event) => {
  const seg = event.target.closest('.mini-seg');
  if (!seg) return;
  localeOverride = seg.dataset.value;
  if (localeOverride === 'auto') await chrome.storage.local.remove(LOCALE_OVERRIDE_KEY);
  else await chrome.storage.local.set({ [LOCALE_OVERRIDE_KEY]: localeOverride });
  setLocale(localeOverride);
  localizeStaticText();
  updateLocaleSelectorUI();
  render();
});

async function loadPreferences() {
  const stored = await chrome.storage.local.get([THEME_OVERRIDE_KEY, LOCALE_OVERRIDE_KEY]);
  themeOverride = stored[THEME_OVERRIDE_KEY] || 'auto';
  localeOverride = stored[LOCALE_OVERRIDE_KEY] || 'auto';
  applyTheme();
  setLocale(localeOverride);
  updateThemeSelectorUI();
  updateLocaleSelectorUI();
  localizeStaticText();
}

// Applies a best-effort initial theme immediately (before storage resolves),
// so the panel is never fully unstyled even for a moment.
applyTheme();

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

// A blank title makes the (empty) contenteditable div collapse to zero
// width in the card-top flex row, making it look — and behave — as if it
// isn't there at all. Every newly created memo gets a numbered placeholder
// title instead, both so there's always something to click on and so
// several blank memos in a row stay distinguishable at a glance.
function nextUntitledTitle() {
  const prefix = t('untitledPrefix');
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escapedPrefix}(\\d+)$`);
  let max = 0;
  for (const memo of allMemos) {
    const match = memo.title.match(pattern);
    if (match) max = Math.max(max, parseInt(match[1], 10));
  }
  return `${prefix}${max + 1}`;
}

function renderCard(memo, { pinned = false } = {}) {
  const card = document.createElement('div');
  card.className = pinned ? 'card pinned' : 'card';
  card.dataset.id = memo.id;

  const linksHtml = memo.links
    .map(
      (link, index) =>
        `<span class="chip">
          <a class="chip-link" href="${escapeAttr(link.url)}" target="_blank" rel="noopener"><svg class="icon icon-2xs"><use href="#i-${
          link.adapterId === 'github_pr' ? 'pr' : 'link'
        }"/></svg>${escapeHtml(link.identifier)}</a>
          <span class="chip-remove" data-action="remove-link" data-index="${index}" title="${escapeAttr(t('removeLink'))}"><svg class="icon icon-2xs"><use href="#i-x"/></svg></span>
        </span>`
    )
    .join('');

  // Only offer the one-click "add current page" shortcut when there's a
  // recognized current page to add, and this memo isn't already linked to
  // it — otherwise it'd be a dead or redundant button.
  const canQuickAttachCurrentPage =
    currentTabState?.recognized &&
    !memo.links.some((l) => l.adapterId === currentTabState.adapterId && l.identifier === currentTabState.identifier);
  const addCurrentPageHtml = canQuickAttachCurrentPage
    ? `<span class="chip add" data-action="add-current-page"><svg class="icon icon-2xs"><use href="#i-zap"/></svg>${t('addCurrentPageLink')}</span>`
    : '';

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
    <div class="links">${linksHtml}${addCurrentPageHtml}<span class="chip add" data-action="add-link"><svg class="icon icon-2xs"><use href="#i-plus"/></svg>${t('addLink')}</span></div>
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
    // Deliberately no render() here: re-sorting immediately would jump the
    // card to a different spot the instant you change its status, which is
    // disorienting mid-interaction. The new status/order takes effect the
    // next time something else naturally re-renders the list (search,
    // status filter, tab switch, etc.).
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
    const isDuplicate = currentMemo().links.some((l) => l.adapterId === detected.adapterId && l.identifier === detected.identifier);
    if (isDuplicate) {
      window.alert(t('duplicateLinkInMemo'));
      return;
    }
    const updated = updateMemo(currentMemo(), {
      links: [...currentMemo().links, { adapterId: detected.adapterId, identifier: detected.identifier, url }],
    });
    allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
    // Unlike quick-add, a manually pasted link isn't guaranteed to match the
    // current tab — the user could paste a link to something else entirely.
    // Only pin it if it actually matches what the active tab last resolved
    // to (same staleness issue as quick-add: pinnedIds was computed before
    // this link existed, so it wouldn't otherwise pick this up until some
    // unrelated event refreshed pinning state).
    if (
      currentTabState?.recognized &&
      currentTabState.adapterId === detected.adapterId &&
      currentTabState.identifier === detected.identifier &&
      !pinnedIds.includes(updated.id)
    ) {
      pinnedIds = [...pinnedIds, updated.id];
    }
    await store.upsert(updated);
    render();
  });

  const addCurrentPageEl = card.querySelector('[data-action="add-current-page"]');
  if (addCurrentPageEl) {
    addCurrentPageEl.addEventListener('click', async () => {
      // Re-resolve the active tab's URL fresh rather than trusting
      // currentTabState's cached adapterId/identifier, so this doesn't
      // depend on exactly when pinning state was last refreshed.
      const activeTab = (await chrome.tabs.query({ active: true, windowId: myWindowId }))[0];
      const detected = activeTab?.url ? matchUrl(activeTab.url) : null;
      if (!detected) return;
      // Defense in depth: the button is only rendered when this wouldn't be
      // a duplicate, but re-check at click time too, since renderCard's
      // decision could be stale by the time this handler actually runs.
      const isDuplicate = currentMemo().links.some((l) => l.adapterId === detected.adapterId && l.identifier === detected.identifier);
      if (isDuplicate) return;
      const updated = updateMemo(currentMemo(), {
        links: [...currentMemo().links, { adapterId: detected.adapterId, identifier: detected.identifier, url: activeTab.url }],
      });
      allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
      if (!pinnedIds.includes(updated.id)) pinnedIds = [...pinnedIds, updated.id];
      await store.upsert(updated);
      render();
    });
  }

  card.querySelectorAll('[data-action="remove-link"]').forEach((el) => {
    el.addEventListener('click', async () => {
      const index = parseInt(el.dataset.index, 10);
      const updated = updateMemo(currentMemo(), {
        links: currentMemo().links.filter((_, i) => i !== index),
      });
      allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
      // Symmetric with the pinning fix above: if the removed link was the
      // reason this memo matched the current tab, it shouldn't stay pinned.
      const stillMatchesCurrentTab =
        currentTabState?.recognized &&
        updated.links.some((l) => l.adapterId === currentTabState.adapterId && l.identifier === currentTabState.identifier);
      if (!stillMatchesCurrentTab && pinnedIds.includes(updated.id)) {
        pinnedIds = pinnedIds.filter((id) => id !== updated.id);
      }
      await store.upsert(updated);
      render();
    });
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

async function createBlankMemo(overrides = {}) {
  // If a specific status filter is active, a newly created memo should land
  // directly in that bucket rather than always defaulting to 'todo' — you
  // just told the app which status you're working in.
  const status = currentStatusFilter !== 'all' ? currentStatusFilter : undefined;
  const memo = createMemo({ title: nextUntitledTitle(), status, ...overrides });
  allMemos = [memo, ...allMemos];
  await store.upsert(memo);
  render();
}

async function refreshPinnedForActiveTab() {
  const state = await chrome.runtime.sendMessage({ type: 'DEVANCHOR_GET_STATE_FOR_ACTIVE_TAB', windowId: myWindowId });
  currentTabState = state;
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
  const memo = { ...buildQuickAddMemo(link), title: nextUntitledTitle() };
  allMemos = [memo, ...allMemos];
  // Every caller of applyQuickAddLink only ever passes a link that's already
  // been confirmed to match the CURRENT active tab (that's the whole point
  // of quick-add), but pinnedIds was fetched before this memo existed —
  // waiting for a fresh background round-trip to notice it would leave the
  // brand-new memo sitting in the general list instead of "此頁面相關" until
  // some unrelated event (tab switch, etc.) happened to refresh it. Add it
  // to pinnedIds directly instead of re-querying.
  pinnedIds = [...pinnedIds, memo.id];
  await store.upsert(memo);
  render();
}

async function consumePendingQuickAdd() {
  const link = await chrome.runtime.sendMessage({ type: 'DEVANCHOR_CONSUME_PENDING_QUICK_ADD', windowId: myWindowId });
  if (link) {
    await applyQuickAddLink(link);
    return true;
  }
  return false;
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'DEVANCHOR_PENDING_QUICK_ADD') {
    chrome.tabs.query({ active: true, windowId: myWindowId }).then(async ([activeTab]) => {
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
// Theme/locale preference changes (e.g. picked in another window) are also
// applied here, but never trigger a memo refresh.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes[THEME_OVERRIDE_KEY]) {
    themeOverride = changes[THEME_OVERRIDE_KEY].newValue || 'auto';
    applyTheme();
    updateThemeSelectorUI();
  }
  if (changes[LOCALE_OVERRIDE_KEY]) {
    localeOverride = changes[LOCALE_OVERRIDE_KEY].newValue || 'auto';
    setLocale(localeOverride);
    localizeStaticText();
    updateLocaleSelectorUI();
    render();
  }
  if (changes[MEMOS_STORAGE_KEY] && !isEditingLocally) {
    refresh();
  }
});

addBtn.addEventListener('click', () => createBlankMemo());

quickAddBtn.addEventListener('click', async () => {
  const state = await refreshPinnedForActiveTab();
  if (state?.recognized && state.adapterId) {
    const url = (await chrome.tabs.query({ active: true, windowId: myWindowId }))[0]?.url;
    await applyQuickAddLink({ adapterId: state.adapterId, identifier: state.identifier, url });
  } else {
    await createBlankMemo();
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

document.addEventListener('click', (event) => {
  if (dropdown.style.display === 'none') return;
  if (dropdown.contains(event.target) || menuBtn.contains(event.target)) return;
  dropdown.style.display = 'none';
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
  // A hand-edited or corrupted export could carry a bogus status string,
  // which would otherwise silently produce NaN in sortMemos' rank lookup.
  const imported = parseMarkdown(text).map((m) => (isValidStatus(m.status) ? m : { ...m, status: 'todo' }));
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

importDialog.addEventListener('click', (event) => {
  if (event.target !== importDialog) return; // clicked inside .dialog-inner, not the backdrop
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

// Must resolve before anything below queries "the active tab" — every such
// query is scoped to this window specifically (see the lastFocusedWindow
// bug this fixes: that flag means "whichever window is OS-focused right
// now, browser-wide," which leaked one window's tab-switch into every
// other open window's side panel).
myWindowId = (await chrome.windows.getCurrent()).id;

await loadPreferences();
await refresh();
await refreshPinnedForActiveTab();
const handledPendingQuickAdd = await consumePendingQuickAdd();
if (!handledPendingQuickAdd) render();
