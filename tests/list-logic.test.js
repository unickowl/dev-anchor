import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterMemos, sortMemos } from '../src/sidepanel/list-logic.js';
import { createMemo } from '../src/shared/memo.js';

test('filterMemos hides archived memos when status filter is "all"', () => {
  const active = createMemo({ title: 'Active' });
  const archived = createMemo({ title: 'Archived', status: 'archived' });
  const result = filterMemos([active, archived], { status: 'all' });
  assert.deepEqual(result.map((m) => m.title), ['Active']);
});

test('filterMemos shows archived memos when explicitly filtered to archived', () => {
  const archived = createMemo({ title: 'Archived', status: 'archived' });
  const result = filterMemos([archived], { status: 'archived' });
  assert.deepEqual(result.map((m) => m.title), ['Archived']);
});

test('filterMemos matches a query against title, content, and link identifiers', () => {
  const memo = createMemo({
    title: 'Fix bug',
    content: 'rounding issue',
    links: [{ adapterId: 'github_pr', identifier: 'o/r#123', url: 'x' }],
  });
  const other = createMemo({ title: 'Unrelated' });
  assert.deepEqual(filterMemos([memo, other], { query: '#123' }).map((m) => m.title), ['Fix bug']);
  assert.deepEqual(filterMemos([memo, other], { query: 'rounding' }).map((m) => m.title), ['Fix bug']);
});

test('filterMemos composes a status filter and a query together', () => {
  const matching = createMemo({ title: 'Fix rounding bug', status: 'pending' });
  const wrongStatus = createMemo({ title: 'Fix rounding bug', status: 'done' });
  const wrongQuery = createMemo({ title: 'Unrelated', status: 'pending' });
  const result = filterMemos([matching, wrongStatus, wrongQuery], { status: 'pending', query: 'rounding' });
  assert.deepEqual(result.map((m) => m.title), ['Fix rounding bug']);
});

test('sortMemos ranks active statuses before done before archived, newest first within a rank', () => {
  const done = createMemo({ title: 'Done', status: 'done' });
  const todoOld = createMemo({ title: 'Todo old', status: 'todo' });
  const todoNew = { ...createMemo({ title: 'Todo new', status: 'todo' }), updatedAt: todoOld.updatedAt + 1000 };
  const result = sortMemos([done, todoOld, todoNew]);
  assert.deepEqual(result.map((m) => m.title), ['Todo new', 'Todo old', 'Done']);
});
