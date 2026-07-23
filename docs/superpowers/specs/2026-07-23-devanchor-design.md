# DevAnchor — Design Spec

Date: 2026-07-23
Status: Approved (brainstorming phase complete, ready for implementation planning)

## 1. Overview

DevAnchor is a Chrome extension (Manifest V3) that acts as a developer's memo/notepad, focused on OwlTing's two-tool workflow: **GitHub** (code/PRs) and **OmniBPM** (`https://omnibpm.owlting.com/static/index.html`, the internal ticket tracker). Each memo entry can be bound to one or more GitHub PRs and/or OmniBPM ticket numbers. When the user's active browser tab matches a memo's bound links, that memo automatically surfaces — highlighted in the side panel and flagged with a small on-page badge — so the developer never has to manually search "what was this PR about again?"

**Goals:**
- Zero-friction capture: jot a memo down like a sticky note, no forms, no save button.
- Automatic recall: land on a relevant GitHub PR or OmniBPM ticket page, immediately see the related memo.
- Personal tool: no backend, no team sync — pure local storage, with file-based export/import for moving between machines.
- Built for extension: today's matching only covers GitHub PRs and OmniBPM, but the architecture must not need a rewrite when custom site rules (Jira, GitLab, etc.) are added later.

**Non-goals (for this version):**
- Team/shared storage or real-time collaboration.
- User-defined custom site adapters (planned, not built now — see §10).
- Rich text / markdown rendering in memo content (plain text only).

## 2. Architecture

Three extension surfaces, one source of truth for matching:

- **Side Panel** (`chrome.sidePanel`) — the main UI: list of memos, inline editing, search/filter, export/import.
- **Background Service Worker** — the only place that decides "which memo(s) match the current tab." Listens to `chrome.webNavigation.onCommitted` / `onHistoryStateUpdated` (filtered to the two known domains), maintains an in-memory lookup index, and pushes match results to both the side panel and content scripts via messaging.
- **Content Script** (injected only on `https://github.com/*/*/pull/*` and `https://omnibpm.owlting.com/static/index.html*`) — purely passive: renders the on-page badge based on messages from the background; contains no matching logic of its own.

This centralization was a deliberate choice over letting the side panel and content script each parse URLs independently — one rule set, computed once per navigation, no risk of the two surfaces disagreeing after a future change to the matching rules.

**Performance considerations:**
- `chrome.webNavigation` listeners are registered with URL filters restricted to the two domains, so navigation in unrelated tabs never triggers computation.
- The background maintains an in-memory `Map` index keyed by `${adapterId}:${identifier}` → `memoId[]`, rebuilt from `chrome.storage.local` on service-worker startup and patched on any memo create/update/delete (via `chrome.storage.onChanged`). Matching a tab is an O(1) lookup, not a scan.
- Content scripts are only injected on the two specific path patterns (not all of `github.com`), via manifest `matches` globs.
- Fully event-driven — no polling, no `setInterval`. The service worker is allowed to unload when idle; it rebuilds its index cheaply on wake.

## 3. Data Model

```
Memo {
  id: string                // uuid
  title: string
  content: string           // plain text
  status: 'todo' | 'in_progress' | 'pending' | 'done' | 'archived'
  links: [{ adapterId: string, identifier: string, url: string }]
  createdAt: number         // epoch ms
  updatedAt: number         // epoch ms
}
```

Stored as a single array in `chrome.storage.local`. At personal-memo scale (low hundreds of entries) this is never a performance concern.

`links` is intentionally generic (`adapterId` + `identifier` + `url`) rather than separate `prs` / `omnibpmDocs` fields — this is what lets future adapters (Jira, GitLab, …) slot in without a data migration (see §10).

**Status semantics:** `todo` (not started) → `in_progress` (active work) → `pending` (blocked / waiting on someone) → `done` (complete) → `archived` (put away). `archived` is hidden from the main list by default; the other four are always visible, sorted with active states first.

## 4. Matching Engine (Adapters)

An **Adapter** describes how to recognize a site and extract an identifier from its URL:

```
Adapter {
  id: string                 // 'github_pr' | 'omnibpm' (future: 'jira', 'gitlab', ...)
  label: string
  urlMatch: string            // pattern identifying pages of this type
  idExtractPattern: string    // regex w/ capture group(s) to pull the identifier
}
```

Two adapters are built in today, hardcoded in the background script (not user-configurable yet):

- **`github_pr`** — matches `github.com/*/*/pull/*`; identifier = `{owner}/{repo}#{number}`.
- **`omnibpm`** — matches `omnibpm.owlting.com/static/index.html` + hash route; identifier = the `doc=` query param inside the URL hash (e.g. `OOO27B3A`).

The matching function always iterates the adapter registry generically (`for each adapter: test urlMatch, extract identifier, look up index`) rather than branching on `if (isGithub) … else if (isOmnibpm) …`. This is the seam where user-defined adapters plug in later without touching the matching logic itself.

When adding a link to a memo (manually or via quick-add), the user pastes a full URL; DevAnchor tries each adapter's `urlMatch` against it and auto-detects which adapter applies plus the identifier — no manual "select link type" step.

## 5. UI/UX

### 5.1 Side Panel layout

- **Toolbar** (sticky, blurred/frosted background): brand mark, search input (matches title/content/PR/ticket identifier), status filter.
- **Action row:** "＋ 新增" (blank new memo) and "⚡ 從目前頁面建立" (quick-add — pre-fills a link from the active tab if it matches an adapter; if the active tab is not recognized, the button reflects that this action is unavailable and falls back to a blank memo).
- **"此頁面相關" (pinned section):** shown only when the active tab matches ≥1 memo; visually distinct (amber accent border/tint) from the general list, positioned above it. This is the direct realization of the core "auto-highlight" requirement.
- **General list:** all non-archived memos, active statuses (`todo`/`in_progress`/`pending`) sorted ahead of `done`; `archived` hidden unless the filter is toggled on.
- Each memo renders as a **card**: title, status pill (color + label, no emoji), content preview (truncated) when collapsed, link chips.

### 5.2 Inline editing (no forms)

Per explicit product decision: DevAnchor is a memo tool, not a ticketing form. There is no separate "edit mode" or "save" button.

- Card title and content are `contenteditable` regions. Clicking into either lets you type directly.
- Edits are debounced (~500ms–1s after the user stops typing) and auto-saved to `chrome.storage.local`; a small "已自動儲存" indicator confirms the save.
- Status is a plain `<select>` — changing it takes effect immediately.
- Adding a link is triggered by a dashed "＋ 加連結" chip, which reveals an inline paste-URL input — not a separate dialog/page.
- "＋ 新增" creates a blank card at the top of the list in the same editable state; there is no distinct "creation form" from "editing an existing memo."
- Collapsed cards show a truncated content preview; clicking the card (or its collapse/expand toggle) expands it **in place** to show the full untruncated content. Content is never hidden behind a separate detail view or a new tab/window.
- Link chips (PR / OmniBPM identifiers) open in a **new tab** — this is normal external-link behavior and was confirmed as intentional (an earlier same-tab-navigation approach was based on a misreading of feedback and was reverted).

### 5.3 On-page badge (content script)

Rendered only on pages matching a known adapter's `urlMatch` (GitHub PR pages, the OmniBPM SPA). Fixed position, bottom-right, floating above page content. Two states:

1. **Match found** — solid amber pill, anchor icon + count (e.g. "2 筆備忘錄"). Click → `chrome.sidePanel.open({tabId})`, panel opens scrolled/highlighted to the pinned section.
2. **Recognized page, no memo yet** — dashed-outline pill, "＋ 建立備忘錄". Click → opens the side panel directly into a new blank memo with this page's link already attached (same quick-add flow as the toolbar button, triggered from the page itself).

If the current page does not match any adapter's `urlMatch` at all (unrelated site, or a non-PR GitHub page), no badge renders in either state — this is the one case where nothing appears.

## 6. Design System

A dedicated dark-first visual identity ("immersive", per explicit request) rather than default/unstyled controls — deep ink background + amber/gold accent (ties into the "anchor" brand concept), fully reworked for light mode too (not a simple color invert — light mode re-tunes the accent and status hues for contrast against a light background).

**Tokens** are semantic, not literal (`--bg-panel`, `--text-strong`, `--accent`, `--status-progress-tint`, …), so both themes share one set of component CSS and only swap variable values via a `data-theme` attribute.

**Icon size scale:** fixed steps (`--i-2xs: 10px` for chip/status/toggle text, `--i-xs: 12px`, `--i-sm: 14px` for buttons/search, `--i-md: 16px` for the logo mark) — every icon usage picks one of these, no ad-hoc inline size overrides.

**Icon library:** [Lucide](https://lucide.dev) (MIT license) — stroke-based SVGs, colored via `currentColor` so they inherit token colors automatically across both themes. Chosen partly because it has a literal `anchor` icon (used for the logo mark and the "此頁面相關" label) and a `git-pull-request` icon.

**Implementation notes carried from mockup iteration (important — verified against MDN):**
- Icons must be defined as `<symbol id="..." viewBox="0 0 24 24">`, **not** `<g>`. Per the SVG spec, `width`/`height` on a `<use>`/consuming `<svg>` only take effect when the referenced element itself has a `viewBox` (i.e. only `<svg>` or `<symbol>` sources scale). A `<g>` source ignores the consumer's size entirely and renders at literal source coordinates — at small sizes this shows only an arbitrary clipped corner of the icon, not a scaled-down version.
- Chrome MV3's default CSP blocks loading resources from a CDN at runtime — Lucide's SVGs must be vendored into the extension package at build time, not fetched from unpkg/jsdelivr.

## 7. Export / Import

**Format:** a single Markdown file, human-readable, with a lightweight embedded structured block per memo (not full YAML — a small hand-written parser is enough for this fixed field set, avoiding a `js-yaml` dependency).

Sections are separated by a **random per-export boundary token** (`boundary: <token>` declared once in the file header, then a `===<token>===` line between entries) rather than a fixed string like `---`. This was a deliberate revision during implementation: a fixed delimiter is something a memo's own free-text content can legitimately contain (a user typing a `---` horizontal rule, a `##` subheading, or even pasting a fragment of a previous DevAnchor export as a quoted reference into a new memo's content) — any of those silently corrupt the parse (truncated content, or a fabricated extra memo record parsed out of the quoted fragment). A boundary regenerated fresh per export makes an accidental (or even a deliberate "paste an old export") collision practically impossible, since a past export's token will never match the current export's freshly-generated one.

```markdown
# DevAnchor Export
exported_at: 2026-07-23T10:00:00+08:00
count: 2
boundary: 7f3a9c2e1b4d6f80a1c3e5f7b9d1e3f5

===7f3a9c2e1b4d6f80a1c3e5f7b9d1e3f5===

## 修正付款結單金額顯示錯誤

```meta
id: 3f9a1c2e-4b7d-4a1a-9c3e-1a2b3c4d5e6f
status: in_progress
links:
  - github_pr: https://github.com/owlting/owlpay-frontend-admin/pull/123
  - omnibpm: https://omnibpm.owlting.com/static/index.html#/todo?doc=OOO27B3A
created_at: 2026-07-20T10:00:00+08:00
updated_at: 2026-07-23T09:00:00+08:00
```

結算金額顯示有 rounding 問題,後端 PR 已修正,前端等 review。

===7f3a9c2e1b4d6f80a1c3e5f7b9d1e3f5===
```

- Each memo = one `##` heading (title) + one ` ```meta ` fenced block (fixed keys: `id, status, links, created_at, updated_at`) + free-text content below it. Entries separated by the boundary line, not by a fixed string.
- The boundary token is generated with `crypto.randomUUID()` (stripped of dashes) at export time — one token per export file, reused for all memos in that file. Parsing reads the `boundary:` value from the header, then splits the rest of the file on the literal `===<token>===` line — a plain string split is sufficient and safe precisely because the token is unique per export.
- `links` keys are the generic adapter ids, so adding new adapters later doesn't break the format for old exports.

**Export flow:** toolbar overflow menu → "匯出成 Markdown" → generate the string → trigger browser download via `Blob` + hidden `<a download>`, filename stamped with date. A toast confirms the count exported.

**Import flow:** overflow menu → "從檔案匯入" → `<input type="file" accept=".md">` → parse → **show a summary before applying anything** (counts: new / updated / identical-skipped) → user confirms → apply.
- Matching is by `id`. Existing local memo with the same `id` → compare `updated_at`, newer one wins (import can safely be re-run without creating duplicates or clobbering newer local edits).
- No `id` match → inserted as new.
- This design directly serves the "move to another machine" use case: copy the exported file over, import, done.

## 8. Manifest & Permissions

```jsonc
{
  "manifest_version": 3,
  "permissions": ["storage", "sidePanel", "tabs", "webNavigation"],
  "host_permissions": [
    "https://github.com/*/*/pull/*",
    "https://omnibpm.owlting.com/static/index.html*"
  ],
  "content_scripts": [
    { "matches": ["https://github.com/*/*/pull/*"], "js": ["content-badge.js"] },
    { "matches": ["https://omnibpm.owlting.com/static/index.html*"], "js": ["content-badge.js"] }
  ],
  "side_panel": { "default_path": "sidepanel.html" },
  "background": { "service_worker": "background.js" }
}
```

- Kept to the minimal permission set needed today — no `scripting` permission, since content scripts are statically declared. This will change when custom adapters ship (§10).
- `webNavigation` reads broadly in principle but is only acted on for the two domains above; since this is an internally-distributed tool (not Chrome Web Store), there's no store review friction to account for.
- Side panel behavior is per-window (follows that window's active tab); multiple windows behave independently, which is standard `sidePanel` behavior and needs no special handling.

## 9. Tech Stack

Vanilla JS + HTML + CSS, no framework, no build pipeline dependency. This is a small internal tool; minimizing maintenance overhead outweighs any framework convenience here.

## 10. Future Extensibility (not built now)

The adapter abstraction (§4) and generic `links` data model (§3) exist specifically so that a later version can let users define their own site rules (Jira, GitLab, self-hosted tools, etc.) — a settings UI to add `{urlMatch, idExtractPattern}` entries into the adapter registry — **without** changing the matching engine or migrating existing memo data.

**Known follow-up work when that ships:** today's static `manifest.json` `host_permissions` / `content_scripts.matches` cannot express "whatever domain the user adds later." That will require switching to `optional_host_permissions` + `chrome.permissions.request()` (prompting the user to grant a new domain when they add a custom site rule) + `chrome.scripting.registerContentScripts()` for dynamic injection, replacing the static content script declarations used today.

## 11. Open Questions / Risks

None blocking — all major decisions above were confirmed during brainstorming. Implementation planning (writing-plans skill) is the next step.
