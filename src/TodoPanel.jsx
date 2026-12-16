import React from './react.js';
import { Modal } from './Modal.jsx';
import { Icon } from './icons.jsx';
import { tr } from './i18n.js';

const PRIORITY_CLASS = { p1: 'urgent', p2: 'high', p3: 'normal', p4: 'low' };
const PRIORITY_KEY = { p1: 'priority.urgent', p2: 'priority.high', p3: 'priority.normal', p4: 'priority.low' };

export function TodoPanel({
  t,
  todos,
  tasks,
  projects,
  labels,
  linkedByTodo,
  onRefresh,
  onImport,
  onLocate,
  onClose,
}) {
  const projectMap = new Map((projects || []).map((project) => [project.id, project.name]));
  const labelMap = new Map((labels || []).map((label) => [label.id, label.name]));
  const today = todos.today || '';
  const displayTasks = (tasks || [])
    .filter((task) => task && !task.deletedAt && !task.completed)
    .slice()
    .sort((a, b) => {
      const da = a.dueDate || '9999-12-31';
      const db = b.dueDate || '9999-12-31';
      if (da !== db) return da < db ? -1 : 1;
      const pa = Number(String(a.priority || 'p4').slice(1));
      const pb = Number(String(b.priority || 'p4').slice(1));
      if (pa !== pb) return pa - pb;
      return String(a.title).localeCompare(String(b.title));
    });
  const linkedCount = displayTasks.filter((task) => linkedByTodo.has(task.id)).length;
  const loading = todos.status === 'idle' || todos.status === 'loading';

  const footer = (
    <>
      <span className="pb-modal__tip">{tr(t, 'todo.hint')}</span>
      <span className="pb-modal__spacer" />
      <button type="button" className="pb-btn pb-btn--ghost" onClick={onRefresh}>
        <Icon name="refresh" size={14} />
        {tr(t, 'todo.refresh')}
      </button>
      <button type="button" className="pb-btn pb-btn--primary" onClick={onClose}>
        {tr(t, 'action.close')}
      </button>
    </>
  );

  return (
    <Modal
      title={tr(t, 'todo.panelTitle')}
      kicker="TODO SYNC"
      onClose={onClose}
      closeLabel={tr(t, 'action.close')}
      footer={footer}
      width={640}
    >
      <div className="pb-todoPanel">
        {todos.status === 'error' ? (
          <div className="pb-todoPanel__error" role="alert">
            <Icon name="warning" size={15} />
            <div>
              <strong>{tr(t, 'todo.unavailableTitle')}</strong>
              <span>{todos.error}</span>
            </div>
            <button type="button" className="pb-btn pb-btn--soft pb-btn--small" onClick={onRefresh}>
              <Icon name="refresh" size={13} />
              {tr(t, 'action.retry')}
            </button>
          </div>
        ) : null}
        {loading ? (
          <div className="pb-todoPanel__loading" role="status">
            <i className="pb-boot__cursor" />
            {tr(t, 'todo.loading')}
          </div>
        ) : null}
        {todos.status === 'ready' ? (
          <>
            <div className="pb-todoPanel__summary">
              <span className="pb-todoPanel__summaryIcon" aria-hidden="true">
                <Icon name="todo" size={16} />
              </span>
              <span>{tr(t, 'todo.summary', { n: displayTasks.length, linked: linkedCount })}</span>
              <span className="pb-modal__spacer" />
              {today ? <span className="pb-todoPanel__today">TODAY // {today}</span> : null}
            </div>
            {displayTasks.length === 0 ? (
              <div className="pb-todoPanel__empty">
                <div className="pb-todoPanel__emptyIcon" aria-hidden="true">
                  <Icon name="check" size={24} />
                </div>
                <strong>{tr(t, 'todo.emptyTitle')}</strong>
                <span>{tr(t, 'todo.emptyHint')}</span>
              </div>
            ) : (
              <div className="pb-todoPanel__list">
                {displayTasks.map((task) => {
                  const linked = linkedByTodo.get(task.id) || null;
                  const project = task.projectId ? projectMap.get(task.projectId) : '';
                  const tagNames = (task.labelIds || []).map((id) => labelMap.get(id)).filter(Boolean);
                  const overdue = task.dueDate && today && task.dueDate < today;
                  const dueToday = task.dueDate && task.dueDate === today;
                  return (
                    <div key={task.id} className="pb-todorow">
                      <div className="pb-todorow__main">
                        <div className="pb-todorow__title">{task.title}</div>
                        <div className="pb-todorow__meta">
                          {task.dueDate ? (
                            <span className={`pb-todochip${overdue ? ' is-overdue' : dueToday ? ' is-today' : ''}`}>
                              <Icon name="calendar" size={11} />
                              {task.dueDate}
                              {task.dueTime ? ` ${task.dueTime}` : ''}
                            </span>
                          ) : (
                            <span className="pb-todochip">{tr(t, 'todo.noDue')}</span>
                          )}
                          <span className={`pb-todochip pb-todochip--${PRIORITY_CLASS[task.priority] || 'normal'}`}>
                            {tr(t, PRIORITY_KEY[task.priority] || 'priority.normal')}
                          </span>
                          {project ? (
                            <span className="pb-todochip">
                              <Icon name="layers" size={11} />
                              {project}
                            </span>
                          ) : null}
                          {tagNames.map((name) => (
                            <span key={name} className="pb-todochip pb-todochip--tag">
                              #{name}
                            </span>
                          ))}
                        </div>
                      </div>
                      {linked ? (
                        <div className="pb-todorow__linked">
                          <span className="pb-todorow__linkedLabel">
                            <Icon name="link" size={12} />
                            {tr(t, 'todo.linked')}
                          </span>
                          <button
                            type="button"
                            className="pb-btn pb-btn--ghost pb-btn--small"
                            onClick={() => onLocate(linked)}
                            title={linked.title}
                          >
                            {tr(t, 'todo.locate')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="pb-btn pb-btn--soft pb-btn--small"
                          onClick={() => onImport(task)}
                        >
                          <Icon name="plus" size={13} />
                          {tr(t, 'todo.import')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
