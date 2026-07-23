import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICON_IDS, ICON_SPRITE } from '../src/sidepanel/icons.js';

test('no icon is ever defined as a bare <g> (use ignores width/height on <g> sources)', () => {
  assert.doesNotMatch(ICON_SPRITE, /<g\s+id=/);
});

test('every declared icon id is a <symbol> with viewBox="0 0 24 24"', () => {
  for (const id of ICON_IDS) {
    const re = new RegExp(`<symbol id="i-${id}" viewBox="0 0 24 24"`);
    assert.match(ICON_SPRITE, re, `icon "${id}" must be declared as <symbol id="i-${id}" viewBox="0 0 24 24">`);
  }
});
