(function () {
  const ICON_ANCHOR =
    '<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="3"/><line x1="12" y1="22" x2="12" y2="8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/></svg>';
  const ICON_PLUS =
    '<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';

  const LOCALE = (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh-TW' : 'en';
  const STRINGS = {
    'zh-TW': { createLabel: '建立備忘錄' },
    en: { createLabel: 'Create memo' },
  };
  const S = STRINGS[LOCALE];

  let badgeEl = null;

  function ensureBadge() {
    if (badgeEl) return badgeEl;
    badgeEl = document.createElement('div');
    badgeEl.id = 'devanchor-badge';
    document.body.appendChild(badgeEl);
    return badgeEl;
  }

  function render(state) {
    const el = ensureBadge();
    if (!state || !state.recognized) {
      el.style.display = 'none';
      el.onclick = null;
      return;
    }
    el.style.display = 'flex';
    if (state.memoIds.length > 0) {
      // Match state: static icon + count, no hover reveal — the number
      // already says everything this state needs to say.
      el.className = 'devanchor-badge devanchor-badge-match';
      el.innerHTML = `<span class="devanchor-badge-count">${state.memoIds.length}</span>${ICON_ANCHOR}`;
      el.onclick = () => {
        chrome.runtime.sendMessage({ type: 'DEVANCHOR_OPEN_PANEL' });
      };
    } else {
      // Create state: icon-only tab by default, label slides out on hover.
      el.className = 'devanchor-badge devanchor-badge-create';
      el.innerHTML = `<span class="devanchor-badge-label">${S.createLabel}</span>${ICON_PLUS}`;
      el.onclick = () => {
        chrome.runtime.sendMessage({
          type: 'DEVANCHOR_REQUEST_QUICK_ADD',
          link: { adapterId: state.adapterId, identifier: state.identifier, url: window.location.href },
        });
      };
    }
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'DEVANCHOR_STATE') render(message.state);
  });

  chrome.runtime.sendMessage({ type: 'DEVANCHOR_GET_STATE' }).then(render);
})();
