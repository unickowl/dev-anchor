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

test('debounce preserves the arguments from the last call', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let lastArg = null;
    const debounced = debounce((arg) => {
      lastArg = arg;
    }, 500);

    debounced('a');
    debounced('b');
    debounced('c');
    assert.equal(lastArg, null, 'must not fire before the wait elapses');

    mock.timers.tick(500);
    assert.equal(lastArg, 'c', 'must fire with the last argument passed');
  } finally {
    mock.timers.reset();
  }
});
