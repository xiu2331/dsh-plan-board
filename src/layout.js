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

  // 2) Placement. Manually placed nodes keep their exact fractional position;
  // unplaced nodes are packed neatly around them without moving them.
  const CONTENT_TOP = HEADER_H + 12;
  const EXTRA_ROWS = 4;
  const preorder = [];
  const hiddenCounts = new Map();

  function collect(node) {
    if (!keep.has(node.id)) return;
    const hiddenCount = collapseEnabled && collapsed.has(node.id) ? countDescendants(node) : 0;
    if (hiddenCount > 0) hiddenCounts.set(node.id, hiddenCount);
    preorder.push({ node, hiddenCount });
    if (collapseEnabled && collapsed.has(node.id)) return;
    const children = (childrenOf.get(node.id) ?? []).filter((child) => keep.has(child.id));
    for (const child of children) collect(child);
  }
  for (const root of rootsAll) collect(root);

  function xOf(node) {
    const nudge = Number.isFinite(node.posX) ? node.posX : 0;
    return PAD_X + diffDays(startDate, node.date) * dayWidth + dayWidth / 2 + nudge * dayWidth;
  }

  function makeItem(entry, row) {
    const { node, hiddenCount } = entry;
    const x = xOf(node);
    return {
      ...node,
      lane: Math.max(0, Math.round(row)),
      row,
      color: colors.get(node.id) ?? PLAN_COLORS[0],
      x,
      y: CONTENT_TOP + row * laneH,
      left: x - NODE_W / 2,
      hiddenCount,
      hasChildren: (childrenOf.get(node.id)?.length ?? 0) > 0,
      childCount: childrenOf.get(node.id)?.length ?? 0,
      isOverdue: node.status !== 'done' && node.status !== 'paused' && node.date < today,
      isDirect: direct === null ? true : direct.has(node.id),
      isManual: Number.isFinite(node.posY),
    };
  }

  const placedById = new Map();
  const placed = [];
  const pendingAuto = [];

  // Pinned nodes first so automatic nodes can avoid colliding with them.
  for (const entry of preorder) {
    if (Number.isFinite(entry.node.posY)) {
      const row = Math.min(500, Math.max(0, entry.node.posY));
      const item = makeItem(entry, row);
      placedById.set(item.id, item);
      placed.push(item);
    } else {
      pendingAuto.push(entry);
    }
  }

  function collidesAt(x, y) {
    for (const other of placed) {
      if (Math.abs(other.x - x) < NODE_W + NODE_GAP) {
        if (y < other.y + NODE_H + 8 && y + NODE_H + 8 > other.y) return true;
      }
    }
    return false;
  }

  let autoLaneCount = 0;
  const MAX_AUTO_ROWS = 200;
  for (const entry of pendingAuto) {
    const { node } = entry;
    const x = xOf(node);
    const parentItem = node.parentId ? placedById.get(node.parentId) : null;
    const candidates = [];
    if (parentItem && Number.isFinite(parentItem.row)) {
      const base = Math.max(0, Math.round(parentItem.row));
      candidates.push(base);
      for (let distance = 1; candidates.length < MAX_AUTO_ROWS; distance += 1) {
        candidates.push(base + distance);
        if (base - distance >= 0) candidates.push(base - distance);
      }
    } else {
      for (let lane = 0; lane < MAX_AUTO_ROWS; lane += 1) candidates.push(lane);
    }
    let row = null;
    for (const candidate of candidates) {
      if (candidate < 0) continue;
      if (!collidesAt(x, CONTENT_TOP + candidate * laneH)) {
        row = candidate;
        break;
      }
    }
    if (row === null) {
      for (const other of placed) row = Math.max(row ?? 0, Math.ceil(other.row) + 1);
      row = row ?? 0;
    }
    const item = makeItem(entry, row);
    placedById.set(item.id, item);
    placed.push(item);
    autoLaneCount = Math.max(autoLaneCount, row + 1);
  }

  const items = [];
  for (const entry of preorder) {
    const item = placedById.get(entry.node.id);
    if (item) items.push(item);
  }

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

  let occupiedRows = autoLaneCount;
  for (const item of placed) occupiedRows = Math.max(occupiedRows, Math.ceil(item.row + 1 - 1e-9));
  const laneCount = Math.max(1, occupiedRows);
  const canvasRows = laneCount + EXTRA_ROWS;
  const totalH = CONTENT_TOP + canvasRows * laneH + 12;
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
    contentTop: CONTENT_TOP,
    freeRows: EXTRA_ROWS,
    canvasRows,
    zoom,
    headerH: HEADER_H,
    nodeW: NODE_W,
    nodeH: NODE_H,
    visibleCount: items.length,
    hasActiveFilter: direct !== null,
    laneCount,
    manualCount: placed.filter((item) => item.isManual).length,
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
