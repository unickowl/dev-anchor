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
