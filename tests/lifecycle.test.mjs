import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerLifecycle } from '../scripts/core/lifecycle.mjs';

test('features receive their declared phases in registry order', () => {
  const phases = new Map();
  const calls = [];
  registerLifecycle({ once: (k, fn) => phases.set(k, fn) }, [
    { init: () => calls.push('a:init'), ready: () => calls.push('a:ready') },
    { ready: () => calls.push('b:ready') }
  ]);
  assert.deepEqual(calls, []);
  phases.get('init')(); phases.get('ready')();
  assert.deepEqual(calls, ['a:init', 'a:ready', 'b:ready']);
});

test('manifest entry boots the feature registry', async (t) => {
  const url = new URL('../module.json', import.meta.url);
  const manifest = JSON.parse(await readFile(url, 'utf8'));
  const phases = [];
  globalThis.Hooks = { on() {}, once(phase, callback) { phases.push(phase); callback(); } };
  globalThis.game = { settings: { register() {} } };
  t.after(() => { delete globalThis.Hooks; delete globalThis.game; });
  for (const entry of manifest.esmodules) await import(new URL(entry, url));
  assert.deepEqual(phases, ['init', 'ready']);
});
