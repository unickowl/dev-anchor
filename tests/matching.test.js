import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, matchTab } from '../src/shared/matching.js';
import { createMemo } from '../src/shared/memo.js';

test('buildIndex groups memo ids by adapterId:identifier', () => {
  const link = { adapterId: 'github_pr', identifier: 'o/r#1', url: 'x' };
  const memoA = createMemo({ title: 'A', links: [link] });
  const memoB = createMemo({ title: 'B', links: [link] });
  const index = buildIndex([memoA, memoB]);
  assert.deepEqual([...index.get('github_pr:o/r#1')].sort(), [memoA.id, memoB.id].sort());
});

test('matchTab reports recognized:false for an unrelated url', () => {
  const index = buildIndex([]);
  const result = matchTab(index, 'https://example.com');
  assert.deepEqual(result, { recognized: false, adapterId: null, identifier: null, memoIds: [] });
});

test('matchTab reports recognized:true with empty memoIds when the page has no memo yet', () => {
  const index = buildIndex([]);
  const result = matchTab(index, 'https://github.com/owlting/repo/pull/9');
  assert.equal(result.recognized, true);
  assert.equal(result.adapterId, 'github_pr');
  assert.equal(result.identifier, 'owlting/repo#9');
  assert.deepEqual(result.memoIds, []);
});

test('matchTab finds the matching memo id', () => {
  const memo = createMemo({ title: 'A', links: [{ adapterId: 'omnibpm', identifier: 'OOO1', url: 'x' }] });
  const index = buildIndex([memo]);
  const result = matchTab(index, 'https://omnibpm.owlting.com/static/index.html#/todo?doc=OOO1');
  assert.deepEqual(result.memoIds, [memo.id]);
});
