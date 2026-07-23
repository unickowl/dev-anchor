import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { debounce } from '../src/sidepanel/debounce.js';

test('debounce coalesces rapid calls into one, after the wait elapses', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let calls = 0;
    const debounced = debounce(() => {
      calls += 1;
    }, 500);

    debounced();
    debounced();
    debounced();
    assert.equal(calls, 0, 'must not fire before the wait elapses');

    mock.timers.tick(500);
    assert.equal(calls, 1, 'must fire exactly once after the wait');
  } finally {
    mock.timers.reset();
  }
});
