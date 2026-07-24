# DevAnchor

**Never lose track of what a PR or ticket was about.**

DevAnchor is a Chrome extension for developers who bounce between GitHub and an internal ticket tracker all day. Jot down a quick note, attach it to a GitHub pull request and/or a ticket link, and the next time you land on that page — today, next week, whenever — DevAnchor surfaces your note automatically. No searching, no scrolling through old comments trying to remember why a PR exists.

> 📸 *Screenshot coming soon.*

---

## ⚠️ Not on the Chrome Web Store — manual install required

DevAnchor isn't published anywhere. To use it, you load it directly from this source folder as an **unpacked extension**. Takes about a minute:

1. **Get the code onto your machine** — download this repository as a ZIP and unzip it (or `git clone` it), and remember where the folder ends up.
2. Open a new Chrome tab and go to **`chrome://extensions`**.
3. Turn on **Developer mode** — the toggle is in the top-right corner of that page.
4. Click the **Load unpacked** button that appears.
5. In the file picker, select the **project folder itself** (the one containing `manifest.json` — not a sub-folder, and not the ZIP file).
6. DevAnchor now shows up in your extensions list and its icon appears in the toolbar. Click the icon to open the side panel.

That's it — no build step, no install script. Chrome loads the files directly from that folder.

**Keeping it updated:** whenever the folder's contents change (e.g. you pull the latest code), go back to `chrome://extensions` and click the ↻ reload icon on DevAnchor's card to pick up the changes. There's no auto-update since it isn't installed from the Web Store.

**If you ever want to remove it:** go to `chrome://extensions` and click **Remove** on DevAnchor's card. This deletes the extension from Chrome only — the project folder on disk is untouched.

---

## Why

Context-switching between a dozen open PRs and tickets means the same question comes up constantly: *"wait, what was this one about again?"* DevAnchor answers that the instant you open the tab — the relevant note is already sitting at the top of the panel, and a small badge on the page itself tells you at a glance whether there's something to read (or create).

## Features

- **Lives in Chrome's side panel** — a persistent panel docked in your browser, not a popup that vanishes the moment you click away.
- **Auto-surfaces the right note** — land on a page that matches one of your notes, and it's pinned to the top of the list automatically, above everything else.
- **On-page indicator** — a small tab on the edge of the page itself shows a count when there's a matching note, or an unobtrusive "create one?" prompt when the page is relevant but you haven't written anything yet. It stays out of the way and is invisible on pages that don't matter.
- **One-click capture** — from the badge or the toolbar, create a note pre-linked to whatever page you're currently on. If a note already exists for that link, DevAnchor jumps to it instead of creating a duplicate.
- **Just type — no forms** — click a note's title or body and start typing. It saves itself a moment after you stop, with no "Save" button anywhere.
- **Status tracking** — move a note through `Todo → In Progress → Pending → Done → Archived`, with a filter to focus on just one stage at a time. Archived notes stay out of your way until you go looking for them.
- **Flexible links** — one note can reference more than one PR or ticket. Add a link by pasting it, attach whatever page you're currently on with one click, or remove a link you no longer need.
- **Backup anytime** — export every note to a single Markdown file you can read in any text editor, and import it back on another machine. Importing always shows you what's about to change (new / updated / unchanged) before touching anything.
- **Matches your system** — dark or light theme follows your OS by default, and the interface speaks Traditional Chinese or English depending on your browser's language. Override either from the menu if you'd rather choose manually.
- **Everything stays local** — your notes live only in your own browser (`chrome.storage.local`). No account, no server, no data ever leaves your machine except when *you* export it yourself.

## Supported pages

- **GitHub pull requests** — any `github.com/<owner>/<repo>/pull/<number>` page.
- **OmniBPM tickets** — any ticket page at `omnibpm.owlting.com`, regardless of which view/tab you have it open on.

More sites (Jira, GitLab, etc.) may be added in a future update.

## How to use it

**Creating a note**
- Click **+ Add** in the panel for a blank note, or **⚡ Create from this page** to start one already linked to whatever page you're on.
- Seeing the small tab on the right edge of a GitHub PR or OmniBPM page? Click it — if it just shows an icon, that's a one-click "create a note for this" shortcut; if it shows a number, click it to jump straight to the matching note(s).

**Writing**
- Click directly into a note's title or body to edit. There's nothing to save — it happens automatically.
- Click the collapse/expand toggle to see the full text of a longer note.

**Organizing**
- Change a note's status from its dropdown, or use the filter bar at the top to see only one status at a time.
- Search across titles, content, and linked PR/ticket identifiers using the search box.
- Delete a note with the trash icon that appears when you hover over its card (there's a confirmation before anything is removed).

**Linking**
- Paste any GitHub PR or OmniBPM link into a note with **+ Add link**.
- If the page you're currently viewing matches, a one-click **⚡ This page** shortcut appears so you don't have to copy/paste it yourself.
- Remove a link with the × that appears when you hover over its chip.

**Backing up / moving to another machine**
- Open the **⋯** menu → **Export as Markdown** to download all your notes as one file.
- On another machine (or after reinstalling), use **⋯** → **Import from file** and pick that file. You'll see exactly what will be added or updated before anything is applied — re-importing the same file never creates duplicates.

**Appearance**
- Theme and language default to your system settings. To override either, open the **⋯** menu and pick from the Theme or Language rows.

## Privacy

DevAnchor doesn't collect, transmit, or sync any data anywhere. Everything you write is stored locally in your browser's own storage. The only way your notes leave your machine is if you explicitly use the Export feature yourself.

## For developers

Looking to modify or contribute to DevAnchor itself? See [`docs/superpowers/specs/2026-07-23-devanchor-design.md`](docs/superpowers/specs/2026-07-23-devanchor-design.md) for the design spec, or read on for a quick orientation.

No bundler, no framework, no runtime npm dependencies — plain JS/HTML/CSS loaded directly by the browser. Node.js 20+ is only needed to run the test suite:

```bash
npm test
```

This runs the unit test suite (`node --test`) over the pure logic modules — URL/site recognition, the note model, the tab-matching engine, storage, Markdown export/import, import merging, the icon sprite, list filtering/sorting, autosave debouncing, and quick-add helpers. The Chrome-API-dependent glue (`background.js`, `content-badge.js`, `sidepanel.js`) has no automated tests and needs manual verification in a real browser after changes.

<details>
<summary>Project structure</summary>

```
manifest.json
src/
  shared/            # pure logic, used by both background and side panel
    adapters.js       # site recognition (matchUrl, getAdapter)
    memo.js           # note model (createMemo, updateMemo, status enum)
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

</details>

<details>
<summary>A few implementation gotchas worth knowing</summary>

- **No emoji, SVG icons only** — a small internal Lucide-style sprite (`src/sidepanel/icons.js`), defined as `<symbol viewBox="...">` (never `<g>` — `<use>` only respects sizing on `viewBox`-bearing sources).
- **Extension-page CSP**: Chrome's default `script-src 'self'` for extension pages blocks inline `<script>` blocks and inline event-handler attributes, with no way to relax it. All logic lives in external `.js` files loaded via `<script type="module" src="...">` or the manifest's `content_scripts`/`service_worker` entries — never inline.
- **Escaping**: note-derived fields going into `innerHTML` use `escapeHtml()` for text-content positions and `escapeAttr()` (which additionally encodes `"`) for HTML-attribute positions like `href="..."` — these are not interchangeable.

</details>
