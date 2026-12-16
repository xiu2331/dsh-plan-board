import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysStr,
  collectDescendantIds,
  createDemoState,
  diffDays,
  localDateStr,
  normalizeState,
  normalizeTags,
} from '../shared/model.js';
import { filterNodes, layoutTimeline, NODE_W, ZOOM } from '../src/layout.js';

test('date helpers keep local calendar days stable', () => {
  const today = localDateStr(new Date(2026, 11, 15, 23, 59));
  assert.equal(today, '2026-12-15');
  assert.equal(addDaysStr(today, 3), '2026-12-18');
  assert.equal(addDaysStr(today, -20), '2026-11-25');
  assert.equal(diffDays('2026-12-15', '2026-12-18'), 3);
  assert.equal(diffDays('2026-12-18', '2026-12-15'), -3);
});

test('normalizeState repairs cycles, bad parents and malformed fields', () => {
  const raw = {
    plans: [{ id: 'p1', title: '  Plan   One ', color: 'nope' }],
    nodes: [
      { id: 'a', planId: 'p1', title: 'A', parentId: 'b', status: 'done', progress: 10, date: '2026-12-15' },
      { id: 'b', planId: 'p1', title: 'B', parentId: 'a', date: 'bad-date' },
      { id: 'c', planId: 'p1', title: 'C', parentId: 'missing', tags: ['x', '#x', ' y ', ''], time: '25:99' },
      { id: 'orphan', planId: 'nope', title: 'orphan' },
      { id: 'd', planId: 'p1', title: 'D', parentId: 'd' },
    ],
  };
  const state = normalizeState(raw, { now: new Date(2026, 11, 15) });
  assert.equal(state.plans.length, 1);
  assert.equal(state.plans[0].title, 'Plan One');
  assert.equal(state.plans[0].color, 'cyan');
  assert.equal(state.nodes.length, 4);
  const a = state.nodes.find((n) => n.id === 'a');
  const b = state.nodes.find((n) => n.id === 'b');
  const c = state.nodes.find((n) => n.id === 'c');
  const d = state.nodes.find((n) => n.id === 'd');
  assert.equal(a.status, 'done');
  assert.equal(a.progress, 100);
  assert.ok(a.parentId === null || b.parentId === null, 'the cycle must be broken');
  assert.ok(!(a.parentId === 'b' && b.parentId === 'a'));
  assert.equal(c.parentId, null, 'missing parent becomes a root');
  assert.deepEqual(c.tags, ['x', 'y']);
  assert.equal(c.time, '');
  assert.equal(c.date, '2026-12-15');
  assert.equal(d.parentId, null, 'self-parent is removed');
});

test('normalizeTags trims, dedupes and caps tags', () => {
  assert.deepEqual(normalizeTags('学习, 项目, 学习, #学习'), ['学习', '项目']);
  const many = Array.from({ length: 30 }, (_, i) => `tag${i}`).join(',');
  assert.equal(normalizeTags(many).length, 12);
});

test('normalizeState keeps a linked todoId and defaults missing links to null', () => {
  const state = normalizeState(
    {
      plans: [{ id: 'p1', title: 'Plan' }],
      nodes: [
        { id: 'a', planId: 'p1', title: 'A', todoId: '  todo-123  ', date: '2026-12-16' },
        { id: 'b', planId: 'p1', title: 'B', todoId: '', date: '2026-12-16' },
      ],
    },
    { now: new Date(2026, 11, 16) },
  );
  assert.equal(state.nodes.find((n) => n.id === 'a').todoId, 'todo-123');
  assert.equal(state.nodes.find((n) => n.id === 'b').todoId, null);
});

test('demo seed has two roots, three forks and a non-trivial fork', () => {
  const now = new Date(2026, 11, 15, 10, 0);
  const state = createDemoState(now);
  assert.equal(state.plans.length, 1);
  assert.equal(state.plans[0].isDemo, true);
  assert.equal(state.nodes.length, 10);
  assert.equal(new Set(state.nodes.map((n) => n.id)).size, 10);
  const roots = state.nodes.filter((n) => !n.parentId);
  assert.equal(roots.length, 2);
  const fork = state.nodes.find((n) => n.title === '试试从节点分叉');
  const children = state.nodes.filter((n) => n.parentId === fork.id);
  assert.equal(children.length, 2);
  const today = localDateStr(now);
  const todayNodes = state.nodes.filter((n) => n.date === today);
  assert.ok(todayNodes.length >= 3);
  assert.ok(todayNodes.some((n) => n.status === 'done'));
  assert.ok(todayNodes.some((n) => n.status === 'active'));
  const layout = layoutTimeline(state.nodes, { today, zoom: 'day' });
  assert.equal(layout.rootsCount, 2);
  assert.equal(layout.forkCount, 3);
  assert.ok(layout.laneCount < state.nodes.length, 'packing must reuse lanes');
  assert.ok(layout.laneCount <= 5, `expected compact lanes, got ${layout.laneCount}`);
  assert.equal(layout.edges.length, state.nodes.length - 2);
});

test('layout never overlaps two cards in the same lane', () => {
  const now = new Date(2026, 11, 15, 10, 0);
  const state = createDemoState(now);
  const today = localDateStr(now);
  for (const zoom of ['day', 'week', 'month']) {
    const layout = layoutTimeline(state.nodes, { today, zoom });
    const byLane = new Map();
    for (const item of layout.items) {
      if (!byLane.has(item.lane)) byLane.set(item.lane, []);
      byLane.get(item.lane).push(item);
    }
    for (const lane of byLane.values()) {
      lane.sort((a, b) => a.x - b.x);
      for (let i = 1; i < lane.length; i += 1) {
        const gap = lane[i].x - lane[i - 1].x;
        assert.ok(gap >= NODE_W, `${zoom}: gap ${gap} < card width`);
        assert.ok(gap >= ZOOM[zoom].dayWidth - 0.001);
      }
    }
  }
});

test('manual fractional positions are preserved and do not follow auto lanes', () => {
  const now = new Date(2026, 11, 15, 10, 0);
  const state = createDemoState(now);
  const today = localDateStr(now);
  const [a, b] = state.nodes;
  a.posX = 0.25;
  a.posY = 4.3;
  b.posX = -0.3;
  b.posY = 0.6;
  const layout = layoutTimeline(state.nodes, { today, zoom: 'day' });
  const ia = layout.byId.get(a.id);
  const ib = layout.byId.get(b.id);
  assert.equal(ia.isManual, true);
  assert.equal(ia.row, 4.3);
  assert.equal(ib.row, 0.6);
  assert.ok(Math.abs(ia.y - (layout.contentTop + 4.3 * layout.laneH)) < 1e-6);
  assert.ok(Math.abs(ia.x - (28 + diffDays(layout.startDate, a.date) * layout.dayWidth + layout.dayWidth / 2 + 0.25 * layout.dayWidth)) < 1e-6);
  assert.ok(Math.abs(ib.x - (28 + diffDays(layout.startDate, b.date) * layout.dayWidth + layout.dayWidth / 2 - 0.3 * layout.dayWidth)) < 1e-6);
  assert.ok(layout.totalH >= ia.y + 96);
});

test('search keeps ancestors, dims them and keeps branch colors stable', () => {
  const now = new Date(2026, 11, 15, 10, 0);
  const state = createDemoState(now);
  const today = localDateStr(now);
  const full = layoutTimeline(state.nodes, { today, zoom: 'day' });
  const filtered = layoutTimeline(state.nodes, { today, zoom: 'day', query: '复盘' });
  assert.equal(filtered.items.length, 3);
  assert.equal(filtered.direct.size, 1);
  const direct = filtered.items.find((item) => item.isDirect);
  assert.match(direct.title, /复盘/);
  assert.equal(filtered.items.filter((item) => !item.isDirect).length, 2);
  for (const item of filtered.items) {
    const original = full.items.find((entry) => entry.id === item.id);
    assert.equal(item.color, original.color, 'filtering must not repaint branches');
  }
  const statusOnly = filterNodes(state.nodes, '', 'done');
  assert.ok(statusOnly.direct.size > 0);
  assert.ok(statusOnly.keep.size >= statusOnly.direct.size);
});

test('collapsing hides descendants and reduces the canvas', () => {
  const now = new Date(2026, 11, 15, 10, 0);
  const state = createDemoState(now);
  const today = localDateStr(now);
  const fork = state.nodes.find((n) => n.title === '试试从节点分叉');
  const expanded = layoutTimeline(state.nodes, { today, zoom: 'day' });
  const collapsed = layoutTimeline(state.nodes, { today, zoom: 'day', collapsed: new Set([fork.id]) });
  assert.equal(collapsed.items.length, expanded.items.length - 2);
  assert.equal(collapsed.hiddenCounts.get(fork.id), 2);
  assert.ok(collapsed.totalH < expanded.totalH);
});

test('collectDescendantIds walks multiple levels', () => {
  const state = createDemoState(new Date(2026, 11, 15, 10, 0));
  const root = state.nodes.find((n) => n.title === '欢迎来到枝线');
  const ids = collectDescendantIds(state.nodes, [root.id]);
  assert.equal(ids.size, 5);
  assert.ok(!ids.has(root.id));
});
