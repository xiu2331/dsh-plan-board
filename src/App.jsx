import React from './react.js';
import { api } from './api.js';
import { Icon, SidebarGlyph, BrandMark } from './icons.jsx';
import { Modal } from './Modal.jsx';
import { TodayStrip } from './TodayStrip.jsx';
import { Timeline } from './Timeline.jsx';
import { NodeEditor } from './NodeEditor.jsx';
import { PlanEditor } from './PlanEditor.jsx';
import { NS, tr } from './i18n.js';
import {
  LIMITS,
  PLAN_COLORS,
  collectDescendantIds,
  localDateStr,
  makeId,
  normalizeState,
} from '../shared/model.js';
import { applyNodeDrop } from '../shared/drop.js';

const HISTORY_LIMIT = 50;

function nextOrder(nodes, planId) {
  let max = -1;
  for (const node of nodes) {
    if (node.planId === planId && node.order > max) max = node.order;
  }
  return max + 1;
}

function planStats(nodes) {
  const ids = new Set(nodes.map((node) => node.id));
  const children = new Map();
  for (const node of nodes) {
    if (node.parentId && ids.has(node.parentId)) {
      children.set(node.parentId, (children.get(node.parentId) ?? 0) + 1);
    }
  }
  let roots = 0;
  let forks = 0;
  let done = 0;
  for (const node of nodes) {
    if (!node.parentId || !ids.has(node.parentId)) roots += 1;
    if ((children.get(node.id) ?? 0) > 1) forks += 1;
    if (node.status === 'done') done += 1;
  }
  return { roots, forks, done, total: nodes.length };
}

export function PlanBoard({ t }) {
  const [snapshot, setSnapshot] = React.useState(null);
  const snapshotRef = React.useRef(null);
  const [loadState, setLoadState] = React.useState('loading');
  const [loadError, setLoadError] = React.useState('');
  const [saveState, setSaveState] = React.useState('idle');
  const [saveError, setSaveError] = React.useState('');
  const [conflict, setConflict] = React.useState(null);
  const [activePlanId, setActivePlanId] = React.useState(null);
  const [zoom, setZoom] = React.useState('day');
  const [query, setQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [collapsed, setCollapsed] = React.useState(() => new Set());
  const [editor, setEditor] = React.useState(null);
  const [planEditor, setPlanEditor] = React.useState(null);
  const [toast, setToast] = React.useState(null);
  const [now, setNow] = React.useState(() => new Date());
  const [history, setHistory] = React.useState({ undo: 0, redo: 0 });
  const fileInputRef = React.useRef(null);

  const pendingRef = React.useRef(null);
  const savingRef = React.useRef(false);
  const serverRevisionRef = React.useRef(0);
  const flushRef = React.useRef(null);
  const undoRef = React.useRef([]);
  const redoRef = React.useRef([]);
  const tRef = React.useRef(t);
  tRef.current = t;

  function applySnapshot(next) {
    snapshotRef.current = next;
    setSnapshot(next);
  }

  function notify(message, tone = 'ok') {
    setToast({ id: `${Date.now()}-${Math.random()}`, message, tone });
  }

  function syncHistory() {
    setHistory({ undo: undoRef.current.length, redo: redoRef.current.length });
  }

  function clearHistory() {
    undoRef.current = [];
    redoRef.current = [];
    syncHistory();
  }

  const flushSave = React.useCallback(async () => {
    if (savingRef.current) return;
    if (pendingRef.current === null) return;
    savingRef.current = true;
    try {
      while (pendingRef.current !== null) {
        const stateToSave = pendingRef.current;
        pendingRef.current = null;
        setSaveState('saving');
        try {
          const value = await api.save(stateToSave, serverRevisionRef.current);
          serverRevisionRef.current = value.revision;
          if (pendingRef.current === null) {
            applySnapshot({ state: value.state, revision: value.revision });
            setSaveState('idle');
            setSaveError('');
          }
        } catch (error) {
          if (error?.code === 'conflict' && error.payload?.current) {
            setConflict(error.payload.current);
            setSaveState('error');
            setSaveError(error.message);
          } else {
            if (pendingRef.current === null) pendingRef.current = stateToSave;
            setSaveState('error');
            setSaveError(String(error?.message ?? error));
            notify(tr(tRef.current, 'toast.saveFailed', { error: String(error?.message ?? error) }), 'error');
          }
          break;
        }
      }
    } finally {
      savingRef.current = false;
    }
  }, []);
  flushRef.current = flushSave;

  const load = React.useCallback(async () => {
    setLoadState('loading');
    setLoadError('');
    try {
      const value = await api.snapshot();
      pendingRef.current = null;
      serverRevisionRef.current = value.revision;
      applySnapshot({ state: value.state, revision: value.revision });
      undoRef.current = [];
      redoRef.current = [];
      setHistory({ undo: 0, redo: 0 });
      setSaveState('idle');
      setSaveError('');
      setConflict(null);
      setActivePlanId((previous) =>
        value.state.plans.some((plan) => plan.id === previous) ? previous : (value.state.plans[0]?.id ?? null),
      );
      setLoadState('ready');
    } catch (error) {
      setLoadError(String(error?.message ?? error));
      setLoadState('error');
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  React.useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  React.useEffect(() => {
    const onKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (editor || planEditor || conflict) return;
      const target = event.target;
      const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      const key = String(event.key || '').toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (key === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editor, planEditor, conflict]);

  const state = snapshot?.state ?? null;
  const plans = state?.plans ?? [];
  const nodes = state?.nodes ?? [];
  const activePlan = plans.find((plan) => plan.id === activePlanId) ?? plans[0] ?? null;

  React.useEffect(() => {
    if (!activePlan) return;
    if (activePlanId !== activePlan.id) setActivePlanId(activePlan.id);
  }, [activePlan, activePlanId]);

  React.useEffect(() => {
    setQuery('');
    setStatusFilter('all');
    setCollapsed(new Set());
  }, [activePlan?.id]);

  const today = localDateStr(now);
  const planMap = React.useMemo(() => new Map(plans.map((plan) => [plan.id, plan])), [plans]);
  const activeNodes = React.useMemo(
    () => (activePlan ? nodes.filter((node) => node.planId === activePlan.id) : []),
    [nodes, activePlan],
  );
  const stats = React.useMemo(() => planStats(activeNodes), [activeNodes]);
  const editorNodes = React.useMemo(
    () => (editor ? nodes.filter((node) => node.planId === editor.node.planId) : []),
    [nodes, editor],
  );

  function commit(updater, message, options = {}) {
    const current = snapshotRef.current;
    if (!current) return;
    const raw = typeof updater === 'function' ? updater(current.state) : updater;
    const normalized = normalizeState(raw, { now: new Date() });
    normalized.revision = current.revision;
    if (options.recordHistory !== false) {
      undoRef.current.push({ state: current.state, label: message || '' });
      if (undoRef.current.length > HISTORY_LIMIT) undoRef.current.shift();
      redoRef.current = [];
      syncHistory();
    }
    const next = { state: normalized, revision: current.revision };
    snapshotRef.current = next;
    setSnapshot(next);
    pendingRef.current = normalized;
    if (message) notify(message, 'ok');
    flushRef.current?.();
  }

  function undo() {
    if (undoRef.current.length === 0) return;
    const current = snapshotRef.current;
    if (!current) return;
    const entry = undoRef.current.pop();
    redoRef.current.push({ state: current.state, label: entry.label });
    syncHistory();
    const label = entry.label || tr(tRef.current, 'history.action');
    commit(() => entry.state, tr(tRef.current, 'toast.undone', { label }), { recordHistory: false });
  }

  function redo() {
    if (redoRef.current.length === 0) return;
    const current = snapshotRef.current;
    if (!current) return;
    const entry = redoRef.current.pop();
    undoRef.current.push({ state: current.state, label: entry.label });
    syncHistory();
    const label = entry.label || tr(tRef.current, 'history.action');
    commit(() => entry.state, tr(tRef.current, 'toast.redone', { label }), { recordHistory: false });
  }

  function openNode(node) {
    if (node.planId !== activePlanId) setActivePlanId(node.planId);
    setEditor({ mode: 'edit', node });
  }

  function openNewNode(options = {}) {
    if (!activePlan) {
      openNewPlan();
      return;
    }
    const parentId = options.parentId ?? null;
    const parent = parentId ? nodes.find((node) => node.id === parentId) : null;
    let date = options.date ?? today;
    if (parent && !options.date) date = parent.date < today ? today : parent.date;
    const draft = {
      id: null,
      planId: activePlan.id,
      parentId,
      title: '',
      date,
      time: '',
      status: 'planned',
      priority: 'normal',
      progress: 0,
      estimate: 0,
      branchLabel: '',
      tags: [],
      note: '',
      order: nextOrder(nodes, activePlan.id),
    };
    setEditor({ mode: 'new', node: draft });
  }

  function forkNode(node) {
    openNewNode({ parentId: node.id, date: node.date < today ? today : node.date });
  }

  function saveNode(values) {
    if (!editor) return;
    const isNew = editor.mode === 'new';
    const stamp = new Date().toISOString();
    commit((previous) => {
      if (isNew) {
        const created = {
          ...values,
          id: makeId('n'),
          order: nextOrder(previous.nodes, values.planId),
          createdAt: stamp,
          updatedAt: stamp,
          completedAt: values.status === 'done' ? stamp : null,
        };
        return { ...previous, nodes: [...previous.nodes, created] };
      }
      return {
        ...previous,
        nodes: previous.nodes.map((node) => {
          if (node.id !== values.id) return node;
          return {
            ...node,
            ...values,
            updatedAt: stamp,
            progress: values.status === 'done' ? 100 : values.progress,
            completedAt: values.status === 'done' ? node.completedAt || stamp : null,
          };
        }),
      };
    }, tr(t, isNew ? 'editor.created' : 'editor.saved'));
    const targetPlan = values.planId;
    setEditor(null);
    if (targetPlan && targetPlan !== activePlanId) setActivePlanId(targetPlan);
  }

  function deleteNode(node) {
    commit((previous) => {
      const removeIds = new Set([node.id, ...collectDescendantIds(previous.nodes, [node.id])]);
      return { ...previous, nodes: previous.nodes.filter((entry) => !removeIds.has(entry.id)) };
    }, tr(t, 'editor.deleted'));
    setEditor(null);
  }

  function toggleDone(node) {
    const markingDone = node.status !== 'done';
    const stamp = new Date().toISOString();
    commit(
      (previous) => ({
        ...previous,
        nodes: previous.nodes.map((entry) => {
          if (entry.id !== node.id) return entry;
          return markingDone
            ? { ...entry, status: 'done', progress: 100, completedAt: stamp, updatedAt: stamp }
            : { ...entry, status: 'planned', progress: 0, completedAt: null, updatedAt: stamp };
        }),
      }),
      tr(t, markingDone ? 'toast.nodeToggledDone' : 'toast.nodeReopened'),
    );
  }

  function toggleCollapse(id) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function dropNodes(payload) {
    const current = snapshotRef.current;
    if (!current) return null;
    let result;
    try {
      result = applyNodeDrop(current.state, payload, {
        copySuffix: tr(tRef.current, 'drag.copySuffix'),
      });
    } catch (error) {
      notify(String(error?.message ?? error), 'error');
      return null;
    }
    const copied = result.mode === 'copy';
    const movedCount = result.movedIds.length;
    let messageKey;
    if (copied) messageKey = 'toast.nodesCopied';
    else if (result.targetId) messageKey = 'toast.nodeReparented';
    else if (movedCount > 1) messageKey = 'toast.nodesMoved';
    else messageKey = 'toast.nodeMoved';
    commit(() => result.state, tr(tRef.current, messageKey, { n: copied ? result.createdIds.length : movedCount }));
    return result;
  }

  function openNewPlan() {
    setPlanEditor({
      mode: 'new',
      plan: {
        title: '',
        description: '',
        color: PLAN_COLORS[plans.length % PLAN_COLORS.length],
      },
    });
  }

  function openEditPlan() {
    if (activePlan) setPlanEditor({ mode: 'edit', plan: activePlan });
  }

  function savePlan(values) {
    if (!planEditor) return;
    const isNew = planEditor.mode === 'new';
    const stamp = new Date().toISOString();
    if (isNew) {
      const id = makeId('p');
      const created = {
        ...values,
        id,
        isDemo: false,
        createdAt: stamp,
        updatedAt: stamp,
      };
      commit((previous) => ({ ...previous, plans: [...previous.plans, created] }), tr(t, 'plan.created'));
      setPlanEditor(null);
      setActivePlanId(id);
      return;
    }
    commit(
      (previous) => ({
        ...previous,
        plans: previous.plans.map((plan) =>
          plan.id === values.id ? { ...plan, ...values, updatedAt: stamp } : plan,
        ),
      }),
      tr(t, 'plan.saved'),
    );
    setPlanEditor(null);
  }

  function deletePlan(plan) {
    commit(
      (previous) => ({
        ...previous,
        plans: previous.plans.filter((entry) => entry.id !== plan.id),
        nodes: previous.nodes.filter((entry) => entry.planId !== plan.id),
      }),
      tr(t, 'plan.deleted'),
    );
    setPlanEditor(null);
    if (activePlanId === plan.id) setActivePlanId(null);
  }

  function exportBackup() {
    if (!snapshotRef.current) return;
    const payload = {
      app: 'dsh-plan-board',
      version: 1,
      exportedAt: new Date().toISOString(),
      state: snapshotRef.current.state,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `branchline-backup-${today}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    notify(tr(t, 'toast.exported'));
  }

  async function handleImportFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const raw =
        parsed && parsed.app === 'dsh-plan-board' && parsed.state
          ? parsed.state
          : parsed && Array.isArray(parsed.plans) && Array.isArray(parsed.nodes)
            ? parsed
            : null;
      if (!raw) throw new Error(tr(t, 'toast.importInvalid'));
      const normalized = normalizeState(raw, { now: new Date() });
      const ok = window.confirm(
        tr(t, 'toast.importConfirm', { plans: normalized.plans.length, nodes: normalized.nodes.length }),
      );
      if (!ok) return;
      commit(() => normalized, tr(t, 'toast.imported'));
      setEditor(null);
      setPlanEditor(null);
      setActivePlanId(normalized.plans[0]?.id ?? null);
    } catch (error) {
      notify(tr(t, 'toast.importReadError', { error: String(error?.message ?? error) }), 'error');
    }
  }

  function resolveReload() {
    if (!conflict) return;
    pendingRef.current = null;
    serverRevisionRef.current = conflict.revision;
    applySnapshot({ state: conflict.state, revision: conflict.revision });
    clearHistory();
    setConflict(null);
    setSaveState('idle');
    setSaveError('');
    setActivePlanId((previous) =>
      conflict.state.plans.some((plan) => plan.id === previous) ? previous : (conflict.state.plans[0]?.id ?? null),
    );
    notify(tr(t, 'toast.conflictReloaded'));
  }

  function resolveOverwrite() {
    if (!conflict) return;
    serverRevisionRef.current = conflict.revision;
    pendingRef.current = snapshotRef.current.state;
    setConflict(null);
    flushRef.current?.();
  }

  if (loadState === 'loading') {
    return (
      <div className="pb-root pb-root--center">
        <div className="pb-boot" role="status">
          <div className="pb-boot__mark">
            <BrandMark size={46} />
          </div>
          <div className="pb-boot__text">
            <strong>{tr(t, 'loading.title')}</strong>
            <span>
              <i className="pb-boot__cursor" />
              {tr(t, 'loading.hint')}
            </span>
          </div>
          <div className="pb-boot__bar">
            <i />
          </div>
        </div>
      </div>
    );
  }

  if (loadState === 'error') {
    return (
      <div className="pb-root pb-root--center">
        <div className="pb-boot pb-boot--error" role="alert">
          <div className="pb-boot__mark">
            <Icon name="warning" size={34} />
          </div>
          <div className="pb-boot__text">
            <strong>{tr(t, 'error.title')}</strong>
            <span>{loadError}</span>
            <small>{tr(t, 'error.hint')}</small>
          </div>
          <button type="button" className="pb-btn pb-btn--primary" onClick={load}>
            <Icon name="refresh" size={15} />
            {tr(t, 'action.retry')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-root">
      <header className="pb-header">
        <div className="pb-brand">
          <BrandMark size={38} />
          <div className="pb-brand__copy">
            <div className="pb-brand__eyebrow">
              <span>PLAN BOARD</span>
              <i>//</i>
              <span>BRANCHLINE</span>
              <em>v0.3</em>
            </div>
            <h1>
              {tr(t, 'app.title')}
              <span className="pb-brand__sub">{tr(t, 'app.subtitle')}</span>
            </h1>
          </div>
        </div>
        <div className="pb-header__right">
          <div className="pb-history" role="group" aria-label={tr(t, 'history.label')}>
            <button
              type="button"
              className="pb-iconbtn pb-iconbtn--bordered"
              onClick={undo}
              disabled={history.undo === 0}
              title={tr(t, 'history.undoTitle')}
              aria-label={tr(t, 'history.undo')}
            >
              <Icon name="undo" size={15} />
            </button>
            <button
              type="button"
              className="pb-iconbtn pb-iconbtn--bordered"
              onClick={redo}
              disabled={history.redo === 0}
              title={tr(t, 'history.redoTitle')}
              aria-label={tr(t, 'history.redo')}
            >
              <Icon name="redo" size={15} />
            </button>
          </div>
          <span className="pb-header__divider" aria-hidden="true" />
          <button
            type="button"
            className={`pb-sync pb-sync--${saveState}`}
            onClick={() => {
              if (saveState === 'error' && !conflict) flushRef.current?.();
            }}
            disabled={saveState !== 'error'}
            title={saveState === 'error' ? saveError || tr(t, 'save.error') : tr(t, `save.${saveState === 'idle' ? 'synced' : saveState}`)}
          >
            <i aria-hidden="true" />
            <span>{tr(t, `save.${saveState === 'idle' ? 'synced' : saveState}`)}</span>
            {saveState === 'error' ? <Icon name="refresh" size={12} /> : null}
          </button>
          <span className="pb-header__divider" aria-hidden="true" />
          <button type="button" className="pb-btn pb-btn--ghost pb-btn--small" onClick={exportBackup} title={tr(t, 'action.export')}>
            <Icon name="download" size={14} />
            {tr(t, 'action.export')}
          </button>
          <button
            type="button"
            className="pb-btn pb-btn--ghost pb-btn--small"
            onClick={() => fileInputRef.current?.click()}
            title={tr(t, 'action.import')}
          >
            <Icon name="upload" size={14} />
            {tr(t, 'action.import')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="pb-hidden"
            onChange={handleImportFile}
          />
        </div>
      </header>

      <nav className="pb-plans" aria-label={tr(t, 'plans.label')}>
        <div className="pb-plans__scroll">
          {plans.map((plan) => {
            const planNodeList = nodes.filter((node) => node.planId === plan.id);
            const done = planNodeList.filter((node) => node.status === 'done').length;
            const total = planNodeList.length;
            const pct = total === 0 ? 0 : Math.round((done / total) * 100);
            const active = activePlan?.id === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                className={`pb-plantab${active ? ' is-active' : ''}`}
                style={{ '--pc': `var(--pb-c-${plan.color})`, '--pct': `${pct}%` }}
                aria-current={active ? 'page' : undefined}
                title={plan.description || plan.title}
                onClick={() => setActivePlanId(plan.id)}
              >
                <i className="pb-plantab__dot" aria-hidden="true" />
                <span className="pb-plantab__title">{plan.title}</span>
                <span className="pb-plantab__count">{done}/{total}</span>
                <i className="pb-plantab__progress" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <div className="pb-plans__actions">
          {activePlan ? (
            <button type="button" className="pb-iconbtn pb-iconbtn--bordered" onClick={openEditPlan} title={tr(t, 'plans.edit')} aria-label={tr(t, 'plans.edit')}>
              <Icon name="edit" size={14} />
            </button>
          ) : null}
          <button type="button" className="pb-btn pb-btn--soft pb-btn--small" onClick={openNewPlan}>
            <Icon name="plus" size={14} />
            {tr(t, 'plans.add')}
          </button>
        </div>
      </nav>

      <main className="pb-main">
        <TodayStrip
          t={t}
          now={now}
          today={today}
          nodes={nodes}
          planMap={planMap}
          onOpen={openNode}
          onToggle={toggleDone}
          onAdd={() => {
            if (activePlan) openNewNode({ date: today });
            else openNewPlan();
          }}
        />

        {activePlan ? (
          <Timeline
            t={t}
            plan={activePlan}
            nodes={activeNodes}
            today={today}
            zoom={zoom}
            collapsed={collapsed}
            query={query}
            statusFilter={statusFilter}
            onQueryChange={setQuery}
            onStatusChange={setStatusFilter}
            onZoomChange={setZoom}
            onToggleCollapse={toggleCollapse}
            onOpenNode={openNode}
            onForkNode={forkNode}
            onToggleDone={toggleDone}
            onDropNodes={dropNodes}
            onAddRoot={() => openNewNode({ date: today })}
          />
        ) : (
          <div className="pb-noPlan">
            <pre aria-hidden="true">{`  ○\n  │\n  ●────○`}</pre>
            <h3>{tr(t, 'plans.emptyTitle')}</h3>
            <p>{tr(t, 'plans.emptyHint')}</p>
            <button type="button" className="pb-btn pb-btn--primary" onClick={openNewPlan}>
              <Icon name="plus" size={15} />
              {tr(t, 'plans.emptyCta')}
            </button>
          </div>
        )}
      </main>

      <footer className="pb-foot">
        <div className="pb-foot__stats">
          <span className="pb-prompt" aria-hidden="true">❯</span>
          {activePlan ? (
            <>
              <span>{tr(t, 'footer.roots', { n: stats.roots })}</span>
              <i>·</i>
              <span>{tr(t, 'footer.forks', { n: stats.forks })}</span>
              <i>·</i>
              <span>{tr(t, 'footer.done', { done: stats.done, total: stats.total })}</span>
            </>
          ) : (
            <span>{tr(t, 'footer.local')}</span>
          )}
        </div>
        <div className="pb-foot__hint">
          <span>{tr(t, 'footer.local')}</span>
          <i>·</i>
          <span>{tr(t, 'footer.dragHint')}</span>
        </div>
      </footer>

      {editor ? (
        <NodeEditor
          key={`${editor.mode}:${editor.node.id ?? editor.node.parentId ?? 'new'}`}
          t={t}
          mode={editor.mode}
          node={editor.node}
          nodes={editorNodes}
          onSave={saveNode}
          onDelete={deleteNode}
          onClose={() => setEditor(null)}
        />
      ) : null}

      {planEditor ? (
        <PlanEditor
          key={`${planEditor.mode}:${planEditor.plan.id ?? 'new'}`}
          t={t}
          mode={planEditor.mode}
          plan={planEditor.plan}
          nodeCount={planEditor.mode === 'edit' ? nodes.filter((node) => node.planId === planEditor.plan.id).length : 0}
          onSave={savePlan}
          onDelete={deletePlan}
          onClose={() => setPlanEditor(null)}
        />
      ) : null}

      {conflict ? (
        <Modal
          title={tr(t, 'conflict.title')}
          kicker="SYNC CONFLICT"
          tone="warn"
          onClose={() => {}}
          closeLabel={tr(t, 'action.close')}
          width={480}
          footer={
            <>
              <span className="pb-modal__spacer" />
              <button type="button" className="pb-btn pb-btn--ghost" onClick={resolveReload}>
                {tr(t, 'conflict.reload')}
              </button>
              <button type="button" className="pb-btn pb-btn--primary" onClick={resolveOverwrite}>
                {tr(t, 'conflict.overwrite')}
              </button>
            </>
          }
        >
          <p className="pb-conflict__text">{tr(t, 'conflict.body')}</p>
        </Modal>
      ) : null}

      {toast ? (
        <div key={toast.id} className={`pb-toast pb-toast--${toast.tone}`} role="status" aria-live="polite">
          <Icon name={toast.tone === 'error' ? 'warning' : 'check'} size={15} strokeWidth={2} />
          <span>{toast.message}</span>
        </div>
      ) : null}
    </div>
  );
}
