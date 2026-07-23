import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoStore } from '../src/shared/storage.js';
import { createMemo } from '../src/shared/memo.js';

function fakeBackend() {
  let data = {};
  return {
    async get(key) {
      // Add a small microtask delay to simulate real async I/O
      await Promise.resolve();
      return { [key]: data[key] ? [...data[key]] : undefined };
    },
    async set(patch) {
      // Add a small microtask delay to simulate real async I/O
      await Promise.resolve();
      data = { ...data, ...patch };
    },
  };
}

test('getAll returns an empty array when nothing is stored', async () => {
  const store = createMemoStore(fakeBackend());
  assert.deepEqual(await store.getAll(), []);
});

test('upsert inserts a new memo, getAll returns it', async () => {
  const store = createMemoStore(fakeBackend());
  const memo = createMemo({ title: 'A' });
  await store.upsert(memo);
  const all = await store.getAll();
  assert.equal(all.length, 1);
  assert.equal(all[0].title, 'A');
});

test('upsert replaces an existing memo with the same id', async () => {
  const store = createMemoStore(fakeBackend());
  const memo = createMemo({ title: 'A' });
  await store.upsert(memo);
  await store.upsert({ ...memo, title: 'B' });
  const all = await store.getAll();
  assert.equal(all.length, 1);
  assert.equal(all[0].title, 'B');
});

test('remove deletes a memo by id', async () => {
  const store = createMemoStore(fakeBackend());
  const memo = createMemo({ title: 'A' });
  await store.upsert(memo);
  await store.remove(memo.id);
  assert.deepEqual(await store.getAll(), []);
});

test('concurrent upserts on different memos do not lose updates (race condition test)', async () => {
  const store = createMemoStore(fakeBackend());

  // Set up two initial memos
  const memoA = createMemo({ title: 'Original A', content: 'Content A' });
  const memoB = createMemo({ title: 'Original B', content: 'Content B' });

  await store.upsert(memoA);
  await store.upsert(memoB);

  // Verify both are stored
  let all = await store.getAll();
  assert.equal(all.length, 2, 'Should have 2 memos after setup');

  // Fire two concurrent upserts (without awaiting the first before starting the second)
  // This simulates the real scenario of debounced saves for title and content firing close together
  const updatedA = { ...memoA, title: 'Updated A' };
  const updatedB = { ...memoB, content: 'Updated B' };

  // Both calls execute concurrently - this is where the race condition would manifest
  await Promise.all([
    store.upsert(updatedA),
    store.upsert(updatedB)
  ]);

  // Verify both updates were applied
  all = await store.getAll();
  assert.equal(all.length, 2, 'Should still have exactly 2 memos (no duplicates)');

  const resultA = all.find((m) => m.id === memoA.id);
  const resultB = all.find((m) => m.id === memoB.id);

  assert.ok(resultA, 'MemoA should exist');
  assert.ok(resultB, 'MemoB should exist');
  assert.equal(resultA.title, 'Updated A', 'MemoA title should be updated');
  assert.equal(resultB.content, 'Updated B', 'MemoB content should be updated');
});
