import React from './react.js';
import { Icon } from './icons.jsx';
import { tr } from './i18n.js';
import { addDaysStr, collectDescendantIds, diffDays, weekdayIndex } from '../shared/model.js';
import { HEADER_H, NODE_H, NODE_W, PAD_X, layoutTimeline } from './layout.js';

const FILTERS = ['all', 'open', 'done'];
const ZOOMS = ['day', 'week', 'month'];
const ZOOM_LABEL_KEY = { day: 'Day', week: 'Week', month: 'Month' };
const DRAG_THRESHOLD = 5;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatDelta(delta) {
  return delta > 0 ? `+${delta}` : String(delta);
}

function edgePath(edge) {
  if (edge.forward) {
    const x1 = edge.parentX + NODE_W / 2;
    const y1 = edge.parentY + NODE_H / 2;
    const x2 = edge.childX - NODE_W / 2;
    const y2 = edge.childY + NODE_H / 2;
    const dx = Math.max(26, (x2 - x1) * 0.48);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }
  if (edge.backward) {
    const x1 = edge.parentX - NODE_W / 2;
    const y1 = edge.parentY + NODE_H / 2;
    const x2 = edge.childX + NODE_W / 2;
    const y2 = edge.childY + NODE_H / 2;
    const dx = Math.max(26, (x1 - x2) * 0.48);
    return `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
  }
  const x1 = edge.parentX;
  const y1 = edge.parentY + NODE_H;
  const x2 = edge.childX;
  const y2 = edge.childY;
  const dy = Math.max(18, (y2 - y1) * 0.55);
  return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
}

function NodeCard({
  item,
  t,
  layout,
  collapsed,
  selected,
  dragSource,
  dropTarget,
  invalidTarget,
  todo,
  onOpenNode,
  onForkNode,
  onToggleDone,
  onToggleCollapse,
  onPointerDown,
}) {
  const isDone = item.status === 'done';
  const isCollapsed = collapsed.has(item.id);
  const title = item.note ? `${item.title}\n\n${item.note}` : item.title;
  return (
    <article
      className={[
        'pb-node',
        `pb-node--${item.status}`,
        item.isOverdue ? 'is-overdue' : '',
        layout.hasActiveFilter && !item.isDirect ? 'is-dim' : '',
        isDone ? 'is-done' : '',
        selected ? 'is-selected' : '',
        dragSource ? 'is-drag-source' : '',
        dropTarget ? 'is-drop-target' : '',
        invalidTarget ? 'is-drop-invalid' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        left: `${item.left}px`,
        top: `${item.y}px`,
        width: `${NODE_W}px`,
        height: `${NODE_H}px`,
        '--branch': `var(--pb-c-${item.color})`,
        '--progress': `${item.progress}%`,
      }}
      role="button"
      tabIndex={0}
      aria-label={tr(t, 'node.openAria', { title: item.title })}
      title={title}
      onPointerDown={(event) => onPointerDown(event, item)}
      onDragStart={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpenNode(item);
        }
      }}
    >
      <span className="pb-node__rail" aria-hidden="true" />
      <div className="pb-node__top">
        <span className="pb-node__time">
          <Icon name="clock" size={11} />
          {item.time || '--:--'}
        </span>
        {item.branchLabel ? (
          <span className="pb-node__branch" title={item.branchLabel}>
            ⑂ {item.branchLabel}
          </span>
        ) : null}
        <span className="pb-node__topSpacer" />
        {item.isOverdue ? (
          <span className="pb-node__overdue" title={tr(t, 'tree.overdue')}>
            !
          </span>
        ) : null}
        <span className={`pb-node__status pb-node__status--${item.status}`}>
          {item.status === 'active' ? <i className="pb-node__pulse" /> : null}
          {tr(t, `status.${item.status}`)}
        </span>
      </div>

      <div className="pb-node__title">{item.title}</div>

      <div className="pb-node__bottom">
        <span className="pb-node__id">#{item.id.slice(-4)}</span>
        {item.todoId ? (
          <span
            className={`pb-node__todo${todo?.completed ? ' is-done' : ''}`}
            title={todo ? tr(t, 'todo.nodeLinkedTitle', { title: todo.title }) : tr(t, 'todo.nodeLinkedMissing')}
          >
            <Icon name="link" size={10} />
          </span>
        ) : null}
        {item.priority === 'high' || item.priority === 'urgent' ? (
          <span className={`pb-node__prio pb-node__prio--${item.priority}`} title={tr(t, `priority.${item.priority}`)}>
            {item.priority === 'urgent' ? '!!!' : '!'}
          </span>
        ) : null}
        <span className="pb-node__bottomSpacer" />
        <div className="pb-node__actions">
          <button
            type="button"
            className={`pb-mini pb-mini--check${isDone ? ' is-checked' : ''}`}
            title={tr(t, isDone ? 'node.toggleReopen' : 'node.toggleDone')}
            aria-label={tr(t, isDone ? 'node.toggleReopen' : 'node.toggleDone')}
            aria-pressed={isDone}
            onClick={(event) => {
              event.stopPropagation();
              onToggleDone(item);
            }}
          >
            <Icon name="check" size={12} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            className="pb-mini pb-mini--fork"
            title={tr(t, 'node.forkAria', { title: item.title })}
            aria-label={tr(t, 'node.forkAria', { title: item.title })}
            onClick={(event) => {
              event.stopPropagation();
              onForkNode(item);
            }}
          >
            <span aria-hidden="true">＋</span>
            {tr(t, 'node.fork')}
          </button>
          <button
            type="button"
            className="pb-mini pb-mini--edit"
            title={tr(t, 'node.edit')}
            aria-label={`${tr(t, 'node.edit')}：${item.title}`}
            onClick={(event) => {
              event.stopPropagation();
              onOpenNode(item);
            }}
          >
            <Icon name="edit" size={12} />
          </button>
        </div>
      </div>
      <div className="pb-node__bar" aria-hidden="true">
        <i />
      </div>

      {item.hasChildren ? (
        <button
          type="button"
          className={`pb-fold${isCollapsed ? ' is-collapsed' : ''}`}
          title={tr(t, isCollapsed ? 'tree.expand' : 'tree.collapse')}
          aria-label={tr(t, isCollapsed ? 'tree.expand' : 'tree.collapse')}
          aria-expanded={!isCollapsed}
          onClick={(event) => {
            event.stopPropagation();
            onToggleCollapse(item.id);
          }}
        >
          <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={12} strokeWidth={2.1} />
          {isCollapsed && item.hiddenCount > 0 ? (
            <span className="pb-fold__count" title={tr(t, 'tree.hidden', { n: item.hiddenCount })}>
              {item.hiddenCount}
            </span>
          ) : null}
        </button>
      ) : null}
    </article>
  );
}

export function Timeline(props) {
  const {
    t,
    plan,
    nodes,
    today,
    zoom,
    collapsed,
    query,
    statusFilter,
    onQueryChange,
    onStatusChange,
    onZoomChange,
    onToggleCollapse,
    onOpenNode,
    onForkNode,
    onToggleDone,
    onDropNodes,
    todoMap,
    onAddRoot,
  } = props;
  const scrollRef = React.useRef(null);
  const canvasRef = React.useRef(null);
  const layoutRef = React.useRef(null);
  const autoCenteredRef = React.useRef(true);
  const dragRef = React.useRef(null);
  const dragCleanupRef = React.useRef(null);
  const pendingZoomRef = React.useRef(null);
  const wheelStateRef = React.useRef({ acc: 0, last: 0 });
  const [centerNonce, setCenterNonce] = React.useState(0);
  const [selectedIds, setSelectedIds] = React.useState(() => new Set());
  const [drag, setDrag] = React.useState(null);

  const layout = React.useMemo(
    () =>
      layoutTimeline(nodes, {
        today,
        zoom,
        collapsed,
        query,
        status: statusFilter,
      }),
    [nodes, today, zoom, collapsed, query, statusFilter],
  );
  layoutRef.current = layout;

  const days = React.useMemo(() => {
    const result = [];
    for (let index = 0; index < layout.dayCount; index += 1) {
      const date = addDaysStr(layout.startDate, index);
      result.push({
        date,
        index,
        day: Number(date.slice(8, 10)),
        month: Number(date.slice(5, 7)),
        dow: weekdayIndex(date),
        isToday: date === today,
        isPast: date < today,
        isWeekend: [0, 6].includes(weekdayIndex(date)),
      });
    }
    return result;
  }, [layout.startDate, layout.dayCount, today]);

  React.useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    autoCenteredRef.current = true;
    const center = () => {
      if (!autoCenteredRef.current) return;
      const target = Math.max(0, layoutRef.current.todayX - node.clientWidth * 0.3 - NODE_W / 2);
      node.scrollLeft = target;
      node.scrollTop = 0;
    };
    const markManual = () => {
      autoCenteredRef.current = false;
    };
    center();
    const frame = window.requestAnimationFrame(center);
    const timer = window.setTimeout(center, 160);
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => center());
      observer.observe(node);
    }
    node.addEventListener('wheel', markManual, { passive: true });
    node.addEventListener('pointerdown', markManual);
    node.addEventListener('touchstart', markManual, { passive: true });
    node.addEventListener('keydown', markManual);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      if (observer) observer.disconnect();
      node.removeEventListener('wheel', markManual);
      node.removeEventListener('pointerdown', markManual);
      node.removeEventListener('touchstart', markManual);
      node.removeEventListener('keydown', markManual);
    };
  }, [plan.id, centerNonce]);

  /**
   * Zoom around an anchor (the mouse pointer for Ctrl+wheel, the viewport
   * centre for toolbar buttons): keep the calendar day under that anchor at
   * the same screen position while the day width changes.
   */
  function changeZoom(nextZoom, anchorClientX) {
    if (nextZoom === zoom || !ZOOMS.includes(nextZoom)) return;
    const scroller = scrollRef.current;
    const canvas = canvasRef.current;
    const lay = layoutRef.current;
    if (scroller && canvas && lay) {
      const rect = scroller.getBoundingClientRect();
      const scale = rect.width / Math.max(1, scroller.clientWidth);
      const anchorX = typeof anchorClientX === 'number' ? anchorClientX : rect.left + rect.width / 2;
      const localX = scroller.scrollLeft + (anchorX - rect.left) / scale;
      const dayPos = (localX - PAD_X) / lay.dayWidth;
      pendingZoomRef.current = { anchorX, dayPos };
    }
    onZoomChange(nextZoom);
  }

  React.useLayoutEffect(() => {
    const pending = pendingZoomRef.current;
    if (!pending) return;
    pendingZoomRef.current = null;
    const scroller = scrollRef.current;
    const lay = layoutRef.current;
    if (!scroller) return;
    const rect = scroller.getBoundingClientRect();
    const scale = rect.width / Math.max(1, scroller.clientWidth);
    const localX = PAD_X + pending.dayPos * lay.dayWidth;
    scroller.scrollLeft = Math.max(0, localX - (pending.anchorX - rect.left) / scale);
    autoCenteredRef.current = false;
  }, [zoom]);

  React.useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return undefined;
    const onWheel = (event) => {
      if (dragRef.current) {
        // While holding a block, the wheel pans the canvas so the user can
        // reach off-screen lanes or dates without releasing the drag.
        event.preventDefault();
        const d = dragRef.current;
        const deltaX = event.shiftKey
          ? Math.abs(event.deltaX) > Math.abs(event.deltaY)
            ? event.deltaX
            : event.deltaY
          : event.deltaX;
        const deltaY = event.shiftKey ? 0 : event.deltaY;
        scroller.scrollLeft += deltaX;
        scroller.scrollTop += deltaY;
        autoCenteredRef.current = false;
        if (d.started) {
          const preview = buildPreview(d);
          if (preview) {
            d.preview = preview;
            setDrag(preview);
          }
        }
        return;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const wheel = wheelStateRef.current;
        wheel.acc += event.deltaY;
        if (Math.abs(wheel.acc) >= 24 && now - wheel.last > 140) {
          const direction = wheel.acc > 0 ? 1 : -1;
          wheel.acc = 0;
          wheel.last = now;
          const index = ZOOMS.indexOf(zoom);
          const nextIndex = clamp(index + direction, 0, ZOOMS.length - 1);
          if (nextIndex !== index) changeZoom(ZOOMS[nextIndex], event.clientX);
        }
        return;
      }
      if (event.shiftKey) {
        event.preventDefault();
        const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
        scroller.scrollLeft += delta;
        autoCenteredRef.current = false;
        return;
      }
      const target = event.target;
      const overHeader = target && typeof target.closest === 'function' && target.closest('.pb-days');
      const verticalOverflow = scroller.scrollHeight > scroller.clientHeight + 1;
      if ((overHeader || !verticalOverflow) && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        scroller.scrollLeft += event.deltaY;
        autoCenteredRef.current = false;
      }
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, [zoom]);

  function goToday() {
    setCenterNonce((value) => value + 1);
  }

  // Keep the multi-selection limited to blocks that are actually visible in
  // the current plan/filter/collapse state. Hidden blocks must never move by
  // accident when the user drags a visible group.
  React.useEffect(() => {
    setSelectedIds((previous) => {
      if (previous.size === 0) return previous;
      const visible = new Set(layout.items.map((item) => item.id));
      let changed = false;
      const next = new Set();
      for (const id of previous) {
        if (visible.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : previous;
    });
  }, [layout.items]);

  React.useEffect(() => {
    setSelectedIds(new Set());
  }, [plan.id]);

  React.useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || dragRef.current) return;
      setSelectedIds((previous) => (previous.size > 0 ? new Set() : previous));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  React.useEffect(() => () => dragCleanupRef.current?.(), []);

  function setDragCursor(mode) {
    document.body.classList.remove('pb-drag-move', 'pb-drag-copy');
    document.body.classList.add(mode === 'copy' ? 'pb-drag-copy' : 'pb-drag-move');
  }

  /**
   * Turn raw viewport coordinates into a snapped drop preview. The canvas may
   * be visually scaled by the host (e.g. 125% UI zoom), so client pixels are
   * always normalised through the canvas rect into layout units first.
   */
  function buildPreview(d) {
    const canvas = canvasRef.current;
    const lay = layoutRef.current;
    if (!canvas || !lay) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const px = (d.pointerX - rect.left) * (lay.totalW / rect.width);
    const py = (d.pointerY - rect.top) * (lay.totalH / rect.height);

    const rawCenter = px - d.grabOffsetX;
    let dayIndex = clamp(
      Math.round((rawCenter - PAD_X - lay.dayWidth / 2) / lay.dayWidth),
      0,
      lay.dayCount - 1,
    );
    let dropDate = addDaysStr(lay.startDate, dayIndex);
    const columnCenter = PAD_X + (dayIndex + 0.5) * lay.dayWidth;
    let posX = clamp((rawCenter - columnCenter) / lay.dayWidth, -0.5, 0.5);
    let centerX = columnCenter + posX * lay.dayWidth;
    let topY = clamp(
      py - d.grabOffsetY,
      lay.contentTop,
      Math.max(lay.contentTop, lay.totalH - NODE_H - 12),
    );
    let posY = clamp((topY - lay.contentTop) / lay.laneH, 0, 500);
    topY = lay.contentTop + posY * lay.laneH;

    const copy = d.mode === 'copy';
    // Free placement is the default. Re-parenting is explicit: Alt-drag a
    // single block onto another, or Ctrl-drag a copy onto it.
    const canAttach = d.sourceIds.length === 1 && (copy || d.altKey);
    let hoverTargetId = null;
    let valid = true;

    if (canAttach) {
      const exclude = copy ? null : d.sourceSet;
      const hit = lay.items.find(
        (entry) =>
          !(exclude && exclude.has(entry.id)) &&
          px >= entry.left - 4 &&
          px <= entry.left + NODE_W + 4 &&
          py >= entry.y - 4 &&
          py <= entry.y + NODE_H + 4,
      );
      if (hit) {
        hoverTargetId = hit.id;
        if (!copy && d.descendants.has(hit.id)) valid = false;
      }
    }

    let target = null;
    if (hoverTargetId && valid) {
      target = lay.byId.get(hoverTargetId) ?? null;
      if (target) {
        dropDate = target.date;
        posX = Number.isFinite(target.posX) ? target.posX : 0;
        const targetRow = Number.isFinite(target.row) ? target.row : 0;
        dayIndex = clamp(diffDays(lay.startDate, dropDate), 0, lay.dayCount - 1);
        centerX = PAD_X + (dayIndex + 0.5) * lay.dayWidth + posX * lay.dayWidth;
        posY = clamp(targetRow + 1, 0, 500);
        // Pick the first free row under the target instead of covering its
        // existing children when several branches share the same date.
        for (let tries = 0; tries < 80 && posY < 500; tries += 1) {
          const candidateY = lay.contentTop + posY * lay.laneH;
          const occupied = lay.items.some(
            (entry) =>
              entry.id !== target.id &&
              !(d.sourceSet && d.sourceSet.has(entry.id)) &&
              Math.abs(entry.x - centerX) < NODE_W - 4 &&
              Math.abs(entry.y - candidateY) < NODE_H + 6,
          );
          if (!occupied) break;
          posY = clamp(posY + 1, 0, 500);
        }
        topY = lay.contentTop + posY * lay.laneH;
      }
    }

    const finalDayIndex = clamp(diffDays(lay.startDate, dropDate), 0, lay.dayCount - 1);
    const deltaDays = diffDays(d.anchor.date, dropDate);
    const anchorOldDay = diffDays(lay.startDate, d.anchor.date) + (Number.isFinite(d.anchor.posX) ? d.anchor.posX : 0);
    const deltaVisualDays = finalDayIndex + posX - anchorOldDay;
    const oldAnchorRow =
      Number.isFinite(d.sourceRows?.[d.anchorId])
        ? d.sourceRows[d.anchorId]
        : Number.isFinite(d.anchor.posY)
          ? d.anchor.posY
          : 0;
    const deltaRows = posY - oldAnchorRow;
    const changed = Math.abs(deltaVisualDays) > 1e-6 || Math.abs(deltaRows) > 1e-6;

    return {
      mode: d.mode,
      count: d.sourceIds.length,
      sourceIds: d.sourceIds,
      anchorId: d.anchorId,
      title: d.anchor.title,
      color: d.anchor.color,
      x: centerX - NODE_W / 2,
      y: topY,
      posX,
      posY,
      row: posY,
      date: dropDate,
      deltaDays,
      deltaRows,
      changed,
      targetId: valid && target ? target.id : null,
      hoverTargetId,
      targetTitle: target?.title ?? '',
      valid,
      dayIndex: finalDayIndex,
    };
  }

  function startDragSession(event, item) {
    if (event.button !== 0 || dragRef.current) return;
    if (event.target && typeof event.target.closest === 'function' && event.target.closest('button')) return;
    const canvas = canvasRef.current;
    const lay = layoutRef.current;
    if (!canvas || !lay) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = (event.clientX - rect.left) * (lay.totalW / rect.width);
    const py = (event.clientY - rect.top) * (lay.totalH / rect.height);
    const anchor = lay.byId.get(item.id) ?? item;
    const groupSelected = selectedIds.has(item.id) && selectedIds.size > 1;
    const sourceIds = groupSelected
      ? [...selectedIds].filter((id) => lay.byId.has(id))
      : [item.id];
    if (!sourceIds.includes(item.id)) sourceIds.push(item.id);

    const d = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      pointerX: event.clientX,
      pointerY: event.clientY,
      anchor,
      anchorId: item.id,
      sourceIds,
      sourceSet: new Set(sourceIds),
      groupSelected,
      wasSelected: selectedIds.has(item.id),
      mode: event.ctrlKey || event.metaKey ? 'copy' : 'move',
      started: false,
      grabOffsetX: px - anchor.x,
      grabOffsetY: py - anchor.y,
      descendants: collectDescendantIds(nodes, [item.id]),
      preview: null,
      altKey: Boolean(event.altKey),
      sourceRows: Object.fromEntries(
        sourceIds.map((id) => {
          const placed = lay.byId.get(id);
          return [id, placed && Number.isFinite(placed.row) ? placed.row : 0];
        }),
      ),
      pinAll: lay.items.map((entry) => ({
        id: entry.id,
        row: Number.isFinite(entry.row) ? entry.row : 0,
        posX: Number.isFinite(entry.posX) ? entry.posX : 0,
      })),
    };
    dragRef.current = d;

    let raf = 0;
    let cleaned = false;

    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onCancel);
      window.cancelAnimationFrame(raf);
      document.body.classList.remove('pb-drag-move', 'pb-drag-copy');
      dragRef.current = null;
      dragCleanupRef.current = null;
      setDrag(null);
    }

    function cancel() {
      cleanup();
    }

    function onMove(ev) {
      if (ev.pointerId !== d.pointerId) return;
      d.pointerX = ev.clientX;
      d.pointerY = ev.clientY;
      if (!d.started) {
        if (Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) < DRAG_THRESHOLD) return;
        d.started = true;
        if (!d.groupSelected && !d.wasSelected) {
          setSelectedIds((previous) => (previous.size > 0 ? new Set() : previous));
        }
        setDragCursor(d.mode);
      }
      ev.preventDefault();
      const nextMode = ev.ctrlKey || ev.metaKey ? 'copy' : 'move';
      if (nextMode !== d.mode) {
        d.mode = nextMode;
        setDragCursor(nextMode);
      }
      d.altKey = Boolean(ev.altKey);
      const preview = buildPreview(d);
      if (!preview) return;
      d.preview = preview;
      setDrag(preview);
    }

    function finish(ev) {
      if (ev && ev.pointerId !== d.pointerId) return;
      const wasStarted = d.started;
      const preview = d.preview;
      const ctrlAtRelease = Boolean(ev && (ev.ctrlKey || ev.metaKey));
      cleanup();

      if (!wasStarted) {
        if (ctrlAtRelease) {
          setSelectedIds((previous) => {
            const next = new Set(previous);
            if (next.has(item.id)) next.delete(item.id);
            else next.add(item.id);
            return next;
          });
        } else {
          setSelectedIds((previous) => (previous.size > 0 ? new Set() : previous));
          onOpenNode(item);
        }
        return;
      }
      if (!preview || !preview.valid) return;

      if (preview.mode === 'move') {
        if (!preview.targetId && !preview.changed) return;
      }

      const result = onDropNodes({
        mode: preview.mode,
        anchorId: d.anchorId,
        sourceIds: d.sourceIds,
        date: preview.date,
        deltaDays: preview.deltaDays,
        targetId: preview.targetId,
        posX: preview.posX,
        posY: preview.posY,
        sourceRows: d.sourceRows,
        pinAll: d.pinAll,
      });
      if (!result) return;
      if (preview.mode === 'copy' && result.createdIds?.length) {
        setSelectedIds(new Set(result.createdIds));
      } else if (d.groupSelected || d.wasSelected) {
        setSelectedIds(new Set(d.sourceIds));
      } else {
        setSelectedIds((previous) => (previous.size > 0 ? new Set() : previous));
      }
    }

    function onUp(ev) {
      finish(ev);
    }

    function onCancel() {
      cancel();
    }

    function onKeyDown(ev) {
      if (ev.key !== 'Escape') {
        if (ev.ctrlKey || ev.metaKey) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
        }
        return;
      }
      ev.preventDefault();
      ev.stopImmediatePropagation();
      cleanup();
    }

    function tick() {
      if (!dragRef.current) return;
      if (d.started) {
        const scroller = scrollRef.current;
        if (scroller) {
          const r = scroller.getBoundingClientRect();
          const edgeX = 46;
          const edgeY = 34;
          let dx = 0;
          let dy = 0;
          if (d.pointerX < r.left + edgeX) {
            dx = -Math.min(18, Math.max(2, Math.ceil((r.left + edgeX - d.pointerX) * 0.35)));
          } else if (d.pointerX > r.right - edgeX) {
            dx = Math.min(18, Math.max(2, Math.ceil((d.pointerX - (r.right - edgeX)) * 0.35)));
          }
          if (d.pointerY < r.top + edgeY) {
            dy = -Math.min(12, Math.max(2, Math.ceil((r.top + edgeY - d.pointerY) * 0.3)));
          } else if (d.pointerY > r.bottom - edgeY) {
            dy = Math.min(12, Math.max(2, Math.ceil((d.pointerY - (r.bottom - edgeY)) * 0.3)));
          }
          if (dx !== 0 || dy !== 0) {
            const beforeLeft = scroller.scrollLeft;
            const beforeTop = scroller.scrollTop;
            scroller.scrollLeft += dx;
            scroller.scrollTop += dy;
            if (scroller.scrollLeft !== beforeLeft || scroller.scrollTop !== beforeTop) {
              const preview = buildPreview(d);
              if (preview) {
                d.preview = preview;
                setDrag(preview);
              }
            }
          }
        }
      }
      raf = window.requestAnimationFrame(tick);
    }

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onCancel);
    dragCleanupRef.current = cleanup;
    raf = window.requestAnimationFrame(tick);
  }

  function clearFilters() {
    onQueryChange('');
    onStatusChange('all');
  }

  const hasNodes = nodes.length > 0;
  const noMatch = hasNodes && layout.items.length === 0;
  const dragLabel = drag
    ? drag.mode === 'copy'
      ? tr(t, drag.count > 1 ? 'drag.copyGroup' : 'drag.copy', { n: drag.count })
      : tr(t, drag.count > 1 ? 'drag.moveGroup' : 'drag.move', { n: drag.count })
    : '';
  let dragHintText = '';
  if (drag) {
    if (!drag.valid) dragHintText = tr(t, 'drag.invalidChild');
    else if (drag.targetId) dragHintText = tr(t, 'drag.asChild', { title: drag.targetTitle });
    else if (drag.mode === 'copy') dragHintText = tr(t, 'drag.dropTo', { date: drag.date });
    else if (drag.count > 1)
      dragHintText =
        drag.deltaDays === 0
          ? tr(t, 'drag.freeGroup')
          : tr(t, 'drag.shift', { delta: formatDelta(drag.deltaDays) });
    else dragHintText = tr(t, 'drag.dropTo', { date: drag.date });
  }

  return (
    <section
      className={`pb-timeline pb-timeline--${zoom}${drag ? ' is-dragging' : ''}${drag && drag.mode === 'copy' ? ' is-copying' : ''}`}
      aria-label={tr(t, 'tree.title')}
    >
      <div className="pb-toolbar">
        <div className="pb-toolbar__title">
          <span className="pb-prompt" aria-hidden="true">❯</span>
          <span className="pb-toolbar__name">{tr(t, 'tree.title')}</span>
          <span className="pb-slash" aria-hidden="true">//</span>
          <span className="pb-countpill">{tr(t, 'tree.nodes', { n: nodes.length })}</span>
          {plan.isDemo ? (
            <span className="pb-demoChip" title={tr(t, 'tree.demoNotice')}>
              <Icon name="spark" size={11} />
              {tr(t, 'tree.demoBadge')}
            </span>
          ) : null}
        </div>
        <div className="pb-toolbar__tools">
          <label className="pb-search">
            <Icon name="search" size={14} />
            <input
              type="search"
              value={query}
              aria-label={tr(t, 'tree.searchAria')}
              placeholder={tr(t, 'tree.searchPlaceholder')}
              onChange={(event) => onQueryChange(event.target.value)}
            />
            {query ? (
              <button
                type="button"
                className="pb-search__clear"
                aria-label={tr(t, 'action.close')}
                onClick={() => onQueryChange('')}
              >
                <Icon name="close" size={11} />
              </button>
            ) : null}
          </label>
          <div className="pb-filter" role="group" aria-label={tr(t, 'tree.filterAll')}>
            {FILTERS.map((value) => (
              <button
                key={value}
                type="button"
                className={`pb-filter__item${statusFilter === value ? ' is-active' : ''}`}
                aria-pressed={statusFilter === value}
                onClick={() => onStatusChange(value)}
              >
                {tr(t, `tree.filter${value === 'all' ? 'All' : value === 'open' ? 'Open' : 'Done'}`)}
              </button>
            ))}
          </div>
          <div className="pb-zoom" role="group" aria-label={tr(t, 'tree.zoomAria')}>
            {ZOOMS.map((value) => (
              <button
                key={value}
                type="button"
                className={`pb-zoom__item${zoom === value ? ' is-active' : ''}`}
                aria-pressed={zoom === value}
                title={tr(t, `tree.zoom${ZOOM_LABEL_KEY[value]}`)}
                onClick={() => changeZoom(value)}
              >
                {tr(t, `tree.zoom${ZOOM_LABEL_KEY[value]}`)}
              </button>
            ))}
          </div>
          <button type="button" className="pb-iconbtn pb-iconbtn--bordered" onClick={goToday} title={tr(t, 'tree.today')} aria-label={tr(t, 'tree.today')}>
            <Icon name="target" size={15} />
          </button>
          <button type="button" className="pb-btn pb-btn--primary pb-btn--small" onClick={onAddRoot}>
            <Icon name="plus" size={14} strokeWidth={2} />
            {tr(t, 'tree.addRoot')}
          </button>
        </div>
      </div>

      <div className="pb-timeline__stage">
        <div
          className="pb-timeline__scroll"
          ref={scrollRef}
          tabIndex={-1}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            if (event.target.closest('.pb-node') || event.target.closest('button')) return;
            setSelectedIds((previous) => (previous.size > 0 ? new Set() : previous));
          }}
        >
          <div
            className="pb-canvas"
            ref={canvasRef}
            style={{
              width: `${layout.totalW}px`,
              height: `${layout.totalH}px`,
              '--day-w': `${layout.dayWidth}px`,
              '--lane-h': `${layout.laneH}px`,
            }}
          >
            <div className="pb-canvas__grid" aria-hidden="true" />
            <div className="pb-canvas__todayline" style={{ left: `${layout.todayX}px`, top: `${HEADER_H}px` }} aria-hidden="true" />
            {drag ? (
              <div
                className={`pb-dropguide${drag.valid ? '' : ' is-invalid'}`}
                style={{
                  left: `${PAD_X + drag.dayIndex * layout.dayWidth + layout.dayWidth / 2}px`,
                  top: `${HEADER_H}px`,
                }}
                aria-hidden="true"
              />
            ) : null}

            <div className="pb-days" style={{ width: `${layout.totalW}px`, height: `${HEADER_H}px` }} aria-hidden="true">
              {days.map((day) => (
                <div
                  key={day.date}
                  className={[
                    'pb-day',
                    day.isToday ? 'is-today' : '',
                    day.isPast ? 'is-past' : '',
                    day.isWeekend ? 'is-weekend' : '',
                    drag && drag.dayIndex === day.index ? 'is-drop' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ left: `${PAD_X + day.index * layout.dayWidth}px`, width: `${layout.dayWidth}px` }}
                >
                  <span className="pb-day__dow">{day.isToday ? tr(t, 'date.today') : tr(t, `weekday.${day.dow}`)}</span>
                  <span className="pb-day__num">
                    {String(day.month).padStart(2, '0')}
                    <i>/</i>
                    {String(day.day).padStart(2, '0')}
                  </span>
                </div>
              ))}
            </div>

            <svg
              className="pb-edges"
              width={layout.totalW}
              height={layout.totalH}
              viewBox={`0 0 ${layout.totalW} ${layout.totalH}`}
              aria-hidden="true"
              focusable="false"
            >
              {layout.edges.map((edge) => (
                <g key={edge.id}>
                  <path
                    d={edgePath(edge)}
                    fill="none"
                    stroke={`var(--pb-c-${edge.color})`}
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    opacity="0.8"
                  />
                  <circle
                    cx={edge.forward ? edge.parentX + NODE_W / 2 : edge.backward ? edge.parentX - NODE_W / 2 : edge.parentX}
                    cy={edge.forward || edge.backward ? edge.parentY + NODE_H / 2 : edge.parentY + NODE_H}
                    r="2.8"
                    fill={`var(--pb-c-${edge.color})`}
                  />
                  <circle
                    cx={edge.forward ? edge.childX - NODE_W / 2 : edge.backward ? edge.childX + NODE_W / 2 : edge.childX}
                    cy={edge.forward || edge.backward ? edge.childY + NODE_H / 2 : edge.childY}
                    r="2.8"
                    fill={`var(--pb-c-${edge.color})`}
                  />
                </g>
              ))}
            </svg>

            {layout.items.map((item) => (
              <NodeCard
                key={item.id}
                item={item}
                t={t}
                layout={layout}
                collapsed={collapsed}
                onOpenNode={onOpenNode}
                onForkNode={onForkNode}
                onToggleDone={onToggleDone}
                onToggleCollapse={onToggleCollapse}
                onPointerDown={startDragSession}
                selected={selectedIds.has(item.id)}
                dragSource={Boolean(drag && drag.mode === 'move' && drag.sourceIds.includes(item.id))}
                dropTarget={Boolean(drag && drag.valid && drag.targetId === item.id)}
                invalidTarget={Boolean(drag && !drag.valid && drag.hoverTargetId === item.id)}
                todo={todoMap ? todoMap.get(item.todoId) ?? null : null}
              />
            ))}

            {drag ? (
              <div
                className={`pb-dragghost${drag.mode === 'copy' ? ' is-copy' : ''}${drag.count > 1 ? ' is-group' : ''}${drag.valid ? '' : ' is-invalid'}`}
                style={{
                  left: `${drag.x}px`,
                  top: `${drag.y}px`,
                  width: `${NODE_W}px`,
                  height: `${NODE_H}px`,
                  '--branch': `var(--pb-c-${drag.color})`,
                }}
                aria-hidden="true"
              >
                <span className="pb-dragghost__rail" />
                <div className="pb-dragghost__head">
                  <span>{drag.mode === 'copy' ? `＋ ${dragLabel}` : dragLabel}</span>
                  <span className="pb-dragghost__date">{drag.date}</span>
                </div>
                <div className="pb-dragghost__title">{drag.title}</div>
                <div className="pb-dragghost__foot">{dragHintText}</div>
              </div>
            ) : null}
          </div>
        </div>

        {selectedIds.size > 0 && !drag ? (
          <div className="pb-selpill" role="status">
            <Icon name="check" size={12} strokeWidth={2.2} />
            <span>{tr(t, 'drag.selected', { n: selectedIds.size })}</span>
            <i aria-hidden="true">·</i>
            <span className="pb-selpill__hint">{tr(t, 'drag.selectedHint')}</span>
            <button
              type="button"
              aria-label={tr(t, 'action.close')}
              title={tr(t, 'action.close')}
              onClick={() => setSelectedIds(new Set())}
            >
              <Icon name="close" size={11} />
            </button>
          </div>
        ) : null}

        {drag ? (
          <div
            className={`pb-dragbanner${drag.mode === 'copy' ? ' is-copy' : ''}${drag.valid ? '' : ' is-invalid'}`}
            role="status"
            aria-live="polite"
          >
            <Icon name={drag.mode === 'copy' ? 'plus' : drag.valid ? 'branch' : 'warning'} size={13} strokeWidth={2} />
            <span>{dragLabel}</span>
            <i aria-hidden="true">·</i>
            <span>{dragHintText}</span>
            <em>{tr(t, drag.valid ? 'drag.releaseHint' : 'drag.invalidHint')}</em>
          </div>
        ) : null}

        {!hasNodes ? (
          <div className="pb-empty">
            <pre className="pb-empty__art" aria-hidden="true">{`  ●────●\n        ╲\n         ●────○`}</pre>
            <h3>{tr(t, 'tree.emptyTitle')}</h3>
            <p>{tr(t, 'tree.emptyHint')}</p>
            <button type="button" className="pb-btn pb-btn--primary" onClick={onAddRoot}>
              <Icon name="plus" size={15} />
              {tr(t, 'tree.addRoot')}
            </button>
          </div>
        ) : null}
        {noMatch ? (
          <div className="pb-empty pb-empty--match">
            <div className="pb-empty__icon" aria-hidden="true">
              <Icon name="search" size={26} />
            </div>
            <h3>{tr(t, 'tree.noMatchTitle')}</h3>
            <p>{tr(t, 'tree.noMatchHint')}</p>
            <button type="button" className="pb-btn pb-btn--soft" onClick={clearFilters}>
              <Icon name="refresh" size={14} />
              {tr(t, 'tree.clearFilter')}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
