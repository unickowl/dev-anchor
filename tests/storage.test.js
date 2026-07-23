import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoStore } from '../src/shared/storage.js';
import { createMemo } from '../src/shared/memo.js';

function fakeBackend() {
  let data = {};
  return {
    async get(key) {
      return { [key]: data[key] };
    },
    async set(patch) {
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
