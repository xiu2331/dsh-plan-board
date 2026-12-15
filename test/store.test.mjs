import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, StoreError } from '../lib/store.js';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-plan-board-test-'));
}

test('store seeds once, saves atomically and reloads the same revision', () => {
  const dir = tempDir();
  try {
    const now = () => new Date(2026, 11, 15, 12, 0);
    const store = createStore({ dir, seedDemo: true, now });
    const initial = store.snapshot();
    assert.equal(initial.revision, 0);
    assert.equal(initial.state.nodes.length, 10);
    assert.ok(fs.existsSync(path.join(dir, 'board.json')));

    const changed = structuredClone(initial.state);
    changed.plans[0].title = '改过的标题';
    changed.nodes[0].status = 'active';
    changed.nodes[0].progress = 25;
    const saved = store.saveState(changed, 0);
    assert.equal(saved.revision, 1);
    assert.equal(saved.state.plans[0].title, '改过的标题');
    assert.equal(saved.state.nodes[0].progress, 25);

    const reopened = createStore({ dir, seedDemo: false, now });
    const snapshot = reopened.snapshot();
    assert.equal(snapshot.revision, 1);
    assert.equal(snapshot.state.plans[0].title, '改过的标题');
    assert.equal(snapshot.state.nodes.length, 10);
    assert.deepEqual(
      fs.readdirSync(dir).filter((name) => name.includes('.tmp-')),
      [],
      'no temp file is left behind',
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('stale revision raises conflict with the current snapshot', () => {
  const dir = tempDir();
  try {
    const store = createStore({ dir, seedDemo: false });
    const state = store.snapshot().state;
    store.saveState(state, 0);
    assert.throws(
      () => store.saveState(state, 0),
      (error) => {
        assert.ok(error instanceof StoreError);
        assert.equal(error.code, 'conflict');
        assert.equal(error.current.revision, 1);
        return true;
      },
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('corrupt JSON is backed up and never crashes activation', () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, 'board.json'), '{not valid json', 'utf8');
    const store = createStore({ dir, seedDemo: false });
    assert.equal(store.snapshot().state.plans.length, 0);
    assert.equal(
      fs.readdirSync(dir).filter((name) => name.startsWith('board.json.corrupt-')).length,
      1,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
