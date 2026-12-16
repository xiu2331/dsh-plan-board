/**
 * Pure drag/drop reducer shared by the Client and unit tests.
 *
 * Modes:
 *  - move, single node: reschedule; if `targetId` is a valid other node in the
 *    same plan, re-parent under it and adopt its date.
 *  - move, multiple selected nodes: shift every selected node's date by the
 *    same day delta; parent links stay untouched.
 *  - copy, single node: create a duplicate at the drop date, optionally under
 *    the target node (the original node itself is a valid target: it becomes a
 *    child branch). The original is never changed.
 *  - copy, multiple selected nodes: duplicate the selected set, preserving
 *    parent links that are internal to the set and shifting dates together.
 */

import {
  LIMITS,
  ModelError,
  addDaysStr,
  collectDescendantIds,
  diffDays,
  isValidDateStr,
  makeId,
} from './model.js';

function appendCopySuffix(title, suffix) {
  if (!suffix) return title;
  const room = Math.max(1, LIMITS.title - suffix.length);
  return `${title.slice(0, room)}${suffix}`;
}

export function applyNodeDrop(state, payload, options = {}) {
  if (!state || !payload || typeof payload !== 'object') {
    throw new ModelError('invalid-drop', '拖拽数据无效');
  }
  const now = options.now instanceof Date ? options.now : new Date();
  const stamp = now.toISOString();
  const makeNodeId = typeof options.makeNodeId === 'function' ? options.makeNodeId : () => makeId('n');
  const copySuffix = typeof options.copySuffix === 'string' ? options.copySuffix : '（副本）';
  const mode = payload.mode === 'copy' ? 'copy' : 'move';

  const anchor = state.nodes.find((node) => node.id === payload.anchorId);
  if (!anchor) throw new ModelError('missing-node', '找不到被拖动的节点');

  const requestedIds = Array.isArray(payload.sourceIds) ? payload.sourceIds : [];
  const sourceSet = new Set([anchor.id]);
  for (const id of requestedIds) {
    if (typeof id === 'string' && state.nodes.some((node) => node.id === id && node.planId === anchor.planId)) {
      sourceSet.add(id);
    }
  }
  const sourceNodes = state.nodes.filter((node) => sourceSet.has(node.id));
  const deltaDays = Number.isFinite(payload.deltaDays)
    ? Math.round(payload.deltaDays)
    : diffDays(anchor.date, payload.date);
  const fallbackDate = isValidDateStr(payload.date) ? payload.date : anchor.date;

  const requestedTarget = typeof payload.targetId === 'string' && payload.targetId !== ''
    ? state.nodes.find((node) => node.id === payload.targetId && node.planId === anchor.planId)
    : null;

  if (mode === 'move') {
    let target = null;
    if (sourceNodes.length === 1 && requestedTarget && requestedTarget.id !== anchor.id) {
      const descendants = collectDescendantIds(state.nodes, [anchor.id]);
      if (!descendants.has(requestedTarget.id)) target = requestedTarget;
    }

    let updatedNodes;
    if (sourceNodes.length === 1) {
      const date = target ? target.date : fallbackDate;
      const parentId = target ? target.id : anchor.parentId;
      updatedNodes = state.nodes.map((node) =>
        node.id === anchor.id ? { ...node, date, parentId, updatedAt: stamp } : node,
      );
    } else {
      updatedNodes = state.nodes.map((node) =>
        sourceSet.has(node.id) ? { ...node, date: addDaysStr(node.date, deltaDays), updatedAt: stamp } : node,
      );
    }
    return {
      state: { ...state, nodes: updatedNodes },
      mode,
      createdIds: [],
      movedIds: sourceNodes.map((node) => node.id),
      targetId: target ? target.id : null,
      deltaDays: target ? diffDays(anchor.date, target.date) : deltaDays,
    };
  }

  // Copy mode. The target is only meaningful for a single copied node.
  const singleTarget = sourceNodes.length === 1 && requestedTarget ? requestedTarget : null;
  const idMap = new Map(sourceNodes.map((node) => [node.id, makeNodeId()]));
  let maxOrder = -1;
  for (const node of state.nodes) {
    if (node.planId === anchor.planId && node.order > maxOrder) maxOrder = node.order;
  }
  const copies = sourceNodes.map((node, index) => {
    const parentId = idMap.get(node.parentId) ?? node.parentId;
    const nextParentId = singleTarget ? singleTarget.id : parentId;
    const date = singleTarget ? singleTarget.date : addDaysStr(node.date, deltaDays);
    return {
      ...node,
      id: idMap.get(node.id),
      parentId: nextParentId,
      title: appendCopySuffix(node.title, copySuffix),
      date,
      todoId: null,
      order: maxOrder + 1 + index,
      createdAt: stamp,
      updatedAt: stamp,
    };
  });
  return {
    state: { ...state, nodes: [...state.nodes, ...copies] },
    mode,
    createdIds: copies.map((node) => node.id),
    movedIds: [],
    targetId: singleTarget ? singleTarget.id : null,
    deltaDays,
  };
}
