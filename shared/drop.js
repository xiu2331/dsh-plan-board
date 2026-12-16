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
  parseDateStr,
} from './model.js';

const DAY_MS = 86400000;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function dateOrdinal(value) {
  const date = parseDateStr(value);
  if (!date) return 0;
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

function dateFromOrdinal(ordinal) {
  const date = new Date(Math.round(ordinal) * DAY_MS);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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
  const freePlace = Number.isFinite(payload.posX) && Number.isFinite(payload.posY);
  const targetPosX = freePlace ? clamp(payload.posX, -0.5, 0.5) : 0;
  const targetPosY = freePlace ? clamp(payload.posY, 0, 500) : null;
  const sourceRows =
    payload.sourceRows && typeof payload.sourceRows === 'object' ? payload.sourceRows : null;
  const pinEntries = freePlace && Array.isArray(payload.pinAll)
    ? new Map(
        payload.pinAll
          .filter((entry) => entry && typeof entry.id === 'string' && Number.isFinite(entry.row))
          .map((entry) => [entry.id, entry]),
      )
    : null;

  function sourceRow(id) {
    if (!sourceRows) return null;
    const value = sourceRows[id];
    return Number.isFinite(value) ? value : null;
  }

  function pinIfNeeded(node) {
    if (!pinEntries || node.planId !== anchor.planId || Number.isFinite(node.posY)) return node;
    const entry = pinEntries.get(node.id);
    if (!entry) return node;
    return {
      ...node,
      posX: Number.isFinite(node.posX) ? node.posX : 0,
      posY: clamp(entry.row, 0, 500),
    };
  }

  if (mode === 'move') {
    let target = null;
    if (sourceNodes.length === 1 && requestedTarget && requestedTarget.id !== anchor.id) {
      const descendants = collectDescendantIds(state.nodes, [anchor.id]);
      if (!descendants.has(requestedTarget.id)) target = requestedTarget;
    }

    let updatedNodes;
    if (freePlace) {
      const anchorOldOrdinal = dateOrdinal(anchor.date) + (Number.isFinite(anchor.posX) ? anchor.posX : 0);
      const anchorFinalOrdinal = dateOrdinal(payload.date) + targetPosX;
      const deltaOrdinal = anchorFinalOrdinal - anchorOldOrdinal;
      const oldAnchorRow = sourceRow(anchor.id) ?? (Number.isFinite(anchor.posY) ? anchor.posY : 0);
      const deltaRows = targetPosY - oldAnchorRow;
      updatedNodes = state.nodes.map((node) => {
        let next = pinIfNeeded(node);
        if (!sourceSet.has(node.id)) return next;
        if (node.id === anchor.id) {
          return {
            ...next,
            date: payload.date,
            posX: targetPosX,
            posY: targetPosY,
            parentId: target ? target.id : node.parentId,
            updatedAt: stamp,
          };
        }
        const oldOrdinal = dateOrdinal(node.date) + (Number.isFinite(node.posX) ? node.posX : 0);
        const newOrdinal = oldOrdinal + deltaOrdinal;
        const dayOrdinal = Math.round(newOrdinal);
        const oldRow = sourceRow(node.id) ?? (Number.isFinite(node.posY) ? node.posY : oldAnchorRow);
        return {
          ...next,
          date: dateFromOrdinal(dayOrdinal),
          posX: clamp(newOrdinal - dayOrdinal, -0.5, 0.5),
          posY: clamp(oldRow + deltaRows, 0, 500),
          updatedAt: stamp,
        };
      });
    } else if (sourceNodes.length === 1) {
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
  let copyAnchorDeltaOrdinal = 0;
  let copyAnchorDeltaRows = 0;
  if (freePlace) {
    const anchorOldOrdinal = dateOrdinal(anchor.date) + (Number.isFinite(anchor.posX) ? anchor.posX : 0);
    const anchorFinalOrdinal = dateOrdinal(payload.date) + targetPosX;
    copyAnchorDeltaOrdinal = anchorFinalOrdinal - anchorOldOrdinal;
    const oldAnchorRow = sourceRow(anchor.id) ?? (Number.isFinite(anchor.posY) ? anchor.posY : 0);
    copyAnchorDeltaRows = targetPosY - oldAnchorRow;
  }
  const baseNodes = freePlace ? state.nodes.map(pinIfNeeded) : state.nodes;
  const copies = sourceNodes.map((node, index) => {
    const parentId = idMap.get(node.parentId) ?? node.parentId;
    const nextParentId = singleTarget ? singleTarget.id : parentId;
    const date = singleTarget ? singleTarget.date : addDaysStr(node.date, deltaDays);
    let posX = node.posX ?? 0;
    let posY = node.posY ?? null;
    let finalDate = date;
    if (freePlace) {
      const oldOrdinal = dateOrdinal(node.date) + (Number.isFinite(node.posX) ? node.posX : 0);
      const newOrdinal = oldOrdinal + copyAnchorDeltaOrdinal;
      const dayOrdinal = Math.round(newOrdinal);
      finalDate = dateFromOrdinal(dayOrdinal);
      posX = clamp(newOrdinal - dayOrdinal, -0.5, 0.5);
      const oldRow = sourceRow(node.id) ?? (Number.isFinite(node.posY) ? node.posY : 0);
      posY = clamp(oldRow + copyAnchorDeltaRows, 0, 500);
    }
    return {
      ...node,
      id: idMap.get(node.id),
      parentId: nextParentId,
      title: appendCopySuffix(node.title, copySuffix),
      date: finalDate,
      posX,
      posY,
      todoId: null,
      order: maxOrder + 1 + index,
      createdAt: stamp,
      updatedAt: stamp,
    };
  });
  return {
    state: { ...state, nodes: [...baseNodes, ...copies] },
    mode,
    createdIds: copies.map((node) => node.id),
    movedIds: [],
    targetId: singleTarget ? singleTarget.id : null,
    deltaDays,
  };
}
