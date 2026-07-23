import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQuickAddMemo } from '../src/sidepanel/quick-add.js';

test('buildQuickAddMemo creates a blank, todo-status memo pre-attached to the given link', () => {
  const link = { adapterId: 'github_pr', identifier: 'o/r#1', url: 'https://github.com/o/r/pull/1' };
  const memo = buildQuickAddMemo(link);
  assert.equal(memo.title, '');
  assert.equal(memo.content, '');
  assert.equal(memo.status, 'todo');
  assert.deepEqual(memo.links, [link]);
});
