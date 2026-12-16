import React from './react.js';
import { Modal } from './Modal.jsx';
import { Icon } from './icons.jsx';
import { tr } from './i18n.js';
import { LIMITS, PRIORITIES, STATUSES, collectDescendantIds, isValidDateStr, normalizeTags } from '../shared/model.js';
import { invalidParentIds } from './layout.js';

const STATUS_DOT = {
  planned: 'var(--pb-muted)',
  active: 'var(--pb-accent)',
  done: 'var(--pb-ok)',
  paused: 'var(--pb-warn)',
};

export function NodeEditor({
  t,
  mode,
  node,
  nodes,
  todoTasks = [],
  linkedTodo = null,
  todosAvailable = false,
  onSave,
  onDelete,
  onClose,
}) {
  const isNew = mode === 'new';
  const [title, setTitle] = React.useState(node.title ?? '');
  const [date, setDate] = React.useState(node.date ?? '');
  const [time, setTime] = React.useState(node.time ?? '');
  const [status, setStatus] = React.useState(node.status ?? 'planned');
  const [priority, setPriority] = React.useState(node.priority ?? 'normal');
  const [progress, setProgress] = React.useState(node.progress ?? 0);
  const [estimate, setEstimate] = React.useState(node.estimate ? String(node.estimate) : '');
  const [branchLabel, setBranchLabel] = React.useState(node.branchLabel ?? '');
  const [tagsText, setTagsText] = React.useState((node.tags ?? []).join(', '));
  const [note, setNote] = React.useState(node.note ?? '');
  const [parentId, setParentId] = React.useState(node.parentId ?? '');
  const [error, setError] = React.useState('');
  const [todoIntent, setTodoIntent] = React.useState(
    node.todoId ? (linkedTodo ? 'keep' : 'unlink') : 'none',
  );
  const [linkTodoId, setLinkTodoId] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const parentTitle = node.parentId ? nodes.find((entry) => entry.id === node.parentId)?.title : '';
  const blocked = invalidParentIds(nodes, node.id ?? null);
  const parentOptions = nodes
    .filter((entry) => !blocked.has(entry.id))
    .slice()
    .sort((a, b) => (a.date === b.date ? a.title.localeCompare(b.title) : a.date < b.date ? -1 : 1));
  const descendants = node.id ? collectDescendantIds(nodes, [node.id]).size : 0;

  function changeStatus(next) {
    setStatus(next);
    if (next === 'done') {
      setProgress(100);
    } else if (status === 'done' && progress >= 100) {
      setProgress(next === 'active' ? 10 : 0);
    }
  }

  function changeProgress(value) {
    const next = Number(value);
    setProgress(next);
    if (next >= 100) setStatus('done');
    else if (status === 'done') setStatus('active');
  }

  async function submit(event) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle === '') {
      setError(tr(t, 'editor.errorTitle'));
      return;
    }
    if (!isValidDateStr(date)) {
      setError(tr(t, 'editor.errorDate'));
      return;
    }
    const estimateNumber = Number(estimate);
    setBusy(true);
    let ok = false;
    let failure = '';
    try {
      ok = await onSave({
        ...node,
        title: cleanTitle.slice(0, LIMITS.title),
        date,
        time: time.slice(0, 5),
        status,
        priority,
        progress: status === 'done' ? 100 : Math.min(100, Math.max(0, Math.round(progress))),
        estimate: Number.isFinite(estimateNumber) && estimateNumber > 0 ? Math.round(estimateNumber) : 0,
        branchLabel: branchLabel.trim().slice(0, LIMITS.branchLabel),
        tags: normalizeTags(tagsText),
        note: note.slice(0, LIMITS.note),
        parentId: parentId || null,
      }, { mode: todoIntent, todoId: todoIntent === 'link' ? linkTodoId : null });
    } catch (saveError) {
      failure = String(saveError?.message ?? saveError);
    }
    if (ok === false) {
      setBusy(false);
      setError(failure || tr(t, 'todo.saveFailed'));
    }
  }

  function remove() {
    const confirmText =
      descendants > 0
        ? tr(t, 'editor.deleteConfirmKids', { title: node.title, n: descendants })
        : tr(t, 'editor.deleteConfirm', { title: node.title });
    if (window.confirm(confirmText)) onDelete(node);
  }

  const footer = (
    <>
      {!isNew ? (
        <button type="button" className="pb-btn pb-btn--danger pb-btn--ghost" onClick={remove} disabled={busy}>
          <Icon name="trash" size={15} />
          {tr(t, 'editor.delete')}
        </button>
      ) : null}
      <span className="pb-modal__spacer" />
      <span className="pb-modal__tip">{tr(t, 'editor.tip')}</span>
      <button type="button" className="pb-btn pb-btn--ghost" onClick={onClose} disabled={busy}>
        {tr(t, 'action.cancel')}
      </button>
      <button type="submit" form="pb-node-form" className="pb-btn pb-btn--primary" disabled={busy}>
        <Icon name="check" size={15} />
        {busy ? tr(t, 'todo.saving') : tr(t, 'action.save')}
      </button>
    </>
  );

  return (
    <Modal
      title={tr(t, isNew ? 'editor.newTitle' : 'editor.editTitle')}
      kicker={tr(t, 'editor.kicker')}
      onClose={onClose}
      closeLabel={tr(t, 'action.close')}
      footer={footer}
      width={600}
    >
      <form id="pb-node-form" className="pb-form" onSubmit={submit} noValidate>
        {parentTitle ? (
          <div className="pb-form__forkhint">
            <Icon name="branch" size={14} />
            <span>{tr(t, isNew ? 'editor.fromParent' : 'editor.parentPath', { title: parentTitle })}</span>
          </div>
        ) : null}
        {error ? (
          <div className="pb-form__error" role="alert">
            <Icon name="warning" size={14} />
            {error}
          </div>
        ) : null}

        <label className="pb-field">
          <span className="pb-field__label">
            {tr(t, 'editor.title')}
            <em>required</em>
          </span>
          <input
            data-autofocus
            className="pb-input pb-input--title"
            type="text"
            value={title}
            maxLength={LIMITS.title}
            placeholder={tr(t, 'editor.titlePlaceholder')}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError('');
            }}
          />
        </label>

        <div className="pb-form__grid pb-form__grid--3">
          <label className="pb-field">
            <span className="pb-field__label">{tr(t, 'editor.date')}</span>
            <input
              className="pb-input"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label className="pb-field">
            <span className="pb-field__label">{tr(t, 'editor.time')}</span>
            <input
              className="pb-input"
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
          <label className="pb-field">
            <span className="pb-field__label">{tr(t, 'editor.priority')}</span>
            <select
              className="pb-input pb-select"
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
            >
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {tr(t, `priority.${value}`)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="pb-field">
          <span className="pb-field__label">{tr(t, 'editor.status')}</span>
          <div className="pb-seg" role="group" aria-label={tr(t, 'editor.status')}>
            {STATUSES.map((value) => (
              <button
                key={value}
                type="button"
                className={`pb-seg__item${status === value ? ' is-active' : ''}`}
                aria-pressed={status === value}
                onClick={() => changeStatus(value)}
              >
                <i style={{ background: STATUS_DOT[value] }} />
                {tr(t, `status.${value}`)}
              </button>
            ))}
          </div>
        </div>

        <label className="pb-field">
          <span className="pb-field__label">
            {tr(t, 'editor.progress')}
            <strong className="pb-field__value">{progress}%</strong>
          </span>
          <input
            className="pb-range"
            type="range"
            min="0"
            max="100"
            step="5"
            value={status === 'done' ? 100 : progress}
            style={{ '--pct': `${status === 'done' ? 100 : progress}%` }}
            onChange={(event) => changeProgress(event.target.value)}
          />
        </label>

        <div className="pb-form__grid pb-form__grid--2">
          <label className="pb-field">
            <span className="pb-field__label">{tr(t, 'editor.estimate')}</span>
            <input
              className="pb-input"
              type="number"
              min="0"
              max={LIMITS.estimate}
              step="5"
              inputMode="numeric"
              value={estimate}
              placeholder={tr(t, 'editor.estimatePlaceholder')}
              onChange={(event) => setEstimate(event.target.value)}
            />
          </label>
          <label className="pb-field">
            <span className="pb-field__label">{tr(t, 'editor.branchLabel')}</span>
            <input
              className="pb-input"
              type="text"
              maxLength={LIMITS.branchLabel}
              value={branchLabel}
              placeholder={tr(t, 'editor.branchLabelPlaceholder')}
              onChange={(event) => setBranchLabel(event.target.value)}
            />
          </label>
        </div>

        <label className="pb-field">
          <span className="pb-field__label">{tr(t, 'editor.parent')}</span>
          <select
            className="pb-input pb-select"
            value={parentId}
            onChange={(event) => setParentId(event.target.value)}
          >
            <option value="">{tr(t, 'editor.parentNone')}</option>
            {parentOptions.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.date} · {entry.title}
              </option>
            ))}
          </select>
          <small className="pb-field__hint">{tr(t, 'editor.parentHint')}</small>
        </label>

        <label className="pb-field">
          <span className="pb-field__label">{tr(t, 'editor.tags')}</span>
          <input
            className="pb-input"
            type="text"
            value={tagsText}
            placeholder={tr(t, 'editor.tagsPlaceholder')}
            onChange={(event) => setTagsText(event.target.value)}
          />
        </label>

        <label className="pb-field">
          <span className="pb-field__label">{tr(t, 'editor.note')}</span>
          <textarea
            className="pb-input pb-textarea"
            rows={3}
            value={note}
            placeholder={tr(t, 'editor.notePlaceholder')}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>

        <div className="pb-field pb-field--todo">
          <span className="pb-field__label">
            <Icon name="link" size={12} />
            {tr(t, 'todo.fieldLabel')}
          </span>
          {linkedTodo && todoIntent !== 'unlink' ? (
            <div className="pb-todoLinked">
              <span className="pb-todoLinked__badge">
                <Icon name="link" size={13} />
                {tr(t, 'todo.linkedBadge')}
              </span>
              <div className="pb-todoLinked__body">
                <strong>{linkedTodo.title}</strong>
                <small>
                  {linkedTodo.completed ? tr(t, 'todo.completed') : tr(t, 'todo.active')}
                  {' · '}
                  {linkedTodo.dueDate || tr(t, 'todo.noDue')}
                  {linkedTodo.dueTime ? ` ${linkedTodo.dueTime}` : ''}
                </small>
              </div>
              <button
                type="button"
                className="pb-btn pb-btn--ghost pb-btn--small"
                onClick={() => setTodoIntent('unlink')}
              >
                {tr(t, 'todo.unlink')}
              </button>
            </div>
          ) : (
            <>
              <div className="pb-todoAttach">
                <select
                  className="pb-input pb-select"
                  value={todoIntent === 'link' ? linkTodoId : ''}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (next) {
                      setTodoIntent('link');
                      setLinkTodoId(next);
                    } else {
                      setTodoIntent(node.todoId ? 'unlink' : 'none');
                      setLinkTodoId('');
                    }
                  }}
                >
                  <option value="">{tr(t, 'todo.none')}</option>
                  {todoTasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                      {task.dueDate ? ` · ${task.dueDate}` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`pb-btn pb-btn--small ${todoIntent === 'create' ? 'pb-btn--primary' : 'pb-btn--soft'}`}
                  disabled={!todosAvailable}
                  onClick={() => {
                    setTodoIntent('create');
                    setLinkTodoId('');
                  }}
                >
                  <Icon name="plus" size={13} />
                  {todoIntent === 'create' ? tr(t, 'todo.willCreate') : tr(t, 'todo.create')}
                </button>
              </div>
              {todoIntent === 'unlink' && linkedTodo ? (
                <small className="pb-field__hint">
                  {tr(t, 'todo.unlinkHint')}{' '}
                  <button type="button" className="pb-todoLinkBtn" onClick={() => setTodoIntent('keep')}>
                    {tr(t, 'todo.keep')}
                  </button>
                </small>
              ) : null}
              {todoIntent === 'link' && linkTodoId ? (
                <small className="pb-field__hint">{tr(t, 'todo.linkHint')}</small>
              ) : null}
              {todoIntent === 'create' ? (
                <small className="pb-field__hint">{tr(t, 'todo.createHint')}</small>
              ) : null}
              {!todosAvailable ? (
                <small className="pb-field__hint pb-field__hint--warn">{tr(t, 'todo.unavailableShort')}</small>
              ) : null}
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
