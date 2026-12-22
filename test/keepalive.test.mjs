import assert from 'node:assert/strict';
import test from 'node:test';
import { withKeepAliveEntry } from '../src/keepalive.mjs';

test('withKeepAliveEntry appends daily-recommendation once', () => {
  assert.deepEqual(withKeepAliveEntry({}), {
    plugins: ['daily-recommendation'],
    changed: true,
  });
  assert.deepEqual(withKeepAliveEntry({ plugins: ['miot', 'daily-recommendation'] }), {
    plugins: ['miot', 'daily-recommendation'],
    changed: false,
  });
  assert.deepEqual(withKeepAliveEntry({ plugins: ['miot'] }), {
    plugins: ['miot', 'daily-recommendation'],
    changed: true,
  });
});
