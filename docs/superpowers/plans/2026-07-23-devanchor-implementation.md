# DevAnchor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the DevAnchor Chrome extension (Manifest V3): a side-panel dev memo tool that auto-highlights when the active tab matches a bound GitHub PR or OmniBPM ticket, per `docs/superpowers/specs/2026-07-23-devanchor-design.md`.

**Architecture:** Pure, framework-free logic modules (adapters, memo model, matching index, storage wrapper, markdown export/import) live under `src/shared/` and are unit-tested with Node's built-in test runner. A background service worker centralizes tab-matching and pushes results to a native Chrome side panel and a content-script badge. No bundler, no npm runtime dependencies — vanilla JS/HTML/CSS throughout.

**Tech Stack:** Chrome Extension Manifest V3 (`chrome.storage.local`, `chrome.sidePanel`, `chrome.webNavigation`, `chrome.tabs`), vanilla ES modules, Node.js 20+ with `node:test` for unit tests (no npm dependencies).

## Global Constraints

- Storage: `chrome.storage.local` only — no sync, no backend (spec §1, §8).
- No framework, no bundler, no runtime npm dependencies (spec §9).
- Icons: hand-rolled Lucide-style SVGs, defined as `<symbol viewBox="0 0 24 24">`, never `<g>` — verified by an automated regression test (spec §6).
- No emoji anywhere in the UI — SVG icons only (spec §6).
- Icon sizing uses the fixed scale: `--i-2xs:10px`, `--i-xs:12px`, `--i-sm:14px`, `--i-md:16px` — no ad-hoc inline size overrides (spec §6).
- Memo editing is inline/`contenteditable` with autosave — no separate add/edit form (spec §5.2).
- Link chips open in a new tab — normal external-link behavior, not same-tab navigation (spec §5.2).
- Status enum is exactly `todo | in_progress | pending | done | archived`; `archived` hidden from the default list view (spec §3).
- Node.js 20+ is required to run the test suite (`node:test`'s `mock.timers` API).

---

## File Structure

```
dev-anchor/
├── manifest.json
├── package.json
├── src/
│   ├── shared/                    # pure logic, used by background + sidepanel
│   │   ├── adapters.js            # ADAPTERS registry, matchUrl(), getAdapter()
│   │   ├── memo.js                # createMemo(), updateMemo(), STATUSES
│   │   ├── matching.js            # buildIndex(), matchTab()
│   │   ├── storage.js             # createMemoStore() over chrome.storage.local
│   │   ├── markdown.js            # exportToMarkdown(), parseMarkdown()
│   │   └── import-merge.js        # diffImport()
│   ├── background/
│   │   └── background.js          # service worker: index lifecycle, webNavigation, messaging
│   ├── content/
│   │   ├── content-badge.js       # on-page badge, two states
│   │   └── content-badge.css
│   └── sidepanel/
│       ├── sidepanel.html
│       ├── tokens.css             # design tokens (dark/light)
│       ├── sidepanel.css          # component styles
│       ├── icons.js               # ICON_SPRITE string (symbol/viewBox defs)
│       ├── list-logic.js          # filterMemos(), sortMemos()
│       ├── debounce.js            # debounce()
│       ├── quick-add.js           # buildQuickAddMemo()
│       └── sidepanel.js           # DOM wiring: render, edit, add, export/import
├── icons/                         # extension toolbar icons (16/48/128 png) — placeholders
└── tests/
    ├── adapters.test.js
    ├── memo.test.js
    ├── matching.test.js
    ├── storage.test.js
    ├── markdown.test.js
    ├── import-merge.test.js
    ├── icons.test.js
    ├── list-logic.test.js
    ├── debounce.test.js
    └── quick-add.test.js
```

---

## Task 1: Project scaffolding

**Files:**
- Create: `package.json`
- Create: `manifest.json`
- Create: `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png` (placeholder — any valid PNG)
- Create: `.gitignore` entry (already present from brainstorming phase)

**Interfaces:**
- Produces: the extension shell that every later task loads into.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "dev-anchor",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test tests/"
  },
  "engines": {
    "node": ">=20"
  }
}
```

- [ ] **Step 2: Create `manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "DevAnchor",
  "version": "0.1.0",
  "description": "Auto-highlighting dev memo linked to GitHub PRs and OmniBPM tickets.",
  "permissions": ["storage", "sidePanel", "tabs", "webNavigation"],
  "host_permissions": [
    "https://github.com/*/*/pull/*",
    "https://omnibpm.owlting.com/static/index.html*"
  ],
  "background": {
    "service_worker": "src/background/background.js",
    "type": "module"
  },
  "side_panel": {
    "default_path": "src/sidepanel/sidepanel.html"
  },
  "content_scripts": [
    {
      "matches": ["https://github.com/*/*/pull/*"],
      "js": ["src/content/content-badge.js"],
      "css": ["src/content/content-badge.css"]
    },
    {
      "matches": ["https://omnibpm.owlting.com/static/index.html*"],
      "js": ["src/content/content-badge.js"],
      "css": ["src/content/content-badge.css"]
    }
  ],
  "action": {
    "default_title": "DevAnchor"
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

- [ ] **Step 3: Create placeholder PNG icons**

Run: `mkdir -p icons && for size in 16 48 128; do printf '\x89PNG\r\n\x1a\n' > icons/icon${size}.png; done`

These are throwaway placeholders (invalid PNGs, just enough for Chrome to not error on missing files) — Nick will replace them with real artwork before shipping; the extension still loads with them.

- [ ] **Step 4: Verify the extension loads**

Manual test (no automated test possible for manifest wiring):
1. Open `chrome://extensions`, enable Developer Mode.
2. Click "Load unpacked", select the `dev-anchor` folder.
3. Expected: extension loads with no red error banner (a warning about invalid icon PNGs is acceptable at this stage).

- [ ] **Step 5: Commit**

```bash
git add package.json manifest.json icons/
git commit -m "chore: scaffold extension shell (manifest, package.json, placeholder icons)"
```

---

## Task 2: Adapters module

**Files:**
- Create: `src/shared/adapters.js`
- Test: `tests/adapters.test.js`

**Interfaces:**
- Produces: `matchUrl(url) -> {adapterId, identifier} | null`, `getAdapter(adapterId) -> Adapter | null`, `ADAPTERS` array. Later tasks (matching.js, markdown.js, sidepanel quick-add) depend on `matchUrl`'s exact return shape.

- [ ] **Step 1: Write the failing tests**

Create `tests/adapters.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchUrl, getAdapter } from '../src/shared/adapters.js';

test('matchUrl recognizes a GitHub PR url', () => {
  const result = matchUrl('https://github.com/owlting/owlpay-frontend-admin/pull/123');
  assert.deepEqual(result, { adapterId: 'github_pr', identifier: 'owlting/owlpay-frontend-admin#123' });
});

test('matchUrl recognizes an OmniBPM ticket url', () => {
  const result = matchUrl('https://omnibpm.owlting.com/static/index.html#/todo?doc=OOO27B3A');
  assert.deepEqual(result, { adapterId: 'omnibpm', identifier: 'OOO27B3A' });
});

test('matchUrl returns null for an unrelated url', () => {
  assert.equal(matchUrl('https://github.com/owlting/owlpay-frontend-admin/issues/9'), null);
  assert.equal(matchUrl('https://example.com'), null);
});

test('getAdapter returns the adapter by id, or null', () => {
  assert.equal(getAdapter('github_pr').label, 'GitHub PR');
  assert.equal(getAdapter('unknown_adapter'), null);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/adapters.test.js`
Expected: FAIL — `Cannot find module '../src/shared/adapters.js'`

- [ ] **Step 3: Write the implementation**

Create `src/shared/adapters.js`:

```js
export const ADAPTERS = [
  {
    id: 'github_pr',
    label: 'GitHub PR',
    pattern: /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/,
    extract(url) {
      const m = url.match(this.pattern);
      if (!m) return null;
      const [, owner, repo, number] = m;
      return `${owner}/${repo}#${number}`;
    },
  },
  {
    id: 'omnibpm',
    label: 'OmniBPM',
    pattern: /^https:\/\/omnibpm\.owlting\.com\/static\/index\.html#\/todo\?doc=([A-Za-z0-9]+)/,
    extract(url) {
      const m = url.match(this.pattern);
      return m ? m[1] : null;
    },
  },
];

export function matchUrl(url) {
  for (const adapter of ADAPTERS) {
    const identifier = adapter.extract(url);
    if (identifier) return { adapterId: adapter.id, identifier };
  }
  return null;
}

export function getAdapter(adapterId) {
  return ADAPTERS.find((a) => a.id === adapterId) ?? null;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/adapters.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/shared/adapters.js tests/adapters.test.js
git commit -m "feat: add URL-matching adapters for GitHub PR and OmniBPM"
```

---

## Task 3: Memo model module

**Files:**
- Create: `src/shared/memo.js`
- Test: `tests/memo.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces: `createMemo(partial?) -> Memo`, `updateMemo(memo, patch) -> Memo`, `isValidStatus(status) -> boolean`, `STATUSES` array. `Memo` shape: `{id, title, content, status, links, createdAt, updatedAt}` — every later task that reads/writes memos uses this exact shape.

- [ ] **Step 1: Write the failing tests**

Create `tests/memo.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemo, updateMemo, isValidStatus, STATUSES } from '../src/shared/memo.js';

test('createMemo fills in defaults, an id, and matching timestamps', () => {
  const memo = createMemo({ title: 'Fix bug' });
  assert.equal(memo.title, 'Fix bug');
  assert.equal(memo.content, '');
  assert.equal(memo.status, 'todo');
  assert.deepEqual(memo.links, []);
  assert.match(memo.id, /^[0-9a-f-]{36}$/);
  assert.equal(memo.createdAt, memo.updatedAt);
});

test('createMemo accepts explicit status and links', () => {
  const link = { adapterId: 'github_pr', identifier: 'o/r#1', url: 'https://github.com/o/r/pull/1' };
  const memo = createMemo({ title: 'A', status: 'pending', links: [link] });
  assert.equal(memo.status, 'pending');
  assert.deepEqual(memo.links, [link]);
});

test('updateMemo preserves id/createdAt and bumps updatedAt', async () => {
  const memo = createMemo({ title: 'A' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const updated = updateMemo(memo, { title: 'B' });
  assert.equal(updated.id, memo.id);
  assert.equal(updated.createdAt, memo.createdAt);
  assert.equal(updated.title, 'B');
  assert.ok(updated.updatedAt > memo.createdAt);
});

test('isValidStatus checks against the fixed status list', () => {
  assert.equal(isValidStatus('todo'), true);
  assert.equal(isValidStatus('archived'), true);
  assert.equal(isValidStatus('bogus'), false);
  assert.deepEqual(STATUSES, ['todo', 'in_progress', 'pending', 'done', 'archived']);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/memo.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/shared/memo.js`:

```js
export const STATUSES = ['todo', 'in_progress', 'pending', 'done', 'archived'];

export function createMemo({ title = '', content = '', status = 'todo', links = [] } = {}) {
  const now = Date.now();
  return {
    id: globalThis.crypto.randomUUID(),
    title,
    content,
    status,
    links,
    createdAt: now,
    updatedAt: now,
  };
}

export function updateMemo(memo, patch) {
  return {
    ...memo,
    ...patch,
    id: memo.id,
    createdAt: memo.createdAt,
    updatedAt: Date.now(),
  };
}

export function isValidStatus(status) {
  return STATUSES.includes(status);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/memo.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/shared/memo.js tests/memo.test.js
git commit -m "feat: add memo model (createMemo/updateMemo/status enum)"
```

---

## Task 4: Matching / index engine

**Files:**
- Create: `src/shared/matching.js`
- Test: `tests/matching.test.js`

**Interfaces:**
- Consumes: `matchUrl` from `src/shared/adapters.js` (Task 2), `createMemo` from `src/shared/memo.js` (Task 3, test-only).
- Produces: `buildIndex(memos) -> Map<string, Set<string>>`, `matchTab(index, url) -> {recognized: boolean, adapterId: string|null, identifier: string|null, memoIds: string[]}`. `background.js` (Task 11) and `sidepanel.js` (Task 13) both depend on this exact `matchTab` return shape.

- [ ] **Step 1: Write the failing tests**

Create `tests/matching.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, matchTab } from '../src/shared/matching.js';
import { createMemo } from '../src/shared/memo.js';

test('buildIndex groups memo ids by adapterId:identifier', () => {
  const link = { adapterId: 'github_pr', identifier: 'o/r#1', url: 'x' };
  const memoA = createMemo({ title: 'A', links: [link] });
  const memoB = createMemo({ title: 'B', links: [link] });
  const index = buildIndex([memoA, memoB]);
  assert.deepEqual([...index.get('github_pr:o/r#1')].sort(), [memoA.id, memoB.id].sort());
});

test('matchTab reports recognized:false for an unrelated url', () => {
  const index = buildIndex([]);
  const result = matchTab(index, 'https://example.com');
  assert.deepEqual(result, { recognized: false, adapterId: null, identifier: null, memoIds: [] });
});

test('matchTab reports recognized:true with empty memoIds when the page has no memo yet', () => {
  const index = buildIndex([]);
  const result = matchTab(index, 'https://github.com/owlting/repo/pull/9');
  assert.equal(result.recognized, true);
  assert.equal(result.adapterId, 'github_pr');
  assert.equal(result.identifier, 'owlting/repo#9');
  assert.deepEqual(result.memoIds, []);
});

test('matchTab finds the matching memo id', () => {
  const memo = createMemo({ title: 'A', links: [{ adapterId: 'omnibpm', identifier: 'OOO1', url: 'x' }] });
  const index = buildIndex([memo]);
  const result = matchTab(index, 'https://omnibpm.owlting.com/static/index.html#/todo?doc=OOO1');
  assert.deepEqual(result.memoIds, [memo.id]);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/matching.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/shared/matching.js`:

```js
import { matchUrl } from './adapters.js';

export function buildIndex(memos) {
  const index = new Map();
  for (const memo of memos) {
    for (const link of memo.links) {
      const key = `${link.adapterId}:${link.identifier}`;
      if (!index.has(key)) index.set(key, new Set());
      index.get(key).add(memo.id);
    }
  }
  return index;
}

export function matchTab(index, url) {
  const match = matchUrl(url ?? '');
  if (!match) {
    return { recognized: false, adapterId: null, identifier: null, memoIds: [] };
  }
  const key = `${match.adapterId}:${match.identifier}`;
  const memoIds = index.has(key) ? [...index.get(key)] : [];
  return { recognized: true, adapterId: match.adapterId, identifier: match.identifier, memoIds };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/matching.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/shared/matching.js tests/matching.test.js
git commit -m "feat: add in-memory matching index (buildIndex/matchTab)"
```

---

## Task 5: Storage wrapper

**Files:**
- Create: `src/shared/storage.js`
- Test: `tests/storage.test.js`

**Interfaces:**
- Consumes: `createMemo` from `src/shared/memo.js` (test-only).
- Produces: `createMemoStore(backend?) -> {getAll(), saveAll(memos), upsert(memo), remove(id)}`. `backend` defaults to `chrome.storage.local`; tests inject a fake backend with the same `{get(key), set(patch)}` promise-based shape. `background.js` and `sidepanel.js` both call `createMemoStore()` with no arguments in production.

- [ ] **Step 1: Write the failing tests**

Create `tests/storage.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoStore } from '../src/shared/storage.js';
import { createMemo } from '../src/shared/memo.js';

function fakeBackend() {
  let data = {};
  return {
    async get(key) {
      return { [key]: data[key] };
    },
    async set(patch) {
      data = { ...data, ...patch };
    },
  };
}

test('getAll returns an empty array when nothing is stored', async () => {
  const store = createMemoStore(fakeBackend());
  assert.deepEqual(await store.getAll(), []);
});

test('upsert inserts a new memo, getAll returns it', async () => {
  const store = createMemoStore(fakeBackend());
  const memo = createMemo({ title: 'A' });
  await store.upsert(memo);
  const all = await store.getAll();
  assert.equal(all.length, 1);
  assert.equal(all[0].title, 'A');
});

test('upsert replaces an existing memo with the same id', async () => {
  const store = createMemoStore(fakeBackend());
  const memo = createMemo({ title: 'A' });
  await store.upsert(memo);
  await store.upsert({ ...memo, title: 'B' });
  const all = await store.getAll();
  assert.equal(all.length, 1);
  assert.equal(all[0].title, 'B');
});

test('remove deletes a memo by id', async () => {
  const store = createMemoStore(fakeBackend());
  const memo = createMemo({ title: 'A' });
  await store.upsert(memo);
  await store.remove(memo.id);
  assert.deepEqual(await store.getAll(), []);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/storage.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/shared/storage.js`:

```js
const STORAGE_KEY = 'devanchor_memos';

function defaultBackend() {
  return globalThis.chrome?.storage?.local;
}

export function createMemoStore(backend = defaultBackend()) {
  async function getAll() {
    const result = await backend.get(STORAGE_KEY);
    return result[STORAGE_KEY] ?? [];
  }

  async function saveAll(memos) {
    await backend.set({ [STORAGE_KEY]: memos });
  }

  async function upsert(memo) {
    const memos = await getAll();
    const index = memos.findIndex((m) => m.id === memo.id);
    if (index === -1) memos.push(memo);
    else memos[index] = memo;
    await saveAll(memos);
    return memo;
  }

  async function remove(id) {
    const memos = await getAll();
    await saveAll(memos.filter((m) => m.id !== id));
  }

  return { getAll, saveAll, upsert, remove };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/storage.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/shared/storage.js tests/storage.test.js
git commit -m "feat: add chrome.storage.local-backed memo store"
```

---

## Task 6: Markdown export/import

**Files:**
- Create: `src/shared/markdown.js`
- Test: `tests/markdown.test.js`

**Interfaces:**
- Consumes: `matchUrl` from `src/shared/adapters.js` (Task 2), `createMemo` from `src/shared/memo.js` (test-only).
- Produces: `exportToMarkdown(memos, exportedAt?) -> string`, `parseMarkdown(text) -> Memo[]`. `sidepanel.js` (Task 15) calls both directly.

- [ ] **Step 1: Write the failing tests**

Create `tests/markdown.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportToMarkdown, parseMarkdown } from '../src/shared/markdown.js';
import { createMemo } from '../src/shared/memo.js';

test('exportToMarkdown then parseMarkdown round-trips a single memo', () => {
  const memo = createMemo({
    title: '修正付款結單金額顯示錯誤',
    content: '結算金額顯示有 rounding 問題,後端 PR 已修正。',
    status: 'in_progress',
    links: [{ adapterId: 'github_pr', identifier: 'owlting/repo#123', url: 'https://github.com/owlting/repo/pull/123' }],
  });

  const parsed = parseMarkdown(exportToMarkdown([memo]));

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, memo.id);
  assert.equal(parsed[0].title, memo.title);
  assert.equal(parsed[0].status, 'in_progress');
  assert.equal(parsed[0].content, memo.content);
  assert.deepEqual(parsed[0].links, memo.links);
  assert.equal(parsed[0].createdAt, memo.createdAt);
  assert.equal(parsed[0].updatedAt, memo.updatedAt);
});

test('parseMarkdown handles multiple memos in one file, in order', () => {
  const memoA = createMemo({ title: 'A', links: [] });
  const memoB = createMemo({
    title: 'B',
    links: [{ adapterId: 'omnibpm', identifier: 'OOO1', url: 'https://omnibpm.owlting.com/static/index.html#/todo?doc=OOO1' }],
  });
  const parsed = parseMarkdown(exportToMarkdown([memoA, memoB]));
  assert.deepEqual(parsed.map((m) => m.title), ['A', 'B']);
  assert.deepEqual(parsed[1].links, memoB.links);
});

test('exportToMarkdown produces a memo-free file that parses to an empty array', () => {
  assert.deepEqual(parseMarkdown(exportToMarkdown([])), []);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/markdown.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/shared/markdown.js`:

```js
import { matchUrl } from './adapters.js';

export function exportToMarkdown(memos, exportedAt = new Date().toISOString()) {
  const lines = ['# DevAnchor Export', `exported_at: ${exportedAt}`, `count: ${memos.length}`, '', '---', ''];
  for (const memo of memos) {
    lines.push(`## ${memo.title}`, '', '```meta', `id: ${memo.id}`, `status: ${memo.status}`, 'links:');
    for (const link of memo.links) {
      lines.push(`  - ${link.adapterId}: ${link.url}`);
    }
    lines.push(
      `created_at: ${new Date(memo.createdAt).toISOString()}`,
      `updated_at: ${new Date(memo.updatedAt).toISOString()}`,
      '```',
      '',
      memo.content,
      '',
      '---',
      ''
    );
  }
  return lines.join('\n');
}

export function parseMarkdown(text) {
  const memos = [];
  const sections = text
    .split(/\n---\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const section of sections) {
    if (!section.startsWith('##')) continue; // the file header block before the first "---"

    const titleMatch = section.match(/^##\s+(.+)/);
    const metaMatch = section.match(/```meta\n([\s\S]*?)\n```/);
    if (!titleMatch || !metaMatch) continue;

    const meta = parseMetaBlock(metaMatch[1]);
    const content = section.slice(metaMatch.index + metaMatch[0].length).trim();

    memos.push({
      id: meta.id,
      title: titleMatch[1].trim(),
      content,
      status: meta.status,
      links: meta.links,
      createdAt: Date.parse(meta.created_at),
      updatedAt: Date.parse(meta.updated_at),
    });
  }
  return memos;
}

function parseMetaBlock(block) {
  const meta = { links: [] };
  let inLinks = false;
  for (const rawLine of block.split('\n')) {
    const line = rawLine.trimEnd();
    if (line.startsWith('links:')) {
      inLinks = true;
      continue;
    }
    if (inLinks && /^\s+-\s+/.test(line)) {
      const m = line.match(/^\s+-\s+([a-zA-Z0-9_]+):\s*(.+)$/);
      if (m) {
        const url = m[2].trim();
        const detected = matchUrl(url);
        if (detected) meta.links.push({ adapterId: detected.adapterId, identifier: detected.identifier, url });
      }
      continue;
    }
    inLinks = false;
    const m = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  return meta;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/markdown.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/shared/markdown.js tests/markdown.test.js
git commit -m "feat: add markdown export/import with round-trip parsing"
```

---

## Task 7: Import merge logic

**Files:**
- Create: `src/shared/import-merge.js`
- Test: `tests/import-merge.test.js`

**Interfaces:**
- Consumes: `createMemo`, `updateMemo` from `src/shared/memo.js` (test-only).
- Produces: `diffImport(existingMemos, importedMemos) -> {toInsert: Memo[], toUpdate: Memo[], toSkip: Memo[]}`. `sidepanel.js` (Task 15) uses this to build the import-preview summary.

- [ ] **Step 1: Write the failing test**

Create `tests/import-merge.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffImport } from '../src/shared/import-merge.js';
import { createMemo, updateMemo } from '../src/shared/memo.js';

test('diffImport buckets memos into new, updated, and unchanged', async () => {
  const stale = createMemo({ title: 'Stale' });
  const upToDate = createMemo({ title: 'Current' });
  const existing = [stale, upToDate];

  const brandNew = createMemo({ title: 'Brand new' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const newerStale = updateMemo(stale, { title: 'Stale (fixed)' });

  const imported = [brandNew, newerStale, upToDate];
  const result = diffImport(existing, imported);

  assert.equal(result.toInsert.length, 1);
  assert.equal(result.toInsert[0].title, 'Brand new');
  assert.equal(result.toUpdate.length, 1);
  assert.equal(result.toUpdate[0].title, 'Stale (fixed)');
  assert.equal(result.toSkip.length, 1);
  assert.equal(result.toSkip[0].id, upToDate.id);
});

test('diffImport treats an import with an older updatedAt as a skip, not an update', () => {
  const current = createMemo({ title: 'Current, newly edited locally' });
  const olderImportedVersion = { ...current, title: 'Old title', updatedAt: current.updatedAt - 10_000 };
  const result = diffImport([current], [olderImportedVersion]);
  assert.equal(result.toUpdate.length, 0);
  assert.equal(result.toSkip.length, 1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/import-merge.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/shared/import-merge.js`:

```js
export function diffImport(existingMemos, importedMemos) {
  const existingById = new Map(existingMemos.map((m) => [m.id, m]));
  const toInsert = [];
  const toUpdate = [];
  const toSkip = [];

  for (const imported of importedMemos) {
    const existing = existingById.get(imported.id);
    if (!existing) {
      toInsert.push(imported);
    } else if (imported.updatedAt > existing.updatedAt) {
      toUpdate.push(imported);
    } else {
      toSkip.push(imported);
    }
  }

  return { toInsert, toUpdate, toSkip };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/import-merge.test.js`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/shared/import-merge.js tests/import-merge.test.js
git commit -m "feat: add import diff/merge logic (insert/update/skip by updatedAt)"
```

---

## Task 8: Icon sprite (with regression test for the `<g>` vs `<symbol>` bug)

**Files:**
- Create: `src/sidepanel/icons.js`
- Test: `tests/icons.test.js`

**Interfaces:**
- Produces: `ICON_IDS: string[]`, `ICON_SPRITE: string` (raw `<symbol>` markup to inject into an inline `<svg><defs>`). `sidepanel.html` (Task 10) embeds `ICON_SPRITE`; `sidepanel.js` and `content-badge.js` reference icons by id (`i-anchor`, `i-plus`, etc.).

This task exists specifically to prevent a real bug hit during design: icons were originally defined as `<g id="...">`, which — per the SVG spec — ignores `width`/`height` on the consuming `<use>`/`<svg>` (only `<symbol>`/`<svg>` sources honor `viewBox`-based scaling). At small sizes this showed a clipped, offset fragment instead of a scaled-down icon. The test below guards against that regression directly.

- [ ] **Step 1: Write the failing test**

Create `tests/icons.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICON_IDS, ICON_SPRITE } from '../src/sidepanel/icons.js';

test('no icon is ever defined as a bare <g> (use ignores width/height on <g> sources)', () => {
  assert.doesNotMatch(ICON_SPRITE, /<g\s+id=/);
});

test('every declared icon id is a <symbol> with viewBox="0 0 24 24"', () => {
  for (const id of ICON_IDS) {
    const re = new RegExp(`<symbol id="i-${id}" viewBox="0 0 24 24"`);
    assert.match(ICON_SPRITE, re, `icon "${id}" must be declared as <symbol id="i-${id}" viewBox="0 0 24 24">`);
  }
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/icons.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/sidepanel/icons.js`:

```js
export const ICON_IDS = [
  'anchor',
  'search',
  'plus',
  'zap',
  'pr',
  'link',
  'chevron-up',
  'chevron-down',
  'check-circle',
  'clock',
  'archive',
  'moon',
  'sun',
  'download',
  'upload',
  'dots',
  'refresh',
  'check',
  'file',
];

export const ICON_SPRITE = `
<symbol id="i-anchor" viewBox="0 0 24 24"><circle cx="12" cy="5" r="3"/><line x1="12" y1="22" x2="12" y2="8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></symbol>
<symbol id="i-zap" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></symbol>
<symbol id="i-pr" viewBox="0 0 24 24"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" y1="9" x2="6" y2="21"/></symbol>
<symbol id="i-link" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></symbol>
<symbol id="i-chevron-up" viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></symbol>
<symbol id="i-chevron-down" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></symbol>
<symbol id="i-check-circle" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></symbol>
<symbol id="i-archive" viewBox="0 0 24 24"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></symbol>
<symbol id="i-download" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></symbol>
<symbol id="i-upload" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></symbol>
<symbol id="i-dots" viewBox="0 0 24 24"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></symbol>
<symbol id="i-refresh" viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></symbol>
<symbol id="i-file" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></symbol>
`;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/icons.test.js`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/sidepanel/icons.js tests/icons.test.js
git commit -m "feat: add Lucide-style icon sprite with symbol/viewBox regression test"
```

---

## Task 9: List filtering/sorting logic

**Files:**
- Create: `src/sidepanel/list-logic.js`
- Test: `tests/list-logic.test.js`

**Interfaces:**
- Consumes: `createMemo` from `src/shared/memo.js` (test-only).
- Produces: `filterMemos(memos, {status, query}) -> Memo[]`, `sortMemos(memos) -> Memo[]`. `sidepanel.js` (Task 13) calls `sortMemos(filterMemos(allMemos, currentFilters))` to render the general list.

- [ ] **Step 1: Write the failing tests**

Create `tests/list-logic.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterMemos, sortMemos } from '../src/sidepanel/list-logic.js';
import { createMemo } from '../src/shared/memo.js';

test('filterMemos hides archived memos when status filter is "all"', () => {
  const active = createMemo({ title: 'Active' });
  const archived = createMemo({ title: 'Archived', status: 'archived' });
  const result = filterMemos([active, archived], { status: 'all' });
  assert.deepEqual(result.map((m) => m.title), ['Active']);
});

test('filterMemos shows archived memos when explicitly filtered to archived', () => {
  const archived = createMemo({ title: 'Archived', status: 'archived' });
  const result = filterMemos([archived], { status: 'archived' });
  assert.deepEqual(result.map((m) => m.title), ['Archived']);
});

test('filterMemos matches a query against title, content, and link identifiers', () => {
  const memo = createMemo({
    title: 'Fix bug',
    content: 'rounding issue',
    links: [{ adapterId: 'github_pr', identifier: 'o/r#123', url: 'x' }],
  });
  const other = createMemo({ title: 'Unrelated' });
  assert.deepEqual(filterMemos([memo, other], { query: '#123' }).map((m) => m.title), ['Fix bug']);
  assert.deepEqual(filterMemos([memo, other], { query: 'rounding' }).map((m) => m.title), ['Fix bug']);
});

test('filterMemos composes a status filter and a query together', () => {
  const matching = createMemo({ title: 'Fix rounding bug', status: 'pending' });
  const wrongStatus = createMemo({ title: 'Fix rounding bug', status: 'done' });
  const wrongQuery = createMemo({ title: 'Unrelated', status: 'pending' });
  const result = filterMemos([matching, wrongStatus, wrongQuery], { status: 'pending', query: 'rounding' });
  assert.deepEqual(result.map((m) => m.title), ['Fix rounding bug']);
});

test('sortMemos ranks active statuses before done before archived, newest first within a rank', () => {
  const done = createMemo({ title: 'Done', status: 'done' });
  const todoOld = createMemo({ title: 'Todo old', status: 'todo' });
  const todoNew = { ...createMemo({ title: 'Todo new', status: 'todo' }), updatedAt: todoOld.updatedAt + 1000 };
  const result = sortMemos([done, todoOld, todoNew]);
  assert.deepEqual(result.map((m) => m.title), ['Todo new', 'Todo old', 'Done']);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/list-logic.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/sidepanel/list-logic.js`:

```js
export function filterMemos(memos, { status = 'all', query = '' } = {}) {
  const q = query.trim().toLowerCase();
  return memos.filter((memo) => {
    if (status === 'all') {
      if (memo.status === 'archived') return false;
    } else if (memo.status !== status) {
      return false;
    }
    if (!q) return true;
    const haystack = [memo.title, memo.content, ...memo.links.map((l) => l.identifier)].join(' ').toLowerCase();
    return haystack.includes(q);
  });
}

const STATUS_RANK = { todo: 0, in_progress: 0, pending: 0, done: 1, archived: 2 };

export function sortMemos(memos) {
  return [...memos].sort((a, b) => {
    const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    return rank !== 0 ? rank : b.updatedAt - a.updatedAt;
  });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/list-logic.test.js`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/sidepanel/list-logic.js tests/list-logic.test.js
git commit -m "feat: add memo list filtering and status-based sorting"
```

---

## Task 10: Debounce utility

**Files:**
- Create: `src/sidepanel/debounce.js`
- Test: `tests/debounce.test.js`

**Interfaces:**
- Produces: `debounce(fn, waitMs) -> (...args) => void`. `sidepanel.js` (Task 14) wraps the autosave call in `debounce(saveMemo, 600)`.

- [ ] **Step 1: Write the failing test**

Create `tests/debounce.test.js`:

```js
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { debounce } from '../src/sidepanel/debounce.js';

test('debounce coalesces rapid calls into one, after the wait elapses', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let calls = 0;
    const debounced = debounce(() => {
      calls += 1;
    }, 500);

    debounced();
    debounced();
    debounced();
    assert.equal(calls, 0, 'must not fire before the wait elapses');

    mock.timers.tick(500);
    assert.equal(calls, 1, 'must fire exactly once after the wait');
  } finally {
    mock.timers.reset();
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/debounce.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/sidepanel/debounce.js`:

```js
export function debounce(fn, waitMs) {
  let timer = null;
  return function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), waitMs);
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/debounce.test.js`
Expected: PASS (1 test)

- [ ] **Step 5: Commit**

```bash
git add src/sidepanel/debounce.js tests/debounce.test.js
git commit -m "feat: add debounce utility for autosave"
```

---

## Task 11: Quick-add helper

**Files:**
- Create: `src/sidepanel/quick-add.js`
- Test: `tests/quick-add.test.js`

**Interfaces:**
- Consumes: `createMemo` from `src/shared/memo.js`.
- Produces: `buildQuickAddMemo(link) -> Memo`. Used by `sidepanel.js` (Task 14, toolbar quick-add button) and `content-badge.js` (Task 12, badge "建立備忘錄" state, indirectly via the side panel it opens).

- [ ] **Step 1: Write the failing test**

Create `tests/quick-add.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQuickAddMemo } from '../src/sidepanel/quick-add.js';

test('buildQuickAddMemo creates a blank, todo-status memo pre-attached to the given link', () => {
  const link = { adapterId: 'github_pr', identifier: 'o/r#1', url: 'https://github.com/o/r/pull/1' };
  const memo = buildQuickAddMemo(link);
  assert.equal(memo.title, '');
  assert.equal(memo.content, '');
  assert.equal(memo.status, 'todo');
  assert.deepEqual(memo.links, [link]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/quick-add.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/sidepanel/quick-add.js`:

```js
import { createMemo } from '../shared/memo.js';

export function buildQuickAddMemo(link) {
  return createMemo({ links: [link] });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/quick-add.test.js`
Expected: PASS (1 test)

- [ ] **Step 5: Commit**

```bash
git add src/sidepanel/quick-add.js tests/quick-add.test.js
git commit -m "feat: add quick-add helper to pre-attach a page link to a new memo"
```

---

## Task 12: Background service worker

**Files:**
- Create: `src/background/background.js`

**Interfaces:**
- Consumes: `createMemoStore` (Task 5), `buildIndex`/`matchTab` (Task 4).
- Produces: two runtime messages other surfaces depend on — `DEVANCHOR_GET_STATE` (request/response, sent by content scripts) and `DEVANCHOR_GET_STATE_FOR_ACTIVE_TAB` (request/response, sent by the side panel), both resolving to `{recognized, adapterId, identifier, memoIds, matchedMemos}`; a push message `DEVANCHOR_STATE` (`{type, state}`) sent to content scripts on navigation; and a fire-and-forget `DEVANCHOR_OPEN_PANEL` message that opens the side panel for the sender's tab.

This task has no automated test — it's pure Chrome-API glue with no way to unit test `chrome.webNavigation`/`chrome.tabs` without a full browser. Verification is manual (Step 3 below).

- [ ] **Step 1: Write the implementation**

Create `src/background/background.js`:

```js
import { createMemoStore } from '../shared/storage.js';
import { buildIndex, matchTab } from '../shared/matching.js';

const store = createMemoStore();
let index = new Map();

async function rebuildIndex() {
  const memos = await store.getAll();
  index = buildIndex(memos);
}

async function computeStateForUrl(url) {
  const memos = await store.getAll();
  const { recognized, adapterId, identifier, memoIds } = matchTab(index, url ?? '');
  const matchedMemos = memos.filter((m) => memoIds.includes(m.id));
  return { recognized, adapterId, identifier, memoIds, matchedMemos };
}

async function notifyTab(tabId, url) {
  const state = await computeStateForUrl(url);
  chrome.tabs.sendMessage(tabId, { type: 'DEVANCHOR_STATE', state }).catch(() => {
    // no content script listening on this tab (e.g. it navigated away) — ignore
  });
}

chrome.runtime.onInstalled.addListener(rebuildIndex);
chrome.runtime.onStartup.addListener(rebuildIndex);
chrome.storage.onChanged.addListener(rebuildIndex);

const NAV_FILTER = {
  url: [{ hostEquals: 'github.com', pathContains: '/pull/' }, { hostEquals: 'omnibpm.owlting.com' }],
};

chrome.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId === 0) notifyTab(details.tabId, details.url);
}, NAV_FILTER);

chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId === 0) notifyTab(details.tabId, details.url);
}, NAV_FILTER);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'DEVANCHOR_GET_STATE') {
    computeStateForUrl(sender.tab?.url).then(sendResponse);
    return true; // keep the message channel open for the async response
  }
  if (message.type === 'DEVANCHOR_GET_STATE_FOR_ACTIVE_TAB') {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([tab]) => {
      computeStateForUrl(tab?.url).then(sendResponse);
    });
    return true;
  }
  if (message.type === 'DEVANCHOR_OPEN_PANEL') {
    chrome.sidePanel.open({ tabId: sender.tab.id });
  }
  return false;
});
```

- [ ] **Step 2: Reload the extension and check for service worker errors**

Manual test:
1. In `chrome://extensions`, click the reload icon on DevAnchor.
2. Click "service worker" (or "Inspect views: service worker") to open its console.
3. Expected: no errors logged on load.

- [ ] **Step 3: Manually verify state computation**

1. In the service worker console, run: `await (async () => { const { createMemoStore } = await import('./src/shared/storage.js'); const store = createMemoStore(); await store.upsert({ id: 'test-1', title: 'Test', content: '', status: 'todo', links: [{ adapterId: 'github_pr', identifier: 'owlting/repo#1', url: 'https://github.com/owlting/repo/pull/1' }], createdAt: Date.now(), updatedAt: Date.now() }); })()`
2. Navigate a tab to `https://github.com/owlting/repo/pull/1` (a 404 page is fine — DevAnchor only reads the URL, not the page content).
3. In the service worker console, check that a `chrome.tabs.sendMessage` call fired (no error means the content script — once Task 13 lands — will receive it).

Expected: no thrown errors; the state computed for that URL includes `memoIds: ['test-1']`.

- [ ] **Step 4: Commit**

```bash
git add src/background/background.js
git commit -m "feat: add background service worker (index lifecycle, navigation matching, messaging)"
```

---

## Task 13: Content script badge

**Files:**
- Create: `src/content/content-badge.js`
- Create: `src/content/content-badge.css`

**Interfaces:**
- Consumes: `DEVANCHOR_STATE` (push) and responds to its own `DEVANCHOR_GET_STATE` request, both from `background.js` (Task 12). Sends `DEVANCHOR_OPEN_PANEL` on click.
- Produces: nothing consumed by later tasks — this is a leaf UI surface.

Deliberately dependency-free (no ES module imports) since MV3 content scripts are simplest as classic scripts; the two icons it needs are inlined directly rather than importing `icons.js`.

- [ ] **Step 1: Write the implementation**

Create `src/content/content-badge.js`:

```js
(function () {
  const ICON_ANCHOR =
    '<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="3"/><line x1="12" y1="22" x2="12" y2="8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/></svg>';
  const ICON_PLUS =
    '<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';

  let badgeEl = null;

  function ensureBadge() {
    if (badgeEl) return badgeEl;
    badgeEl = document.createElement('div');
    badgeEl.id = 'devanchor-badge';
    badgeEl.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'DEVANCHOR_OPEN_PANEL' });
    });
    document.body.appendChild(badgeEl);
    return badgeEl;
  }

  function render(state) {
    const el = ensureBadge();
    if (!state || !state.recognized) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'flex';
    if (state.memoIds.length > 0) {
      el.className = 'devanchor-badge devanchor-badge-match';
      el.innerHTML = `${ICON_ANCHOR}<span>${state.memoIds.length} 筆備忘錄</span>`;
    } else {
      el.className = 'devanchor-badge devanchor-badge-create';
      el.innerHTML = `${ICON_PLUS}<span>建立備忘錄</span>`;
    }
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'DEVANCHOR_STATE') render(message.state);
  });

  chrome.runtime.sendMessage({ type: 'DEVANCHOR_GET_STATE' }).then(render);
})();
```

Create `src/content/content-badge.css`:

```css
#devanchor-badge {
  position: fixed;
  bottom: 14px;
  right: 14px;
  z-index: 2147483647;
  display: none;
  align-items: center;
  gap: 6px;
  padding: 7px 13px;
  border-radius: 999px;
  font: 600 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  transition: transform 0.18s cubic-bezier(0.22, 0.9, 0.32, 1);
}
#devanchor-badge:hover {
  transform: translateY(-2px);
}
.devanchor-badge-match {
  background: linear-gradient(135deg, #f4c565, #e8a83c);
  color: #241a05;
}
.devanchor-badge-create {
  background: rgba(232, 168, 60, 0.1);
  border: 1.5px dashed #e8a83c;
  color: #e8a83c;
}
#devanchor-badge svg {
  display: block;
  flex-shrink: 0;
}
```

- [ ] **Step 2: Manually verify both badge states and the no-match case**

1. Reload the extension in `chrome://extensions`.
2. Using the test memo created in Task 12 Step 3, navigate to `https://github.com/owlting/repo/pull/1`.
   Expected: solid amber badge, bottom-right, reading "1 筆備忘錄".
3. Navigate to a different PR the test memo isn't bound to, e.g. `https://github.com/owlting/repo/pull/999`.
   Expected: dashed-outline badge reading "建立備忘錄".
4. Navigate to `https://github.com/owlting/repo/issues/1` (not a PR page).
   Expected: no badge at all.
5. Click the badge in state 2 or 3.
   Expected: the side panel opens for that tab (it will be blank/unstyled until Task 14 lands — confirm only that it opens without a console error).

- [ ] **Step 3: Commit**

```bash
git add src/content/content-badge.js src/content/content-badge.css
git commit -m "feat: add on-page badge (match / quick-create / hidden states)"
```

---

## Task 14: Side panel skeleton, design tokens, and read-only list rendering

**Files:**
- Create: `src/sidepanel/sidepanel.html`
- Create: `src/sidepanel/tokens.css`
- Create: `src/sidepanel/sidepanel.css`
- Create: `src/sidepanel/sidepanel.js` (initial version: renders the list read-only; editing/add/export land in Tasks 15–16)

**Interfaces:**
- Consumes: `createMemoStore` (Task 5), `filterMemos`/`sortMemos` (Task 9), `ICON_SPRITE` (Task 8).
- Produces: the `#memo-list` and `#pinned-section` DOM containers that Tasks 15–16 append controls to.

- [ ] **Step 1: Write the implementation**

Create `src/sidepanel/tokens.css`:

```css
:root {
  --font: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --r-sm: 8px;
  --r-md: 12px;
  --r-lg: 18px;
  --r-pill: 999px;
  --i-2xs: 10px;
  --i-xs: 12px;
  --i-sm: 14px;
  --i-md: 16px;
}

:root[data-theme='dark'] {
  --bg-canvas: #05070a;
  --bg-panel-grad: radial-gradient(120% 140% at 100% 0%, #1a212c 0%, #10151c 60%);
  --bg-elevated: #161c25;
  --bg-elevated-2: #1c232e;
  --border-subtle: #2a3340;
  --border-strong: #3d4856;
  --text-strong: #eef1f4;
  --text-muted: #b7c1cc;
  --text-faint: #6b7887;
  --accent: #e8a83c;
  --accent-2: #f4c565;
  --accent-glow: rgba(232, 168, 60, 0.28);
  --accent-tint: rgba(232, 168, 60, 0.08);
  --status-progress: #e8a83c;
  --status-progress-tint: rgba(232, 168, 60, 0.14);
  --status-progress-text: #f4c565;
  --status-pending: #5b9df0;
  --status-pending-tint: rgba(91, 157, 240, 0.14);
  --status-pending-text: #8bb9f5;
  --status-todo: #7a8794;
  --status-todo-tint: rgba(122, 135, 148, 0.14);
  --status-todo-text: #c7cfd7;
  --status-done: #3ecf8e;
  --status-done-tint: rgba(62, 207, 142, 0.14);
  --status-done-text: #7de3b5;
  --shadow-1: 0 1px 2px rgba(0, 0, 0, 0.35);
  --shadow-2: 0 12px 32px -8px rgba(0, 0, 0, 0.55);
}

:root[data-theme='light'] {
  --bg-canvas: #eef1f0;
  --bg-panel-grad: radial-gradient(120% 140% at 100% 0%, #fff 0%, #fdfaf4 60%);
  --bg-elevated: #ffffff;
  --bg-elevated-2: #f7f3ec;
  --border-subtle: #e7e0d2;
  --border-strong: #d8cfba;
  --text-strong: #221c12;
  --text-muted: #5c5548;
  --text-faint: #948c7a;
  --accent: #b5790f;
  --accent-2: #d99a1f;
  --accent-glow: rgba(181, 121, 15, 0.22);
  --accent-tint: rgba(181, 121, 15, 0.08);
  --status-progress: #b5790f;
  --status-progress-tint: rgba(181, 121, 15, 0.12);
  --status-progress-text: #8a5c0b;
  --status-pending: #2f6fd6;
  --status-pending-tint: rgba(47, 111, 214, 0.1);
  --status-pending-text: #2a5cad;
  --status-todo: #7a8794;
  --status-todo-tint: rgba(122, 135, 148, 0.12);
  --status-todo-text: #5c6773;
  --status-done: #17945f;
  --status-done-tint: rgba(23, 148, 95, 0.1);
  --status-done-text: #137a4e;
  --shadow-1: 0 1px 2px rgba(30, 25, 10, 0.08);
  --shadow-2: 0 16px 32px -12px rgba(60, 45, 10, 0.18);
}
```

Create `src/sidepanel/sidepanel.css`:

```css
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: var(--font);
  background: var(--bg-canvas);
  color: var(--text-strong);
}
.icon { stroke: currentColor; stroke-width: 2; fill: none; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }
.icon-2xs { width: var(--i-2xs); height: var(--i-2xs); }
.icon-xs { width: var(--i-xs); height: var(--i-xs); }
.icon-sm { width: var(--i-sm); height: var(--i-sm); }
.icon-md { width: var(--i-md); height: var(--i-md); }

#panel { background: var(--bg-panel-grad); min-height: 100vh; }

.toolbar { position: sticky; top: 0; padding: 14px 16px 10px; background: var(--bg-elevated); border-bottom: 1px solid var(--border-subtle); z-index: 1; }
.brand { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.brand .mark { width: 24px; height: 24px; border-radius: 6px; background: linear-gradient(135deg, var(--accent-2), var(--accent)); display: flex; align-items: center; justify-content: center; }
.brand .mark .icon { stroke: #241a05; }
.brand .name { font-size: 13px; font-weight: 650; }

.search { display: flex; align-items: center; gap: 8px; background: var(--bg-elevated-2); border: 1px solid var(--border-subtle); border-radius: var(--r-md); padding: 8px 12px; color: var(--text-faint); }
.search input { background: none; border: none; outline: none; color: var(--text-strong); font-size: 12.5px; flex: 1; font-family: var(--font); }

.segment { display: flex; gap: 4px; margin-top: 10px; background: var(--bg-elevated-2); padding: 3px; border-radius: var(--r-pill); border: 1px solid var(--border-subtle); overflow-x: auto; }
.segment .seg { flex: 1; text-align: center; font-size: 10.5px; padding: 5px 8px; border-radius: var(--r-pill); color: var(--text-faint); cursor: pointer; white-space: nowrap; }
.segment .seg.active { background: var(--bg-elevated); color: var(--text-strong); box-shadow: var(--shadow-1); }

.actions { display: flex; gap: 8px; padding: 10px 16px 4px; }
.btn { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 12px; font-weight: 600; padding: 8px 10px; border-radius: var(--r-md); border: 1px solid var(--border-subtle); background: var(--bg-elevated); color: var(--text-strong); cursor: pointer; }
.btn.primary { background: linear-gradient(135deg, var(--accent-2), var(--accent)); color: #241a05; border-color: transparent; }

.section-label { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: var(--accent); padding: 14px 16px 8px; display: flex; align-items: center; gap: 5px; }

.card { margin: 0 16px 12px; background: var(--bg-elevated); border: 1px solid var(--border-subtle); border-radius: var(--r-md); padding: 12px 14px; }
.card.pinned { border-color: var(--accent); background: linear-gradient(180deg, var(--accent-tint), var(--bg-elevated) 60%); }
.card-top { display: flex; justify-content: space-between; gap: 8px; }
.card .title { font-size: 13.5px; font-weight: 640; outline: none; }
.card .toggle { display: flex; align-items: center; gap: 3px; font-size: 10px; color: var(--text-faint); cursor: pointer; white-space: nowrap; }
.card .meta { display: flex; align-items: center; gap: 8px; margin: 6px 0; }
.status-pill { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; padding: 3px 9px 3px 8px; border-radius: var(--r-pill); font-weight: 600; border: none; }
.status-pill.todo { background: var(--status-todo-tint); color: var(--status-todo-text); }
.status-pill.in_progress { background: var(--status-progress-tint); color: var(--status-progress-text); }
.status-pill.pending { background: var(--status-pending-tint); color: var(--status-pending-text); }
.status-pill.done { background: var(--status-done-tint); color: var(--status-done-text); }
.status-pill.archived { background: var(--bg-elevated-2); color: var(--text-faint); }
.card .content { font-size: 12px; line-height: 1.6; color: var(--text-muted); outline: none; }
.card .content.collapsed { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
.card .links { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
.chip { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; padding: 4px 10px; border-radius: var(--r-pill); background: var(--bg-elevated-2); border: 1px solid var(--border-subtle); color: var(--text-muted); text-decoration: none; cursor: pointer; }
.chip.add { border-style: dashed; color: var(--text-faint); background: none; }

#empty-state { padding: 24px 16px; color: var(--text-faint); font-size: 12px; text-align: center; }
```

Create `src/sidepanel/sidepanel.html`:

```html
<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>DevAnchor</title>
  <link rel="stylesheet" href="tokens.css" />
  <link rel="stylesheet" href="sidepanel.css" />
</head>
<body data-theme="dark">
  <svg width="0" height="0" style="position:absolute"><defs id="icon-defs"></defs></svg>

  <div id="panel">
    <div class="toolbar">
      <div class="brand">
        <div class="mark"><svg class="icon icon-md"><use href="#i-anchor"/></svg></div>
        <div class="name">DevAnchor</div>
      </div>
      <div class="search">
        <svg class="icon icon-sm"><use href="#i-search"/></svg>
        <input id="search-input" placeholder="搜尋標題、內容、PR、單號…" />
      </div>
      <div class="segment" id="status-filter">
        <div class="seg active" data-status="all">全部</div>
        <div class="seg" data-status="todo">todo</div>
        <div class="seg" data-status="in_progress">進行中</div>
        <div class="seg" data-status="pending">待處理</div>
        <div class="seg" data-status="done">已完成</div>
        <div class="seg" data-status="archived">已封存</div>
      </div>
    </div>

    <div class="actions">
      <div class="btn" id="add-btn"><svg class="icon icon-sm"><use href="#i-plus"/></svg>新增</div>
      <div class="btn primary" id="quick-add-btn"><svg class="icon icon-sm"><use href="#i-zap"/></svg>從目前頁面建立</div>
    </div>

    <div id="pinned-section"></div>

    <div class="section-label"><svg class="icon icon-2xs"><use href="#i-anchor"/></svg>全部備忘錄</div>
    <div id="memo-list"></div>
    <div id="empty-state" style="display:none">還沒有任何備忘錄</div>
  </div>

  <script type="module" src="sidepanel.js"></script>
</body>
</html>
```

Create `src/sidepanel/sidepanel.js` (read-only rendering; editing/add/export land in Tasks 15–16):

```js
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
```

- [ ] **Step 2: Manually verify the panel renders**

1. Reload the extension.
2. Click the DevAnchor toolbar icon to open the side panel (or set `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` — for now, open it via the extension's puzzle-piece menu → DevAnchor → "Open side panel").
3. Expected: toolbar, search box, action buttons render; the test memo from Task 12 (if still in storage) appears in the general list with correct title/status/link chip.
4. Navigate the active tab to `https://github.com/owlting/repo/pull/1`. Expected: the memo also appears in a "此頁面相關" pinned section above the general list.
5. Type into the search box. Expected: list filters live.
6. Click the "已封存" segment in the status filter. Expected: any archived memo appears (it's hidden under "全部" by default); switching back to "全部" hides it again.

- [ ] **Step 3: Commit**

```bash
git add src/sidepanel/sidepanel.html src/sidepanel/tokens.css src/sidepanel/sidepanel.css src/sidepanel/sidepanel.js
git commit -m "feat: add side panel skeleton, design tokens, and read-only list rendering"
```

---

## Task 15: Inline editing, add, and quick-add

**Files:**
- Modify: `src/sidepanel/sidepanel.js`
- Modify: `src/sidepanel/sidepanel.css` (minor additions for the "已自動儲存" indicator and status select)

**Interfaces:**
- Consumes: `debounce` (Task 10), `buildQuickAddMemo` (Task 11), `createMemo`/`updateMemo`/`STATUSES` (Task 3).
- Produces: nothing new consumed by later tasks — Task 16 (export/import) only adds toolbar-menu behavior alongside this.

- [ ] **Step 1: Add the autosave/expand affordances to `renderCard` and wire edit handlers**

Modify `src/sidepanel/sidepanel.js` — replace the `renderCard` function and the section below `escapeHtml` with:

```js
import { createMemoStore } from '../shared/storage.js';
import { filterMemos, sortMemos } from './list-logic.js';
import { ICON_SPRITE } from './icons.js';
import { debounce } from './debounce.js';
import { buildQuickAddMemo } from './quick-add.js';
import { createMemo, updateMemo, STATUSES } from '../shared/memo.js';
import { matchUrl } from '../shared/adapters.js';

document.getElementById('icon-defs').innerHTML = ICON_SPRITE;

const store = createMemoStore();
const listEl = document.getElementById('memo-list');
const pinnedEl = document.getElementById('pinned-section');
const emptyEl = document.getElementById('empty-state');
const searchInput = document.getElementById('search-input');
const statusFilterEl = document.getElementById('status-filter');
const addBtn = document.getElementById('add-btn');
const quickAddBtn = document.getElementById('quick-add-btn');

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

const saveMemoDebounced = debounce(async (memo) => {
  await store.upsert(memo);
  const card = document.querySelector(`.card[data-id="${memo.id}"] .saved-indicator`);
  if (card) {
    card.style.opacity = '1';
    setTimeout(() => (card.style.opacity = '0'), 1200);
  }
}, 600);

function statusOptionsHtml(current) {
  return STATUSES.map((s) => `<option value="${s}" ${s === current ? 'selected' : ''}>${s}</option>`).join('');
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
      <div class="toggle" data-action="toggle"><svg class="icon icon-2xs"><use href="#i-chevron-down"/></svg>展開</div>
    </div>
    <div class="meta">
      <select class="status-select">${statusOptionsHtml(memo.status)}</select>
      <span class="saved-indicator" style="opacity:0;font-size:10px;color:var(--status-done-text);">已自動儲存</span>
    </div>
    <div class="content collapsed" contenteditable="true">${escapeHtml(memo.content)}</div>
    <div class="links">${linksHtml}<span class="chip add" data-action="add-link"><svg class="icon icon-2xs"><use href="#i-plus"/></svg>加連結</span></div>
  `;

  const titleEl = card.querySelector('.title');
  const contentEl = card.querySelector('.content');
  const statusEl = card.querySelector('.status-select');
  const toggleEl = card.querySelector('.toggle');

  function currentMemo() {
    return allMemos.find((m) => m.id === memo.id);
  }

  titleEl.addEventListener('input', () => {
    const updated = updateMemo(currentMemo(), { title: titleEl.textContent });
    allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
    saveMemoDebounced(updated);
  });

  contentEl.addEventListener('input', () => {
    const updated = updateMemo(currentMemo(), { content: contentEl.textContent });
    allMemos = allMemos.map((m) => (m.id === updated.id ? updated : m));
    saveMemoDebounced(updated);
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
      ? '<svg class="icon icon-2xs"><use href="#i-chevron-down"/></svg>展開'
      : '<svg class="icon icon-2xs"><use href="#i-chevron-up"/></svg>收合';
  });

  card.querySelector('[data-action="add-link"]').addEventListener('click', async () => {
    const url = window.prompt('貼上 PR 或 OmniBPM 連結：');
    if (!url) return;
    const detected = matchUrl(url);
    if (!detected) {
      window.alert('無法辨識這個網址對應的類型。');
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
  return state;
}

addBtn.addEventListener('click', async () => {
  const memo = createMemo();
  allMemos = [memo, ...allMemos];
  await store.upsert(memo);
  render();
});

quickAddBtn.addEventListener('click', async () => {
  const state = await refreshPinnedForActiveTab();
  let memo;
  if (state?.recognized && state.adapterId) {
    memo = buildQuickAddMemo({ adapterId: state.adapterId, identifier: state.identifier, url: (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.url });
  } else {
    memo = createMemo();
  }
  allMemos = [memo, ...allMemos];
  await store.upsert(memo);
  render();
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

await refresh();
await refreshPinnedForActiveTab();
render();
```

- [ ] **Step 2: Manually verify inline editing, add, and quick-add**

1. Reload the extension, open the side panel.
2. Click "＋ 新增". Expected: a blank card appears at the top of the list.
3. Click into its title, type a title, click elsewhere. Wait ~1s. Expected: no save button existed, and reopening the panel (close/reopen) shows the typed title persisted.
4. Click into content, type multiple lines, confirm the "已自動儲存" text briefly appears and fades.
5. Change the status dropdown. Expected: the card immediately re-sorts per §3's status ranking.
6. Navigate a tab to a GitHub PR page not yet bound to any memo, click "從目前頁面建立" in the side panel. Expected: a new blank memo appears with that PR already listed as a link chip.
7. Click a link chip. Expected: opens in a new browser tab (not same-tab navigation).
8. Click "展開"/"收合" on a card with long content. Expected: toggles between clamped single-line preview and full text, without altering the underlying text.

- [ ] **Step 3: Commit**

```bash
git add src/sidepanel/sidepanel.js src/sidepanel/sidepanel.css
git commit -m "feat: add inline contenteditable editing, autosave, add, and quick-add"
```

---

## Task 16: Export / Import UI

**Files:**
- Modify: `src/sidepanel/sidepanel.html` (add the overflow menu button + hidden file input + import-summary dialog markup)
- Modify: `src/sidepanel/sidepanel.js` (wire export/import handlers)
- Modify: `src/sidepanel/sidepanel.css` (dropdown menu + summary sheet styles)

**Interfaces:**
- Consumes: `exportToMarkdown`/`parseMarkdown` (Task 6), `diffImport` (Task 7).
- Produces: nothing consumed by later tasks (leaf feature).

- [ ] **Step 1: Add markup**

In `src/sidepanel/sidepanel.html`, add inside `.toolbar .brand` (as a sibling after the closing `</div>` of `.name`, still inside `.brand`'s parent `.toolbar`) a menu button, and before `</body>` a hidden file input and dialog:

```html
<!-- inside .toolbar, as a new element after the .brand div -->
<div class="menu-wrap">
  <div class="menu-btn" id="menu-btn"><svg class="icon icon-sm"><use href="#i-dots"/></svg></div>
  <div class="dropdown" id="dropdown" style="display:none">
    <div class="item" id="export-item"><svg class="icon icon-xs"><use href="#i-download"/></svg>匯出成 Markdown</div>
    <div class="item" id="import-item"><svg class="icon icon-xs"><use href="#i-upload"/></svg>從檔案匯入</div>
  </div>
</div>

<!-- before </body>, alongside the existing <script> tag -->
<input type="file" id="import-file-input" accept=".md" style="display:none" />
<div id="import-dialog" class="dialog" style="display:none">
  <div class="dialog-inner">
    <h3>匯入預覽</h3>
    <p class="dialog-desc" id="import-desc"></p>
    <div class="summary">
      <div class="row"><span>新增</span><span id="count-insert" class="v new"></span></div>
      <div class="row"><span>更新(較新版本覆蓋)</span><span id="count-update" class="v updated"></span></div>
      <div class="row"><span>相同,略過</span><span id="count-skip" class="v"></span></div>
    </div>
    <div class="btnrow">
      <div class="btn" id="import-cancel">取消</div>
      <div class="btn primary" id="import-confirm">確認匯入</div>
    </div>
  </div>
</div>
```

Add to `src/sidepanel/sidepanel.css`:

```css
.toolbar .brand { display: inline-flex; }
.menu-wrap { position: absolute; top: 14px; right: 16px; }
.menu-btn { width: 26px; height: 26px; border-radius: var(--r-sm); display: flex; align-items: center; justify-content: center; color: var(--text-muted); border: 1px solid var(--border-subtle); background: var(--bg-elevated); cursor: pointer; }
.dropdown { position: absolute; top: 32px; right: 0; width: 180px; background: var(--bg-elevated); border: 1px solid var(--border-subtle); border-radius: var(--r-md); box-shadow: var(--shadow-2); overflow: hidden; z-index: 5; }
.dropdown .item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; font-size: 12px; cursor: pointer; }
.dropdown .item:hover { background: var(--bg-elevated-2); }

.dialog { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5); display: flex; align-items: center; justify-content: center; z-index: 10; }
.dialog-inner { width: 300px; background: var(--bg-elevated); border: 1px solid var(--border-subtle); border-radius: var(--r-md); padding: 16px; }
.dialog-inner h3 { margin: 0 0 4px; font-size: 14px; }
.dialog-desc { font-size: 11.5px; color: var(--text-faint); margin: 0 0 14px; }
.summary { background: var(--bg-elevated-2); border: 1px solid var(--border-subtle); border-radius: var(--r-md); padding: 12px 14px; margin-bottom: 14px; }
.summary .row { display: flex; justify-content: space-between; font-size: 12px; padding: 4px 0; }
.summary .v.new { color: var(--status-done-text); font-weight: 700; }
.summary .v.updated { color: var(--status-pending-text); font-weight: 700; }
.btnrow { display: flex; gap: 8px; }
```

- [ ] **Step 2: Wire the handlers**

Append to the end of `src/sidepanel/sidepanel.js` (before the final `await refresh(); ...` calls, or after — order doesn't matter since these are just event listener registrations):

```js
import { exportToMarkdown, parseMarkdown } from '../shared/markdown.js';
import { diffImport } from '../shared/import-merge.js';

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
  importDesc.textContent = `${file.name} · 讀取到 ${imported.length} 筆記錄`;
  countInsert.textContent = `${pendingImportDiff.toInsert.length} 筆`;
  countUpdate.textContent = `${pendingImportDiff.toUpdate.length} 筆`;
  countSkip.textContent = `${pendingImportDiff.toSkip.length} 筆`;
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
```

- [ ] **Step 3: Manually verify export then import round-trips correctly**

1. Reload the extension, open the side panel with at least 2 memos present (from earlier tasks).
2. Click the "⋮" menu button → "匯出成 Markdown". Expected: a `.md` file downloads.
3. Open the downloaded file in a text editor — confirm it matches the format in spec §7 (heading + ` ```meta ` block + content per memo).
4. Edit one memo's title in the side panel (to create a newer local version), then click "⋮" → "從檔案匯入" and select the file just downloaded (which has the pre-edit title).
5. Expected: the import-preview dialog shows 0 new, 0 updated, and N skipped (since the local copy is now newer than the file) — confirming the "newer `updatedAt` wins" rule from spec §7.
6. Click "確認匯入". Expected: dialog closes, the locally-edited title is unchanged (not overwritten by the older import).

- [ ] **Step 4: Commit**

```bash
git add src/sidepanel/sidepanel.html src/sidepanel/sidepanel.js src/sidepanel/sidepanel.css
git commit -m "feat: add export/import UI with pre-apply diff summary"
```

---

## Task 17: End-to-end manual QA pass

**Files:** none (verification only).

- [ ] **Step 1: Run the full automated suite**

Run: `npm test`
Expected: all unit tests pass (adapters, memo, matching, storage, markdown, import-merge, icons, list-logic, debounce, quick-add).

- [ ] **Step 2: Fresh-profile smoke test**

1. Load the unpacked extension in a clean Chrome profile (or clear `chrome.storage.local` for it via the service worker console: `chrome.storage.local.clear()`).
2. Create a memo bound to a real GitHub PR you have access to, and a real OmniBPM ticket URL.
3. Navigate to that PR — confirm the on-page badge shows "1 筆備忘錄" and the side panel's pinned section highlights it.
4. Navigate to the OmniBPM ticket — confirm the same for that adapter.
5. Navigate to an unrelated GitHub page (e.g. the repo's Issues tab) — confirm no badge appears.
6. Toggle `document.body.dataset.theme` between `'dark'` and `'light'` in the side panel's dev tools console — confirm both themes render legibly (this plan does not add a theme-toggle button to the UI; wiring one up, if wanted, is a small follow-up task using the same `data-theme` mechanism already built into `tokens.css`).
7. Export, then import into a second (or cleared) profile — confirm all memos reappear with correct status, content, and links.

- [ ] **Step 2: Commit the plan's completion**

```bash
git add -A
git commit -m "chore: complete DevAnchor MVP implementation" --allow-empty
```

---

## Notes on deliberately deferred work

Per spec §10, custom user-defined adapters (Jira/GitLab/etc.) and the corresponding `optional_host_permissions` / `chrome.scripting.registerContentScripts()` migration are explicitly out of scope for this plan — the adapter/`links` abstraction here is built so that work is additive later, not a rewrite. A manual theme-toggle button in the toolbar (the tokens already support dark/light via `data-theme`) was likewise not requested in the spec and is left as a trivial future addition.
