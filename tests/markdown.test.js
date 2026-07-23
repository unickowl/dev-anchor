import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportToMarkdown, parseMarkdown } from '../src/shared/markdown.js';
import { createMemo } from '../src/shared/memo.js';

test('exportToMarkdown then parseMarkdown round-trips a single memo', () => {
  const memo = createMemo({
    title: '修正付款結單金額顯示錯誤',
    content: '結算金額顯示有 rounding 問題,後端 PR 已修正。',
    status: 'in_progress',
    links: [{ adapterId: 'github_pr', identifier: 'owlting/repo#123', url: 'https://github.com/owlting/repo/pull/123' }],
  });

  const parsed = parseMarkdown(exportToMarkdown([memo]));

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, memo.id);
  assert.equal(parsed[0].title, memo.title);
  assert.equal(parsed[0].status, 'in_progress');
  assert.equal(parsed[0].content, memo.content);
  assert.deepEqual(parsed[0].links, memo.links);
  assert.equal(parsed[0].createdAt, memo.createdAt);
  assert.equal(parsed[0].updatedAt, memo.updatedAt);
});

test('parseMarkdown handles multiple memos in one file, in order', () => {
  const memoA = createMemo({ title: 'A', links: [] });
  const memoB = createMemo({
    title: 'B',
    links: [{ adapterId: 'omnibpm', identifier: 'OOO1', url: 'https://omnibpm.owlting.com/static/index.html#/todo?doc=OOO1' }],
  });
  const parsed = parseMarkdown(exportToMarkdown([memoA, memoB]));
  assert.deepEqual(parsed.map((m) => m.title), ['A', 'B']);
  assert.deepEqual(parsed[1].links, memoB.links);
});

test('exportToMarkdown produces a memo-free file that parses to an empty array', () => {
  assert.deepEqual(parseMarkdown(exportToMarkdown([])), []);
});
