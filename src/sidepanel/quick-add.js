import { createMemo } from '../shared/memo.js';

export function buildQuickAddMemo(link) {
  return createMemo({ links: [link] });
}
