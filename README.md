# DevAnchor

A Chrome extension that's a developer's memo/notepad, focused on one problem: losing track of *what a PR or ticket was about* when jumping between GitHub and OwlTing's internal ticket tracker (OmniBPM). Write a quick note, bind it to a GitHub PR and/or an OmniBPM ticket link, and whenever you land back on that page, the note automatically surfaces — no searching required.

Everything is stored locally on your machine (`chrome.storage.local`). There's no backend and no account.

## Features

- **Native Chrome side panel** — a persistent panel docked in the browser, not a popup that closes when you click away.
- **Auto-highlight on match** — when the active tab matches a memo's linked PR/ticket, that memo surfaces in a pinned "此頁面相關" section above the rest of the list.
- **On-page badge** — a small tab flush to the right edge of the page itself: shows a count when there's a match, or an icon-only "quick create" affordance (hover reveals the label) when the page is recognized but has no memo yet. Fully hidden on unrelated pages.
- **Quick-add** — one click, from either the badge or the side panel toolbar, creates a memo pre-attached to whatever page you're on. If one already exists for that link, it highlights the existing memo instead of creating a duplicate.
- **Inline editing** — no add/edit forms. Click into a card's title or content and type; autosaves per-memo after a short pause.
- **Status tracking** — `todo → in_progress → pending → done → archived`, with a segmented filter. Archived memos are hidden by default.
- **Link management** — attach multiple PR/ticket links to one memo, paste an arbitrary link, one-click-attach the current page, or remove a link — with duplicate-link guards on every path.
- **Export / Import** — export all memos to a single readable Markdown file (random per-export boundary token, not a fixed delimiter, so memo content can safely contain `---` or `##` without corrupting the file) and import it back with a before-you-commit diff preview (new / updated / unchanged, newer `updated_at` wins).
- **Theme & locale** — follows the OS's dark/light preference and the browser's language (zh-TW / English) by default; both can be overridden from the toolbar menu, persisted, and synced live across any other open panel window.
- **Cross-window sync** — editing in one window's panel reflects in another's via `chrome.storage.onChanged`, paused while you have an active edit in progress so it never steals focus mid-typing.

## Supported sites (today)

- GitHub PR pages: `https://github.com/*/*/pull/*`
- OmniBPM tickets: `https://omnibpm.owlting.com/static/index.html#...doc=<code>` (any route, not just `#/todo`)

Site recognition is built around a small internal "adapter" abstraction (`src/shared/adapters.js`) specifically so more sites (Jira, GitLab, etc.) can be added later without changing the data model or matching engine — see `docs/superpowers/specs/2026-07-23-devanchor-design.md` §10 for the plan.

## Installing (unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this project's root folder.
4. Click the DevAnchor icon in the toolbar to open the side panel.

There's nothing to build — it's vanilla JS/HTML/CSS, loaded directly by the browser.

## Development

No bundler, no framework, no runtime npm dependencies. Requires Node.js 20+ only to run the test suite.

```bash
npm test
```

Runs the full unit test suite (`node --test`) over the pure logic modules — adapters, memo model, matching engine, storage, markdown export/import, import merge, icon sprite integrity, list filtering/sorting, debounce, and quick-add helpers. The Chrome-API-dependent glue (`background.js`, `content-badge.js`, `sidepanel.js`) has no automated tests and needs manual verification in a real browser after changes.

## Project structure

```
manifest.json
src/
  shared/            # pure logic, used by both background and side panel
    adapters.js       # site recognition (matchUrl, getAdapter)
    memo.js           # memo model (createMemo, updateMemo, status enum)
    matching.js       # in-memory index + tab-matching (buildIndex, matchTab)
    storage.js        # chrome.storage.local wrapper (createMemoStore)
    markdown.js       # export/import (exportToMarkdown, parseMarkdown)
    import-merge.js   # import diff logic (diffImport)
  background/
    background.js     # service worker: index lifecycle, nav matching, messaging
  content/
    content-badge.js   # on-page badge (content script)
    content-badge.css
  sidepanel/
    sidepanel.html
    sidepanel.js        # all side panel UI logic
    sidepanel.css        # component styles
    tokens.css            # design tokens (dark/light theme variables)
    strings.js             # zh-TW / English UI strings
    icons.js                # Lucide-style SVG icon sprite
    list-logic.js            # filterMemos, sortMemos
    debounce.js               # autosave debounce
    quick-add.js               # buildQuickAddMemo
icons/                # extension toolbar icons
tests/                 # unit tests for src/shared and the sidepanel helper modules
docs/superpowers/       # design spec and implementation plan
```

## Design notes

- **No emoji, SVG icons only** — a small internal Lucide-style sprite (`src/sidepanel/icons.js`), defined as `<symbol viewBox="...">` (never `<g>` — `<use>` only respects sizing on `viewBox`-bearing sources).
- **Extension-page CSP**: Chrome's default `script-src 'self'` for extension pages blocks inline `<script>` blocks and inline event-handler attributes with no way to relax it. All logic lives in external `.js` files loaded via `<script type="module" src="...">` or the manifest's `content_scripts`/`service_worker` entries — never inline.
- **Escaping**: memo-derived fields going into `innerHTML` use `escapeHtml()` for text-content positions and `escapeAttr()` (which additionally encodes `"`) for HTML-attribute positions like `href="..."` — these are not interchangeable.
