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

test('round-trip preserves markdown content with literal horizontal rule lines', () => {
  const memo = createMemo({
    title: 'Test Memo with HR',
    content: 'para one\n\n---\n\npara two',
    status: 'done',
    links: [],
  });

  const parsed = parseMarkdown(exportToMarkdown([memo]));

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].content, memo.content);
  assert.equal(parsed[0].content, 'para one\n\n---\n\npara two', 'content should be exactly preserved including the literal HR');
});

test('round-trip preserves markdown content with user-written ## headings', () => {
  const memo = createMemo({
    title: 'Memo with User Heading',
    content: 'Some text\n\n## Fake Heading\n\nMore content after fake heading',
    status: 'done',
    links: [],
  });

  const parsed = parseMarkdown(exportToMarkdown([memo]));

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].content, memo.content);
  assert.equal(parsed[0].content, 'Some text\n\n## Fake Heading\n\nMore content after fake heading', 'content with user ## headings should be exactly preserved, not truncated');
});

test('round-trip handles embedded fake export fragment (memo content containing ## heading immediately followed by ```meta fence)', () => {
  // This simulates a user pasting a quoted fragment of an old DevAnchor export
  // into a new memo's content. Round 3 found this caused silent truncation
  // and fabricated a spurious extra memo. The new boundary-token approach
  // should make this completely safe — the fake fragment is just content,
  // not a real memo boundary.
  const fakeExportFragment = `## Quoted Export Fragment
\`\`\`meta
id: 00000000-0000-0000-0000-000000000000
status: done
links:
  - github_pr: https://github.com/owlting/old/pull/999
created_at: 2026-01-01T00:00:00Z
updated_at: 2026-01-01T00:00:00Z
\`\`\`

This was the original content of that old memo.`;

  const memo = createMemo({
    title: 'Current Memo with Quoted Fragment',
    content: `Before the quote:\n\nHere is a fragment I pasted from an old export:\n\n${fakeExportFragment}\n\nAfter the quote.`,
    status: 'in_progress',
    links: [],
  });

  const exported = exportToMarkdown([memo]);
  const parsed = parseMarkdown(exported);

  // Core assertion: exactly 1 memo returned, not 2 (the original + a fabricated one)
  assert.equal(parsed.length, 1, 'should parse exactly 1 memo, not fabricate a second one from the embedded fake fence');

  // Verify the parsed memo is the original one
  assert.equal(parsed[0].id, memo.id);
  assert.equal(parsed[0].title, memo.title);
  assert.equal(parsed[0].status, memo.status);

  // Most important: content is fully preserved, not truncated at the embedded fragment
  assert.equal(
    parsed[0].content,
    memo.content,
    'content should be exactly preserved, including the entire quoted export fragment'
  );
});
