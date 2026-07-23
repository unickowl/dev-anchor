import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffImport } from '../src/shared/import-merge.js';
import { createMemo, updateMemo } from '../src/shared/memo.js';

test('diffImport buckets memos into new, updated, and unchanged', async () => {
  const stale = createMemo({ title: 'Stale' });
  const upToDate = createMemo({ title: 'Current' });
  const existing = [stale, upToDate];

  const brandNew = createMemo({ title: 'Brand new' });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const newerStale = updateMemo(stale, { title: 'Stale (fixed)' });

  const imported = [brandNew, newerStale, upToDate];
  const result = diffImport(existing, imported);

  assert.equal(result.toInsert.length, 1);
  assert.equal(result.toInsert[0].title, 'Brand new');
  assert.equal(result.toUpdate.length, 1);
  assert.equal(result.toUpdate[0].title, 'Stale (fixed)');
  assert.equal(result.toSkip.length, 1);
  assert.equal(result.toSkip[0].id, upToDate.id);
});

test('diffImport treats an import with an older updatedAt as a skip, not an update', () => {
  const current = createMemo({ title: 'Current, newly edited locally' });
  const olderImportedVersion = { ...current, title: 'Old title', updatedAt: current.updatedAt - 10_000 };
  const result = diffImport([current], [olderImportedVersion]);
  assert.equal(result.toUpdate.length, 0);
  assert.equal(result.toSkip.length, 1);
});
