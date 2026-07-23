import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemo, updateMemo, isValidStatus, STATUSES } from '../src/shared/memo.js';

test('createMemo fills in defaults, an id, and matching timestamps', () => {
  const memo = createMemo({ title: 'Fix bug' });
  assert.equal(memo.title, 'Fix bug');
  assert.equal(memo.content, '');
  assert.equal(memo.status, 'todo');
  assert.deepEqual(memo.links, []);
  assert.match(memo.id, /^[0-9a-f-]{36}$/);
  assert.equal(memo.createdAt, memo.updatedAt);
});

test('createMemo accepts explicit status and links', () => {
  const link = { adapterId: 'github_pr', identifier: 'o/r#1', url: 'https://github.com/o/r/pull/1' };
  const memo = createMemo({ title: 'A', status: 'pending', links: [link] });
  assert.equal(memo.status, 'pending');
  assert.deepEqual(memo.links, [link]);
});

test('updateMemo preserves id/createdAt and bumps updatedAt', async () => {
  const memo = createMemo({ title: 'A' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const updated = updateMemo(memo, { title: 'B' });
  assert.equal(updated.id, memo.id);
  assert.equal(updated.createdAt, memo.createdAt);
  assert.equal(updated.title, 'B');
  assert.ok(updated.updatedAt > memo.createdAt);
});

test('isValidStatus checks against the fixed status list', () => {
  assert.equal(isValidStatus('todo'), true);
  assert.equal(isValidStatus('archived'), true);
  assert.equal(isValidStatus('bogus'), false);
  assert.deepEqual(STATUSES, ['todo', 'in_progress', 'pending', 'done', 'archived']);
});
