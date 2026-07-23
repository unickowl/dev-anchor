import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchUrl, getAdapter } from '../src/shared/adapters.js';

test('matchUrl recognizes a GitHub PR url', () => {
  const result = matchUrl('https://github.com/owlting/owlpay-frontend-admin/pull/123');
  assert.deepEqual(result, { adapterId: 'github_pr', identifier: 'owlting/owlpay-frontend-admin#123' });
});

test('matchUrl recognizes an OmniBPM ticket url', () => {
  const result = matchUrl('https://omnibpm.owlting.com/static/index.html#/todo?doc=OOO27B3A');
  assert.deepEqual(result, { adapterId: 'omnibpm', identifier: 'OOO27B3A' });
});

test('matchUrl recognizes an OmniBPM ticket url under a different route', () => {
  const result = matchUrl('https://omnibpm.owlting.com/static/index.html#/done?doc=OOO27B3A');
  assert.deepEqual(result, { adapterId: 'omnibpm', identifier: 'OOO27B3A' });
});

test('matchUrl returns null for an unrelated url', () => {
  assert.equal(matchUrl('https://github.com/owlting/owlpay-frontend-admin/issues/9'), null);
  assert.equal(matchUrl('https://example.com'), null);
});

test('getAdapter returns the adapter by id, or null', () => {
  assert.equal(getAdapter('github_pr').label, 'GitHub PR');
  assert.equal(getAdapter('unknown_adapter'), null);
});
