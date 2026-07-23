function detectLocale() {
  return (navigator.language || 'zh-TW').toLowerCase().startsWith('zh') ? 'zh-TW' : 'en';
}

let currentLocale = detectLocale();

// Pass 'auto' (or nothing) to fall back to the browser's own language.
export function setLocale(locale) {
  currentLocale = locale && locale !== 'auto' ? locale : detectLocale();
}

export function getLocale() {
  return currentLocale;
}

const STRINGS = {
  'zh-TW': {
    searchPlaceholder: '搜尋標題、內容、PR、單號…',
    filterAll: '全部',
    filterTodo: '待處理',
    filterInProgress: '進行中',
    filterPending: '等待中',
    filterDone: '已完成',
    filterArchived: '已封存',
    addBtn: '新增',
    quickAddBtn: '從目前頁面建立',
    pinnedLabel: '此頁面相關',
    allMemosLabel: '全部備忘錄',
    emptyState: '還沒有任何備忘錄',
    expand: '展開',
    collapse: '收合',
    addLink: '加連結',
    savedIndicator: '已自動儲存',
    deleteTitle: '刪除',
    deleteConfirm: '確定要刪除這筆備忘錄嗎?',
    promptLink: '貼上 PR 或 OmniBPM 連結:',
    unrecognizedLink: '無法辨識這個網址對應的類型。',
    removeLink: '移除連結',
    addCurrentPageLink: '此頁面',
    duplicateLinkInMemo: '這個連結已經在這篇筆記裡了。',
    exportItem: '匯出成 Markdown',
    importItem: '從檔案匯入',
    importDialogTitle: '匯入預覽',
    importDesc: (name, count) => `${name} · 讀取到 ${count} 筆記錄`,
    summaryNew: '新增',
    summaryUpdated: '更新(較新版本覆蓋)',
    summarySkip: '相同,略過',
    countSuffix: (n) => `${n} 筆`,
    cancel: '取消',
    confirmImport: '確認匯入',
    untitledPrefix: '新筆記',
    themeLabel: '主題',
    themeAuto: '自動',
    themeDark: '深色',
    themeLight: '淺色',
    localeLabel: '語言',
    localeAuto: '自動',
    localeZhTW: '中文',
    localeEn: 'EN',
  },
  en: {
    searchPlaceholder: 'Search title, content, PR, ticket…',
    filterAll: 'All',
    filterTodo: 'Todo',
    filterInProgress: 'In progress',
    filterPending: 'Pending',
    filterDone: 'Done',
    filterArchived: 'Archived',
    addBtn: 'Add',
    quickAddBtn: 'Create from this page',
    pinnedLabel: 'Related to this page',
    allMemosLabel: 'All memos',
    emptyState: 'No memos yet',
    expand: 'Expand',
    collapse: 'Collapse',
    addLink: 'Add link',
    savedIndicator: 'Saved',
    deleteTitle: 'Delete',
    deleteConfirm: 'Delete this memo?',
    promptLink: 'Paste a PR or OmniBPM link:',
    unrecognizedLink: "Couldn't recognize this URL's type.",
    removeLink: 'Remove link',
    addCurrentPageLink: 'This page',
    duplicateLinkInMemo: 'This link is already on this memo.',
    exportItem: 'Export as Markdown',
    importItem: 'Import from file',
    importDialogTitle: 'Import preview',
    importDesc: (name, count) => `${name} · ${count} records found`,
    summaryNew: 'New',
    summaryUpdated: 'Updated (newer wins)',
    summarySkip: 'Unchanged, skipped',
    countSuffix: (n) => `${n}`,
    cancel: 'Cancel',
    confirmImport: 'Confirm import',
    untitledPrefix: 'Untitled ',
    themeLabel: 'Theme',
    themeAuto: 'Auto',
    themeDark: 'Dark',
    themeLight: 'Light',
    localeLabel: 'Language',
    localeAuto: 'Auto',
    localeZhTW: '中文',
    localeEn: 'EN',
  },
};

export const STATUS_LABEL_KEYS = {
  todo: 'filterTodo',
  in_progress: 'filterInProgress',
  pending: 'filterPending',
  done: 'filterDone',
  archived: 'filterArchived',
};

export function t(key, ...args) {
  const value = STRINGS[currentLocale][key];
  return typeof value === 'function' ? value(...args) : value;
}
