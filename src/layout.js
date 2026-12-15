import {
  PLAN_COLORS,
  addDaysStr,
  collectDescendantIds,
  diffDays,
  localDateStr,
  parseDateStr,
} from '../shared/model.js';

export const ZOOM = {
  day: { dayWidth: 184, laneH: 104 },
  week: { dayWidth: 112, laneH: 100 },
  month: { dayWidth: 64, laneH: 104 },
};

export const NODE_W = 158;
export const NODE_H = 96;
export const HEADER_H = 52;
export const PAD_X = 28;
const NODE_GAP = 16;

function dateValue(value) {
  const date = parseDateStr(value);
  return date ? date.getTime() : 0;
}

function bySchedule(a, b) {
  const dateDiff = dateValue(a.date) - dateValue(b.date);
  if (dateDiff !== 0) return dateDiff;
  const timeA = a.time || '99:99';
  const timeB = b.time || '99:99';
  if (timeA !== timeB) return timeA < timeB ? -1 : 1;
  if (a.order !== b.order) return a.order - b.order;
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
}

/**
 * Search + status filter. Ancestors of a match stay visible so branch context
 * is never lost; `direct` is null when no filter is active.
 */
export function filterNodes(nodes, query, statusFilter) {
  const tokens = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const active = tokens.length > 0 || statusFilter !== 'all';
  if (!active) return { direct: null, keep: new Set(nodes.map((node) => node.id)) };

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const direct = new Set();
  for (const node of nodes) {
    if (statusFilter === 'open' && node.status === 'done') continue;
    if (statusFilter === 'done' && node.status !== 'done') continue;
    if (tokens.length > 0) {
      const haystack = [node.title, node.note, node.branchLabel, ...(node.tags ?? [])]
        .join(' ')
        .toLowerCase();
      if (!tokens.every((token) => haystack.includes(token))) continue;
    }
    direct.add(node.id);
  }

  const keep = new Set();
  for (const id of direct) {
    let cursor = byId.get(id);
    let guard = 0;
    while (cursor && guard < nodes.length + 2) {
      if (keep.has(cursor.id)) break;
      keep.add(cursor.id);
      cursor = cursor.parentId ? byId.get(cursor.parentId) : null;
      guard += 1;
    }
  }
  return { direct, keep };
}

/**
 * Horizontal time × compact lanes.
 *
 * Nodes are placed on the date axis first, then packed into the lowest lane
 * that does not collide horizontally. A child prefers its parent's lane, so a
 * chain reads as one straight line; a fork fans out into nearby lanes. Unlike
 * one-lane-per-node, this keeps a 10-node tree in ~4 lanes and stays readable
 * at day and week density. Colors are precomputed on the full tree so filtering
 * or collapsing never changes a branch's identity.
 */
export function layoutTimeline(nodes, options = {}) {
  const today = options.today ?? localDateStr();
  const zoom = ZOOM[options.zoom] ? options.zoom : 'day';
  const { dayWidth, laneH } = ZOOM[zoom];
  const collapsed = options.collapsed ?? new Set();
  const { direct, keep } = filterNodes(nodes, options.query ?? '', options.status ?? 'all');
  const collapseEnabled = direct === null;

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const childrenOf = new Map();
  const rootsAll = [];
  for (const node of nodes) {
    if (node.parentId && byId.has(node.parentId)) {
      if (!childrenOf.has(node.parentId)) childrenOf.set(node.parentId, []);
      childrenOf.get(node.parentId).push(node);
    } else {
      rootsAll.push(node);
    }
  }
  rootsAll.sort(bySchedule);
  for (const children of childrenOf.values()) children.sort(bySchedule);

  let earliest = today;
  let latest = today;
  for (const node of nodes) {
    if (node.date < earliest) earliest = node.date;
    if (node.date > latest) latest = node.date;
  }
  let startDate = addDaysStr(earliest, -2);
  // A little more room on the right: dragging a block forward should be able to
  // reach several days beyond the current last node without editing the modal.
  let endDate = addDaysStr(latest, 7);
  if (nodes.length === 0) {
    startDate = addDaysStr(today, -1);
    endDate = addDaysStr(today, 9);
  }
  const dayCount = Math.max(1, diffDays(startDate, endDate) + 1);
  const totalW = PAD_X * 2 + dayCount * dayWidth;
  const todayX = PAD_X + diffDays(startDate, today) * dayWidth + dayWidth / 2;

  let rootsCount = 0;
  let forkCount = 0;
  for (const node of nodes) {
    if ((childrenOf.get(node.id)?.length ?? 0) > 1) forkCount += 1;
  }
  rootsCount = rootsAll.length;

  // 1) Stable branch colors on the whole tree.
  const colors = new Map();
  let colorCursor = 0;
  function nextColor() {
    const color = PLAN_COLORS[colorCursor % PLAN_COLORS.length];
    colorCursor += 1;
    return color;
  }
  function paint(node, inherited) {
    const color = inherited ?? nextColor();
    colors.set(node.id, color);
    const children = childrenOf.get(node.id) ?? [];
    if (children.length === 1) paint(children[0], color);
    else if (children.length > 1) for (const child of children) paint(child, nextColor());
  }
  for (const root of rootsAll) paint(root, null);

  function countDescendants(node) {
    let count = 0;
    for (const child of childrenOf.get(node.id) ?? []) count += 1 + countDescendants(child);
    return count;
  }

  // 2) Greedy lane packing in preorder (parent before children).
  const laneItems = [];
  const placedById = new Map();
  const items = [];
  const hiddenCounts = new Map();
  let laneCount = 0;

  function xOf(node) {
    return PAD_X + diffDays(startDate, node.date) * dayWidth + dayWidth / 2;
  }

  function laneFits(laneIndex, x) {
    const occupants = laneItems[laneIndex];
    if (!occupants) return true;
    for (const other of occupants) {
      if (Math.abs(other.x - x) < NODE_W + NODE_GAP) return false;
    }
    return true;
  }

  function pickLane(node, x, parentItem) {
    if (parentItem) {
      const order = [parentItem.lane];
      for (let distance = 1; distance <= laneCount; distance += 1) {
        order.push(parentItem.lane + distance);
        order.push(parentItem.lane - distance);
      }
      for (const candidate of order) {
        if (candidate < 0 || candidate >= laneCount) continue;
        if (laneFits(candidate, x)) return candidate;
      }
      return laneCount;
    }
    for (let candidate = 0; candidate < laneCount; candidate += 1) {
      if (laneFits(candidate, x)) return candidate;
    }
    return laneCount;
  }

  function visit(node, parentItem) {
    if (!keep.has(node.id)) return;
    const hiddenCount = collapseEnabled && collapsed.has(node.id) ? countDescendants(node) : 0;
    if (hiddenCount > 0) hiddenCounts.set(node.id, hiddenCount);
    const x = xOf(node);
    const lane = pickLane(node, x, parentItem);
    if (lane >= laneCount) {
      laneCount = lane + 1;
      laneItems[lane] = [];
    }
    const item = {
      ...node,
      lane,
      color: colors.get(node.id) ?? PLAN_COLORS[0],
      x,
      y: HEADER_H + 12 + lane * laneH,
      left: x - NODE_W / 2,
      hiddenCount,
      hasChildren: (childrenOf.get(node.id)?.length ?? 0) > 0,
      childCount: childrenOf.get(node.id)?.length ?? 0,
      isOverdue: node.status !== 'done' && node.status !== 'paused' && node.date < today,
      isDirect: direct === null ? true : direct.has(node.id),
    };
    laneItems[lane].push(item);
    placedById.set(node.id, item);
    items.push(item);
    if (collapseEnabled && collapsed.has(node.id)) return;
    const children = (childrenOf.get(node.id) ?? []).filter((child) => keep.has(child.id));
    for (const child of children) visit(child, item);
  }
  for (const root of rootsAll) visit(root, null);

  // 3) Edges between placed parent/child pairs.
  const edges = [];
  for (const item of items) {
    if (!item.parentId) continue;
    const parentItem = placedById.get(item.parentId);
    if (!parentItem) continue;
    const dx = item.x - parentItem.x;
    edges.push({
      id: `${parentItem.id}->${item.id}`,
      fromId: parentItem.id,
      toId: item.id,
      color: item.color,
      parentX: parentItem.x,
      parentY: parentItem.y,
      childX: item.x,
      childY: item.y,
      forward: dx > 8,
      backward: dx < -8,
    });
  }

  const totalH = HEADER_H + 24 + Math.max(1, laneCount) * laneH + 12;
  return {
    items,
    edges,
    // Placed items (not raw nodes): callers need x/y/color/date for hit-testing
    // and drag previews. `placedById` only contains visible items.
    byId: placedById,
    direct,
    hiddenCounts,
    rootsCount,
    forkCount,
    startDate,
    endDate,
    dayCount,
    totalW,
    totalH,
    todayX,
    dayWidth,
    laneH,
    zoom,
    headerH: HEADER_H,
    nodeW: NODE_W,
    nodeH: NODE_H,
    visibleCount: items.length,
    hasActiveFilter: direct !== null,
    laneCount: Math.max(1, laneCount),
  };
}

/** Nodes that have not been completed and sit before today. */
export function overdueNodes(nodes, today) {
  return nodes.filter(
    (node) => node.date < today && (node.status === 'planned' || node.status === 'active'),
  );
}

/** IDs that cannot become the parent of `nodeId` without forming a cycle. */
export function invalidParentIds(nodes, nodeId) {
  if (!nodeId) return new Set();
  const descendants = collectDescendantIds(nodes, [nodeId]);
  return new Set([nodeId, ...descendants]);
}
