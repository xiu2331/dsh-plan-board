import React from './react.js';
import { Icon } from './icons.jsx';
import { tr } from './i18n.js';
import { parseDateStr, weekdayIndex } from '../shared/model.js';
import { overdueNodes } from './layout.js';

const PRIORITY_WEIGHT = { urgent: 3, high: 2, normal: 1, low: 0 };

export function TodayStrip({ t, now, today, nodes, planMap, onOpen, onToggle, onAdd }) {
  const date = parseDateStr(today) ?? now;
  const dayNumber = date.getDate();
  const month = date.getMonth() + 1;
  const weekday = tr(t, `weekday.${weekdayIndex(today)}`);
  const tasks = nodes
    .filter((node) => node.date === today)
    .slice()
    .sort((a, b) => {
      const timeA = a.time || '99:99';
      const timeB = b.time || '99:99';
      if (timeA !== timeB) return timeA < timeB ? -1 : 1;
      const weight = (PRIORITY_WEIGHT[b.priority] ?? 1) - (PRIORITY_WEIGHT[a.priority] ?? 1);
      if (weight !== 0) return weight;
      return a.order - b.order;
    });
  const done = tasks.filter((node) => node.status === 'done').length;
  const percent = tasks.length === 0 ? 0 : Math.round((done / tasks.length) * 100);
  const overdue = overdueNodes(nodes, today).length;

  return (
    <section className="pb-today" aria-label={tr(t, 'today.kicker')}>
      <div className="pb-today__date">
        <div className="pb-today__kicker">
          <span className="pb-today__kickerDot" />
          {tr(t, 'today.kicker')}
          <span className="pb-dim">// {today}</span>
        </div>
        <div className="pb-today__dateRow">
          <strong>{String(dayNumber).padStart(2, '0')}</strong>
          <div>
            <span>{tr(t, 'date.month', { m: month })}</span>
            <small>{weekday}</small>
          </div>
        </div>
      </div>

      <div className="pb-today__meter">
        <div
          className={`pb-ring${tasks.length > 0 && done === tasks.length ? ' is-complete' : ''}`}
          style={{ '--deg': `${percent * 3.6}deg` }}
          aria-hidden="true"
        >
          <div className="pb-ring__inner">
            <b>{percent}%</b>
          </div>
        </div>
        <div className="pb-today__meterText">
          <span className="pb-label">{tr(t, 'today.progress')}</span>
          <strong>{tr(t, 'today.doneOf', { done, total: tasks.length })}</strong>
          {overdue > 0 ? (
            <span className="pb-today__overdue">
              <Icon name="warning" size={12} />
              {tr(t, 'today.overdue', { n: overdue })}
            </span>
          ) : (
            <span className="pb-today__allclear">
              <Icon name="check" size={12} />
              {tr(t, 'today.clear')}
            </span>
          )}
        </div>
      </div>

      <div className="pb-today__agenda">
        <div className="pb-today__agendaHead">
          <span className="pb-label">{tr(t, 'tree.title')} / TODAY</span>
          <span className="pb-countpill">{tasks.length}</span>
          <span className="pb-today__hint">{tr(t, 'today.hint')}</span>
        </div>
        {tasks.length === 0 ? (
          <div className="pb-today__empty">
            <div>
              <strong>{tr(t, 'today.noTasks')}</strong>
              <span>{tr(t, 'today.noTasksHint')}</span>
            </div>
            <button type="button" className="pb-btn pb-btn--soft" onClick={onAdd}>
              <Icon name="plus" size={14} />
              {tr(t, 'today.add')}
            </button>
          </div>
        ) : (
          <div className="pb-today__cards">
            {tasks.map((node) => {
              const plan = planMap.get(node.planId);
              const isDone = node.status === 'done';
              const showPriority = node.priority === 'high' || node.priority === 'urgent';
              return (
                <div
                  key={node.id}
                  className={`pb-todaycard${isDone ? ' is-done' : ''}${node.status === 'active' ? ' is-active' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-label={tr(t, 'node.openAria', { title: node.title })}
                  onClick={() => onOpen(node)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onOpen(node);
                    }
                  }}
                >
                  <button
                    type="button"
                    className={`pb-check${isDone ? ' is-checked' : ''}`}
                    aria-label={tr(t, isDone ? 'node.toggleReopen' : 'node.toggleDone')}
                    aria-pressed={isDone}
                    title={tr(t, isDone ? 'node.toggleReopen' : 'node.toggleDone')}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggle(node);
                    }}
                  >
                    {isDone ? <Icon name="check" size={13} strokeWidth={2.4} /> : null}
                  </button>
                  <div className="pb-todaycard__body">
                    <div className="pb-todaycard__title">{node.title}</div>
                    <div className="pb-todaycard__meta">
                      <span className="pb-planref">
                        <i style={{ background: `var(--pb-c-${plan?.color ?? 'cyan'})` }} />
                        {plan?.title ?? '—'}
                      </span>
                      <span className="pb-todaycard__sep">·</span>
                      <span className="pb-todaycard__time">
                        <Icon name="clock" size={11} />
                        {node.time || '--:--'}
                      </span>
                      {showPriority ? (
                        <span className={`pb-prio pb-prio--${node.priority}`}>
                          {tr(t, `priority.${node.priority}`)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
