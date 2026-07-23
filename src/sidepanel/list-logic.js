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
