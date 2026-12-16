/**
 * 枝线 · BRANCHLINE — shared data contract.
 *
 * Pure ESM, no Node or browser globals at import time: the Host store and the
 * bundled Client both import this file. Keeping normalisation in one place is
 * what makes the JSON on disk safe to hand-edit or restore from a backup.
 */

export const SCHEMA_VERSION = 1;

export const PLAN_COLORS = ['cyan', 'lime', 'violet', 'amber', 'rose', 'sky'];
export const STATUSES = ['planned', 'active', 'done', 'paused'];
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

export const LIMITS = {
  plans: 100,
  nodes: 3000,
  title: 160,
  description: 800,
  note: 6000,
  branchLabel: 60,
  tags: 12,
  tagLength: 28,
  estimate: 100000,
  idLength: 96,
};

export class ModelError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ModelError';
    this.code = code;
  }
}

/* ------------------------------------------------------------------ ids */

export function makeId(prefix = 'id') {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${prefix}_${cryptoApi.randomUUID().replaceAll('-', '').slice(0, 10)}`;
  }
  const random = Math.random().toString(36).slice(2, 10);
  const clock = Date.now().toString(36).slice(-4);
  return `${prefix}_${random}${clock}`;
}

/* ----------------------------------------------------------------- dates */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function pad2(value) {
  return String(value).padStart(2, '0');
}

/** Local calendar date, never UTC-shifted. */
export function localDateStr(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function localTimeStr(date = new Date()) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function parseDateStr(value) {
  if (typeof value !== 'string') return null;
  const match = DATE_RE.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

export function isValidDateStr(value) {
  return parseDateStr(value) !== null;
}

export function addDaysStr(value, delta) {
  const date = parseDateStr(value) ?? new Date();
  date.setDate(date.getDate() + Number(delta || 0));
  return localDateStr(date);
}

/** Whole-day difference: b - a. UTC arithmetic avoids daylight-saving drift. */
export function diffDays(a, b) {
  const da = parseDateStr(a);
  const db = parseDateStr(b);
  if (!da || !db) return 0;
  const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((ub - ua) / 86400000);
}

export function weekdayIndex(value) {
  const date = parseDateStr(value) ?? new Date();
  return date.getDay();
}

/* ------------------------------------------------------------- normalise */

function cleanSingleLine(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanMultiline(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n?/g, '\n').trim().slice(0, max);
}

function isoOr(value, fallback) {
  if (typeof value === 'string') {
    const time = new Date(value).getTime();
    if (Number.isFinite(time)) return new Date(time).toISOString();
  }
  return fallback;
}

function intOr(value, fallback, min, max) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function normalizeId(value, prefix, index) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text !== '' && text.length <= LIMITS.idLength && /^[A-Za-z0-9_.:-]+$/.test(text)) return text;
  return `${prefix}_auto_${index + 1}`;
}

export function normalizeColor(value, fallback = 'cyan') {
  return PLAN_COLORS.includes(value) ? value : fallback;
}

export function normalizeTags(value) {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,，]/) : [];
  const tags = [];
  const seen = new Set();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const tag = entry.trim().replace(/^#+/, '').slice(0, LIMITS.tagLength);
    if (tag === '') continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= LIMITS.tags) break;
  }
  return tags;
}

/** Horizontal visual nudge from the nearest day column, in days [-0.5, 0.5]. */
function asPosX(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(0.5, Math.max(-0.5, n)) : 0;
}

/** Manual fractional lane row; null keeps a node on the automatic lane packer. */
function asPosY(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(500, Math.max(0, n));
}

function normalizeTime(value) {
  if (typeof value !== 'string') return '';
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return '';
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return '';
  return `${pad2(hour)}:${pad2(minute)}`;
}

export function blankState(now = new Date()) {
  const stamp = now.toISOString();
  return {
    version: SCHEMA_VERSION,
    revision: 0,
    updatedAt: stamp,
    settings: { demoPlanId: null },
    plans: [],
    nodes: [],
  };
}

/**
 * Coerce any JSON-shaped value into a valid board. Unknown fields are dropped;
 * broken references are repaired instead of making the board unreadable.
 */
export function normalizeState(raw, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const stamp = now.toISOString();
  const base = blankState(now);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return base;

  const plans = [];
  const planIds = new Set();
  const rawPlans = Array.isArray(raw.plans) ? raw.plans.slice(0, LIMITS.plans) : [];
  rawPlans.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    let id = normalizeId(entry.id, 'p', index);
    if (planIds.has(id)) id = `${id}_${index + 1}`;
    planIds.add(id);
    const createdAt = isoOr(entry.createdAt, stamp);
    plans.push({
      id,
      title: cleanSingleLine(entry.title, LIMITS.title) || `未命名计划 ${plans.length + 1}`,
      description: cleanMultiline(entry.description, LIMITS.description),
      color: normalizeColor(entry.color, PLAN_COLORS[index % PLAN_COLORS.length]),
      isDemo: entry.isDemo === true,
      createdAt,
      updatedAt: isoOr(entry.updatedAt, createdAt),
    });
  });

  const nodes = [];
  const nodeIds = new Set();
  const rawNodes = Array.isArray(raw.nodes) ? raw.nodes.slice(0, LIMITS.nodes) : [];
  rawNodes.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    if (!planIds.has(entry.planId)) return;
    let id = normalizeId(entry.id, 'n', index);
    if (nodeIds.has(id)) id = `${id}_${index + 1}`;
    nodeIds.add(id);
    const createdAt = isoOr(entry.createdAt, stamp);
    const updatedAt = isoOr(entry.updatedAt, createdAt);
    let status = STATUSES.includes(entry.status) ? entry.status : 'planned';
    let progress = intOr(entry.progress, status === 'done' ? 100 : 0, 0, 100);
    if (status === 'done') progress = 100;
    if (status !== 'done' && progress >= 100) status = 'done';
    const date = isValidDateStr(entry.date) ? entry.date : localDateStr(now);
    const parentId =
      typeof entry.parentId === 'string' && entry.parentId !== '' ? entry.parentId : null;
    nodes.push({
      id,
      planId: entry.planId,
      parentId,
      title: cleanSingleLine(entry.title, LIMITS.title) || '未命名节点',
      date,
      time: normalizeTime(entry.time),
      status,
      priority: PRIORITIES.includes(entry.priority) ? entry.priority : 'normal',
      progress,
      estimate: intOr(entry.estimate, 0, 0, LIMITS.estimate),
      branchLabel: cleanSingleLine(entry.branchLabel, LIMITS.branchLabel),
      tags: normalizeTags(entry.tags),
      note: cleanMultiline(entry.note, LIMITS.note),
      todoId:
        typeof entry.todoId === 'string' && entry.todoId.trim() !== ''
          ? entry.todoId.trim().slice(0, LIMITS.idLength)
          : null,
      posX: asPosX(entry.posX),
      posY: asPosY(entry.posY),
      order: intOr(entry.order, index, 0, 1000000),
      createdAt,
      updatedAt,
      completedAt: status === 'done' ? isoOr(entry.completedAt, updatedAt) : null,
    });
  });

  // Repair parent links: same plan, existing target, no self-parent, no cycles.
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const node of nodes) {
    if (node.parentId === null) continue;
    const parent = byId.get(node.parentId);
    if (!parent || parent.id === node.id || parent.planId !== node.planId) {
      node.parentId = null;
      continue;
    }
    const seen = new Set([node.id]);
    let cursor = parent;
    let cyclic = false;
    while (cursor) {
      if (seen.has(cursor.id)) {
        cyclic = true;
        break;
      }
      seen.add(cursor.id);
      cursor = cursor.parentId ? byId.get(cursor.parentId) : null;
    }
    if (cyclic) node.parentId = null;
  }

  const demoPlanId =
    typeof raw.settings?.demoPlanId === 'string' && planIds.has(raw.settings.demoPlanId)
      ? raw.settings.demoPlanId
      : null;

  return {
    version: SCHEMA_VERSION,
    revision: intOr(raw.revision, 0, 0, Number.MAX_SAFE_INTEGER),
    updatedAt: isoOr(raw.updatedAt, stamp),
    settings: { demoPlanId },
    plans,
    nodes,
  };
}

/**
 * First-run sample: a small, clearly-labelled onboarding route that exercises
 * two roots, a three-way fork, a two-way fork, today's tasks and future nodes.
 */
export function createDemoState(now = new Date()) {
  const state = blankState(now);
  const stamp = now.toISOString();
  const today = localDateStr(now);
  const planId = makeId('p');
  const id = () => makeId('n');

  const ids = {
    root: id(),
    experience: id(),
    fork: id(),
    branchA: id(),
    branchB: id(),
    makeMine: id(),
    growth: id(),
    iter1: id(),
    iter2: id(),
    iter3: id(),
  };

  const node = (nodeId, title, date, extra = {}) => ({
    id: nodeId,
    planId,
    parentId: null,
    title,
    date,
    time: '',
    status: 'planned',
    priority: 'normal',
    progress: 0,
    estimate: 0,
    branchLabel: '',
    tags: [],
    note: '',
    order: state.nodes.length,
    createdAt: stamp,
    updatedAt: stamp,
    completedAt: null,
    ...extra,
  });

  state.plans.push({
    id: planId,
    title: '示例航线 · 枝线上手',
    description: '一条可以随手改的示例：两条主线、多个分叉、今天与未来的节点都在这里。不需要时直接删除。',
    color: 'cyan',
    isDemo: true,
    createdAt: stamp,
    updatedAt: stamp,
  });
  state.nodes.push(
    node(ids.root, '欢迎来到枝线', addDaysStr(today, -3), {
      status: 'done',
      progress: 100,
      completedAt: stamp,
      tags: ['上手'],
      note: '时间是一条线，计划可以分叉。每个节点都能继续长出新的分支。',
    }),
    node(ids.experience, '体验时间树：点开任意节点', today, {
      parentId: ids.root,
      status: 'done',
      progress: 100,
      completedAt: stamp,
      time: '09:00',
      tags: ['上手'],
      order: 1,
    }),
    node(ids.fork, '试试从节点分叉', today, {
      parentId: ids.root,
      status: 'active',
      progress: 60,
      time: '19:30',
      priority: 'high',
      tags: ['上手', '分支'],
      note: '点节点右下角的「＋ 分支」，就能给同一件事开出并行路线。',
      order: 2,
    }),
    node(ids.branchA, '分支 A · 规划本周重点', today, {
      parentId: ids.fork,
      time: '21:00',
      priority: 'high',
      branchLabel: '本周',
      order: 3,
    }),
    node(ids.branchB, '分支 B · 安排下周复盘', addDaysStr(today, 3), {
      parentId: ids.fork,
      branchLabel: '下周',
      order: 4,
    }),
    node(ids.makeMine, '把示例改成你的真实计划', addDaysStr(today, 1), {
      parentId: ids.root,
      priority: 'high',
      tags: ['上手'],
      order: 5,
    }),
    node(ids.growth, '长期目标 · 持续迭代', today, {
      status: 'active',
      progress: 25,
      priority: 'normal',
      tags: ['迭代'],
      note: '这是第二条主线。计划不必只有一条主路，长期目标可以并行生长。',
      order: 6,
    }),
    node(ids.iter1, '第一轮 · 核心时间树与今日计划', addDaysStr(today, 2), {
      parentId: ids.growth,
      order: 7,
    }),
    node(ids.iter2, '第二轮 · 模板、筛选与拖拽', addDaysStr(today, 7), {
      parentId: ids.growth,
      order: 8,
    }),
    node(ids.iter3, '第三轮 · Agent 协同与自动排程', addDaysStr(today, 14), {
      parentId: ids.growth,
      order: 9,
    }),
  );
  state.settings.demoPlanId = planId;
  return normalizeState(state, { now });
}

/** Descendants of one or more nodes, excluding the seeds themselves. */
export function collectDescendantIds(nodes, seedIds) {
  const children = new Map();
  for (const node of nodes) {
    if (!node.parentId) continue;
    if (!children.has(node.parentId)) children.set(node.parentId, []);
    children.get(node.parentId).push(node.id);
  }
  const result = new Set();
  const queue = [...seedIds];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const child of children.get(current) ?? []) {
      if (result.has(child)) continue;
      result.add(child);
      queue.push(child);
    }
  }
  return result;
}
