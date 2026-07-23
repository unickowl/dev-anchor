import { createMemoStore } from '../shared/storage.js';
import { filterMemos, sortMemos } from './list-logic.js';
import { ICON_SPRITE } from './icons.js';

document.getElementById('icon-defs').innerHTML = ICON_SPRITE;

const store = createMemoStore();
const listEl = document.getElementById('memo-list');
const pinnedEl = document.getElementById('pinned-section');
const emptyEl = document.getElementById('empty-state');
const searchInput = document.getElementById('search-input');
const statusFilterEl = document.getElementById('status-filter');

let allMemos = [];
let pinnedIds = [];
let currentStatusFilter = 'all';

statusFilterEl.addEventListener('click', (event) => {
  const seg = event.target.closest('.seg');
  if (!seg) return;
  currentStatusFilter = seg.dataset.status;
  statusFilterEl.querySelectorAll('.seg').forEach((el) => el.classList.toggle('active', el === seg));
  render();
});

function statusLabel(status) {
  return { todo: 'todo', in_progress: 'in_progress', pending: 'pending', done: 'done', archived: 'archived' }[status];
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
      <div class="title">${escapeHtml(memo.title) || '(未命名)'}</div>
      <div class="toggle"><svg class="icon icon-2xs"><use href="#i-chevron-down"/></svg>展開</div>
    </div>
    <div class="meta">
      <span class="status-pill ${escapeAttr(memo.status)}">${statusLabel(memo.status)}</span>
    </div>
    <div class="content collapsed">${escapeHtml(memo.content)}</div>
    <div class="links">${linksHtml}</div>
  `;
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
    label.innerHTML = '<svg class="icon icon-2xs"><use href="#i-anchor"/></svg>此頁面相關';
    pinnedEl.appendChild(label);
    for (const memo of pinnedMemos) pinnedEl.appendChild(renderCard(memo, { pinned: true }));
  }

  const filtered = sortMemos(filterMemos(allMemos, { query: searchInput.value, status: currentStatusFilter }));
  listEl.innerHTML = '';
  for (const memo of filtered) listEl.appendChild(renderCard(memo));
  emptyEl.style.display = allMemos.length === 0 ? 'block' : 'none';
}

async function refreshPinnedForActiveTab() {
  const state = await chrome.runtime.sendMessage({ type: 'DEVANCHOR_GET_STATE_FOR_ACTIVE_TAB' });
  pinnedIds = state?.memoIds ?? [];
  render();
}

searchInput.addEventListener('input', render);
chrome.tabs.onActivated.addListener(refreshPinnedForActiveTab);
chrome.tabs.onUpdated.addListener((_id, changeInfo) => {
  if (changeInfo.url) refreshPinnedForActiveTab();
});

await refresh();
await refreshPinnedForActiveTab();
