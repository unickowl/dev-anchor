import { createMemoStore } from '../shared/storage.js';
import { buildIndex, matchTab } from '../shared/matching.js';

const store = createMemoStore();
let index = new Map();
let pendingQuickAdd = null; // { tabId, link: { adapterId, identifier, url } } | null

async function rebuildIndex() {
  const memos = await store.getAll();
  index = buildIndex(memos);
}

async function computeStateForUrl(url) {
  // Pure in-memory lookup against the prebuilt index — no storage read.
  // (This used to also fetch and filter the full memo list into a
  // `matchedMemos` field, but nothing anywhere actually consumed it, so
  // every navigation/badge-load/tab-switch was paying for a full
  // chrome.storage.local read + JSON parse for no reason. Kept `async` so
  // existing `.then(sendResponse)` call sites don't need to change.)
  return matchTab(index, url ?? '');
}

async function notifyTab(tabId, url) {
  const state = await computeStateForUrl(url);
  chrome.tabs.sendMessage(tabId, { type: 'DEVANCHOR_STATE', state }).catch(() => {
    // no content script listening on this tab (e.g. it navigated away) — ignore
  });
}

// Rebuild index on every service worker (re)start to ensure it's never stale
rebuildIndex();

// Clicking the toolbar action icon opens the side panel directly, instead of
// requiring the user to go through the puzzle-piece extension menu.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onInstalled.addListener(rebuildIndex);
chrome.runtime.onStartup.addListener(rebuildIndex);
chrome.storage.onChanged.addListener(rebuildIndex);

const NAV_FILTER = {
  url: [
    { urlMatches: '^https://github\\.com/[^/]+/[^/]+/pull/\\d+' },
    { urlMatches: '^https://omnibpm\\.owlting\\.com/static/index\\.html' },
  ],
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
    // windowId comes from the caller (the side panel knows which window it's
    // docked to via chrome.windows.getCurrent()) rather than
    // lastFocusedWindow, which means "whichever window is OS-focused
    // browser-wide" — the wrong scope when more than one window is open.
    chrome.tabs.query({ active: true, windowId: message.windowId }).then(([tab]) => {
      computeStateForUrl(tab?.url).then(sendResponse);
    });
    return true;
  }
  if (message.type === 'DEVANCHOR_OPEN_PANEL') {
    if (sender.tab) {
      chrome.sidePanel.open({ tabId: sender.tab.id });
    }
  }
  if (message.type === 'DEVANCHOR_REQUEST_QUICK_ADD') {
    if (sender.tab) {
      const tabId = sender.tab.id;
      const link = message.link;
      const request = { tabId, link };
      pendingQuickAdd = request;
      chrome.sidePanel.open({ tabId });
      chrome.runtime.sendMessage({ type: 'DEVANCHOR_PENDING_QUICK_ADD', tabId, link })
        .then(() => {
          if (pendingQuickAdd === request) {
            pendingQuickAdd = null; // a live listener (the already-open panel) received it — no need for boot-time pull
          }
          // else: a newer request has since overwritten pendingQuickAdd — leave it alone;
          // that newer request's own .then()/.catch() (or the boot-time pull) governs its fate
        })
        .catch(() => {
          // no listener currently registered (panel not open yet) — leave pendingQuickAdd
          // in place so the panel's boot-time DEVANCHOR_CONSUME_PENDING_QUICK_ADD pull finds it
        });
    }
    return false;
  }
  if (message.type === 'DEVANCHOR_CONSUME_PENDING_QUICK_ADD') {
    chrome.tabs.query({ active: true, windowId: message.windowId }).then(([tab]) => {
      if (pendingQuickAdd && tab && pendingQuickAdd.tabId === tab.id) {
        const link = pendingQuickAdd.link;
        pendingQuickAdd = null;
        sendResponse(link);
      } else {
        sendResponse(null);
      }
    });
    return true;
  }
  return false;
});
