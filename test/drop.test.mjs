import test from 'node:test';
import assert from 'node:assert/strict';
import { addDaysStr, createDemoState, localDateStr, normalizeState } from '../shared/model.js';
import { applyNodeDrop } from '../shared/drop.js';

const NOW = new Date(2026, 11, 15, 12, 0);
const TODAY = localDateStr(NOW);

function fixture() {
  const state = createDemoState(NOW);
  const byTitle = (part) => state.nodes.find((node) => node.title.includes(part));
  return {
    state,
    root: byTitle('欢迎来到枝线'),
    experience: byTitle('体验时间树'),
    fork: byTitle('试试从节点分叉'),
    branchA: byTitle('分支 A'),
    branchB: byTitle('分支 B'),
    makeMine: byTitle('把示例改成'),
    growth: byTitle('长期目标'),
  };
}

function ids() {
  let n = 0;
  return () => `copy_${++n}`;
}

test('move single node changes only its date', () => {
  const { state, experience, fork } = fixture();
  const targetDate = addDaysStr(TODAY, 4);
  const result = applyNodeDrop(
    state,
    { mode: 'move', anchorId: experience.id, sourceIds: [experience.id], date: targetDate, deltaDays: 4, targetId: null },
    { now: NOW },
  );
  const moved = result.state.nodes.find((n) => n.id === experience.id);
  assert.equal(moved.date, targetDate);
  assert.equal(moved.parentId, experience.parentId);
  assert.equal(result.targetId, null);
  assert.deepEqual(result.movedIds, [experience.id]);
  assert.equal(result.state.nodes.find((n) => n.id === fork.id).date, fork.date);
  assert.equal(result.state.nodes.length, state.nodes.length);
});

test('dropping a single node on a valid other node re-parents and adopts its date', () => {
  const { state, makeMine, experience } = fixture();
  const result = applyNodeDrop(
    state,
    { mode: 'move', anchorId: makeMine.id, sourceIds: [makeMine.id], date: '2099-01-01', deltaDays: 0, targetId: experience.id },
    { now: NOW },
  );
  const moved = result.state.nodes.find((n) => n.id === makeMine.id);
  assert.equal(moved.parentId, experience.id);
  assert.equal(moved.date, experience.date);
  assert.equal(result.targetId, experience.id);
  const normalized = normalizeState(result.state, { now: NOW });
  assert.equal(normalized.nodes.find((n) => n.id === makeMine.id).parentId, experience.id);
});

test('move refuses self-parent and descendant targets, leaving the tree acyclic', () => {
  const { state, root, fork } = fixture();
  const date = addDaysStr(TODAY, 2);
  const self = applyNodeDrop(
    state,
    { mode: 'move', anchorId: root.id, sourceIds: [root.id], date, targetId: root.id },
    { now: NOW },
  );
  assert.equal(self.state.nodes.find((n) => n.id === root.id).parentId, null);
  assert.equal(self.targetId, null);

  const descendant = applyNodeDrop(
    state,
    { mode: 'move', anchorId: root.id, sourceIds: [root.id], date, targetId: fork.id },
    { now: NOW },
  );
  const movedRoot = descendant.state.nodes.find((n) => n.id === root.id);
  assert.equal(movedRoot.parentId, null);
  assert.equal(descendant.targetId, null);
  assert.equal(descendant.state.nodes.find((n) => n.id === fork.id).parentId, root.id);
  assert.doesNotThrow(() => normalizeState(descendant.state, { now: NOW }));
});

test('group move shifts every selected date by the same delta and keeps parents', () => {
  const { state, branchA, branchB } = fixture();
  const delta = -2;
  const result = applyNodeDrop(
    state,
    {
      mode: 'move',
      anchorId: branchA.id,
      sourceIds: [branchA.id, branchB.id],
      date: addDaysStr(branchA.date, delta),
      deltaDays: delta,
      targetId: null,
    },
    { now: NOW },
  );
  for (const original of [branchA, branchB]) {
    const moved = result.state.nodes.find((n) => n.id === original.id);
    assert.equal(moved.date, addDaysStr(original.date, delta));
    assert.equal(moved.parentId, original.parentId);
  }
  assert.deepEqual(result.movedIds.sort(), [branchA.id, branchB.id].sort());
  assert.equal(result.state.nodes.length, state.nodes.length);
});

test('group move ignores target re-parenting', () => {
  const { state, branchA, branchB, experience } = fixture();
  const result = applyNodeDrop(
    state,
    {
      mode: 'move',
      anchorId: branchA.id,
      sourceIds: [branchA.id, branchB.id],
      date: addDaysStr(branchA.date, 1),
      deltaDays: 1,
      targetId: experience.id,
    },
    { now: NOW },
  );
  assert.equal(result.targetId, null);
  assert.equal(result.state.nodes.find((n) => n.id === branchA.id).parentId, branchA.parentId);
  assert.equal(result.state.nodes.find((n) => n.id === branchB.id).parentId, branchB.parentId);
});

test('ctrl-drag copy keeps the original, appends suffix and creates a new sibling', () => {
  const { state, makeMine } = fixture();
  makeMine.todoId = 'todo-linked';
  const originalNode = state.nodes.find((n) => n.id === makeMine.id);
  originalNode.todoId = 'todo-linked';
  const date = addDaysStr(makeMine.date, 3);
  const result = applyNodeDrop(
    state,
    { mode: 'copy', anchorId: makeMine.id, sourceIds: [makeMine.id], date, deltaDays: 3, targetId: null },
    { now: NOW, copySuffix: '（副本）', makeNodeId: ids() },
  );
  assert.equal(result.createdIds.length, 1);
  const copy = result.state.nodes.find((n) => n.id === result.createdIds[0]);
  const original = result.state.nodes.find((n) => n.id === makeMine.id);
  assert.equal(copy.title, `${makeMine.title}（副本）`);
  assert.equal(copy.parentId, makeMine.parentId);
  assert.equal(copy.date, date);
  assert.equal(copy.status, makeMine.status);
  assert.deepEqual(copy.tags, makeMine.tags);
  assert.equal(original.date, makeMine.date);
  assert.equal(copy.todoId, null, 'a copied block must not share the original todo link');
  assert.equal(original.todoId, 'todo-linked');
  assert.equal(result.state.nodes.length, state.nodes.length + 1);
  assert.equal(copy.order, Math.max(...state.nodes.filter((n) => n.planId === makeMine.planId).map((n) => n.order)) + 1);
});

test('ctrl-drag copy dropped on the original becomes its child branch', () => {
  const { state, experience } = fixture();
  const result = applyNodeDrop(
    state,
    { mode: 'copy', anchorId: experience.id, sourceIds: [experience.id], date: experience.date, deltaDays: 0, targetId: experience.id },
    { now: NOW, copySuffix: ' (copy)', makeNodeId: ids() },
  );
  const copy = result.state.nodes.find((n) => n.id === result.createdIds[0]);
  const original = result.state.nodes.find((n) => n.id === experience.id);
  assert.equal(copy.parentId, experience.id);
  assert.equal(copy.date, experience.date);
  assert.equal(original.parentId, experience.parentId);
  assert.equal(result.targetId, experience.id);
});

test('copy may attach to a descendant because the copy is a fresh leaf', () => {
  const { state, root, fork } = fixture();
  const result = applyNodeDrop(
    state,
    { mode: 'copy', anchorId: root.id, sourceIds: [root.id], date: root.date, deltaDays: 0, targetId: fork.id },
    { now: NOW, copySuffix: '（副本）', makeNodeId: ids() },
  );
  const copy = result.state.nodes.find((n) => n.id === result.createdIds[0]);
  assert.equal(copy.parentId, fork.id);
  assert.equal(result.state.nodes.find((n) => n.id === root.id).parentId, null);
  const normalized = normalizeState(result.state, { now: NOW });
  assert.equal(normalized.nodes.find((n) => n.id === copy.id).parentId, fork.id);
});

test('group copy preserves internal parent links and shifts dates together', () => {
  const { state, fork, branchA } = fixture();
  const delta = 2;
  const result = applyNodeDrop(
    state,
    {
      mode: 'copy',
      anchorId: fork.id,
      sourceIds: [fork.id, branchA.id],
      date: addDaysStr(fork.date, delta),
      deltaDays: delta,
      targetId: null,
    },
    { now: NOW, copySuffix: '（副本）', makeNodeId: ids() },
  );
  assert.equal(result.createdIds.length, 2);
  const [copyFork, copyBranch] = result.createdIds.map((id) => result.state.nodes.find((n) => n.id === id));
  assert.equal(copyFork.parentId, fork.parentId, 'external parent stays');
  assert.equal(copyBranch.parentId, copyFork.id, 'internal parent is remapped to the copy');
  assert.equal(copyFork.date, addDaysStr(fork.date, delta));
  assert.equal(copyBranch.date, addDaysStr(branchA.date, delta));
  assert.match(copyFork.title, /副本/);
  assert.match(copyBranch.title, /副本/);
  assert.equal(result.state.nodes.find((n) => n.id === fork.id).parentId, fork.parentId);
  assert.equal(result.state.nodes.find((n) => n.id === branchA.id).parentId, fork.id);
  assert.equal(result.state.nodes.length, state.nodes.length + 2);
});

test('group copy ignores a target and keeps external parents', () => {
  const { state, branchA, branchB, experience } = fixture();
  const result = applyNodeDrop(
    state,
    {
      mode: 'copy',
      anchorId: branchA.id,
      sourceIds: [branchA.id, branchB.id],
      date: addDaysStr(branchA.date, 1),
      deltaDays: 1,
      targetId: experience.id,
    },
    { now: NOW, copySuffix: '（副本）', makeNodeId: ids() },
  );
  assert.equal(result.targetId, null);
  const copies = result.createdIds.map((id) => result.state.nodes.find((n) => n.id === id));
  assert.equal(copies.length, 2);
  assert.ok(copies.every((copy) => copy.parentId !== experience.id));
  assert.deepEqual(copies.map((copy) => copy.parentId).sort(), [branchA.parentId, branchB.parentId].sort());
});

test('copy suffix respects the title length limit', () => {
  const { state, makeMine } = fixture();
  const longState = {
    ...state,
    nodes: state.nodes.map((n) => (n.id === makeMine.id ? { ...n, title: '长'.repeat(160) } : n)),
  };
  const result = applyNodeDrop(
    longState,
    { mode: 'copy', anchorId: makeMine.id, sourceIds: [makeMine.id], date: makeMine.date, targetId: null },
    { now: NOW, copySuffix: '（副本）', makeNodeId: ids() },
  );
  const copy = result.state.nodes.find((n) => n.id === result.createdIds[0]);
  assert.ok(copy.title.length <= 160);
  assert.ok(copy.title.endsWith('（副本）'));
});

test('free move pins the dragged node at its fractional canvas position and pins peers', () => {
  const { state, makeMine, experience } = fixture();
  const result = applyNodeDrop(
    state,
    {
      mode: 'move',
      anchorId: makeMine.id,
      sourceIds: [makeMine.id],
      date: TODAY,
      posX: 0.3,
      posY: 2.4,
      sourceRows: { [makeMine.id]: 0 },
      pinAll: [
        { id: makeMine.id, row: 0, posX: 0 },
        { id: experience.id, row: 2, posX: 0 },
      ],
      targetId: null,
    },
    { now: NOW },
  );
  const moved = result.state.nodes.find((n) => n.id === makeMine.id);
  const peer = result.state.nodes.find((n) => n.id === experience.id);
  assert.equal(moved.date, TODAY);
  assert.equal(moved.posX, 0.3);
  assert.equal(moved.posY, 2.4);
  assert.equal(moved.parentId, makeMine.parentId);
  assert.equal(peer.posY, 2, 'other visible nodes keep their current row');
});

test('free group move keeps relative date and row offsets', () => {
  const { state, branchA, branchB } = fixture();
  const result = applyNodeDrop(
    state,
    {
      mode: 'move',
      anchorId: branchA.id,
      sourceIds: [branchA.id, branchB.id],
      date: addDaysStr(branchA.date, 1),
      posX: 0.25,
      posY: 2,
      sourceRows: { [branchA.id]: 1.25, [branchB.id]: 2.5 },
      targetId: null,
    },
    { now: NOW },
  );
  const a = result.state.nodes.find((n) => n.id === branchA.id);
  const b = result.state.nodes.find((n) => n.id === branchB.id);
  assert.equal(a.date, addDaysStr(branchA.date, 1));
  assert.equal(a.posX, 0.25);
  assert.equal(a.posY, 2);
  assert.equal(b.date, addDaysStr(branchB.date, 1));
  assert.ok(Math.abs(b.posX - 0.25) < 1e-9);
  assert.ok(Math.abs(b.posY - 3.25) < 1e-9);
  assert.equal(b.parentId, branchB.parentId);
});

test('free copy keeps relative row offset and never shares a todo link', () => {
  const { state, makeMine } = fixture();
  const original = state.nodes.find((n) => n.id === makeMine.id);
  original.todoId = 'todo-x';
  const result = applyNodeDrop(
    state,
    {
      mode: 'copy',
      anchorId: makeMine.id,
      sourceIds: [makeMine.id],
      date: makeMine.date,
      posX: 0.15,
      posY: 3.5,
      sourceRows: { [makeMine.id]: 2.75 },
      targetId: null,
    },
    { now: NOW, copySuffix: '（副本）', makeNodeId: ids() },
  );
  const copy = result.state.nodes.find((n) => n.id === result.createdIds[0]);
  assert.equal(copy.date, makeMine.date);
  assert.ok(Math.abs(copy.posX - 0.15) < 1e-9);
  assert.equal(copy.posY, 3.5);
  assert.equal(copy.todoId, null);
  assert.equal(result.state.nodes.find((n) => n.id === makeMine.id).todoId, 'todo-x');
});
