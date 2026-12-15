/**
 * Single-file, zero-dependency board store.
 *
 * The file is the user's data: `data/board.json` under the project by default.
 * Writes go through a same-directory temp file + rename so a crash cannot leave
 * half a JSON document behind. A corrupt file is copied aside, never deleted.
 */

import fs from 'node:fs';
import path from 'node:path';
import { blankState, createDemoState, normalizeState } from '../shared/model.js';

export class StoreError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'StoreError';
    this.code = code;
    Object.assign(this, extra);
  }
}

export function createStore(options = {}) {
  const dir = path.resolve(options.dir);
  const file = path.join(dir, 'board.json');
  const now = typeof options.now === 'function' ? options.now : () => new Date();
  const seedDemo = options.seedDemo !== false;
  fs.mkdirSync(dir, { recursive: true });

  let state;
  let fresh = false;

  if (fs.existsSync(file)) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      state = normalizeState(raw, { now: now() });
    } catch (error) {
      const backup = `${file}.corrupt-${Date.now()}`;
      try {
        fs.copyFileSync(file, backup);
      } catch {
        /* a failed backup must not take the panel down */
      }
      state = seedDemo ? createDemoState(now()) : blankState(now());
      fresh = true;
    }
  } else {
    state = seedDemo ? createDemoState(now()) : blankState(now());
    fresh = true;
  }

  function persist() {
    const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, file);
  }

  if (fresh) persist();

  function snapshot() {
    return {
      state: JSON.parse(JSON.stringify(state)),
      revision: state.revision,
      serverTime: now().toISOString(),
    };
  }

  function saveState(incoming, baseRevision) {
    if (!Number.isInteger(baseRevision) || baseRevision !== state.revision) {
      throw new StoreError('conflict', '看板已在别处更新，请先载入最新数据', {
        current: snapshot(),
      });
    }
    if (incoming === null || typeof incoming !== 'object' || Array.isArray(incoming)) {
      throw new StoreError('invalid-state', '提交的数据不是有效的看板');
    }
    const normalized = normalizeState(incoming, { now: now() });
    normalized.revision = state.revision + 1;
    normalized.updatedAt = now().toISOString();
    state = normalized;
    persist();
    return snapshot();
  }

  function info() {
    return {
      plugin: 'dsh-plan-board',
      dataFile: file,
      plans: state.plans.length,
      nodes: state.nodes.length,
      revision: state.revision,
      serverTime: now().toISOString(),
    };
  }

  return { file, snapshot, saveState, info };
}
