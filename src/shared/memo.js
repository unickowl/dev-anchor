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
