import React from './react.js';
import { Modal } from './Modal.jsx';
import { Icon } from './icons.jsx';
import { tr } from './i18n.js';
import { LIMITS, PLAN_COLORS } from '../shared/model.js';

export function PlanEditor({ t, mode, plan, nodeCount, onSave, onDelete, onClose }) {
  const isNew = mode === 'new';
  const [title, setTitle] = React.useState(plan.title ?? '');
  const [description, setDescription] = React.useState(plan.description ?? '');
  const [color, setColor] = React.useState(plan.color ?? 'cyan');
  const [error, setError] = React.useState('');

  function submit(event) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle === '') {
      setError(tr(t, 'plan.errorTitle'));
      return;
    }
    onSave({
      ...plan,
      title: cleanTitle.slice(0, LIMITS.title),
      description: description.trim().slice(0, LIMITS.description),
      color,
    });
  }

  function remove() {
    if (window.confirm(tr(t, 'plan.deleteConfirm', { title: plan.title, n: nodeCount }))) onDelete(plan);
  }

  const footer = (
    <>
      {!isNew ? (
        <button type="button" className="pb-btn pb-btn--danger pb-btn--ghost" onClick={remove}>
          <Icon name="trash" size={15} />
          {tr(t, 'plan.delete')}
        </button>
      ) : null}
      <span className="pb-modal__spacer" />
      <button type="button" className="pb-btn pb-btn--ghost" onClick={onClose}>
        {tr(t, 'action.cancel')}
      </button>
      <button type="submit" form="pb-plan-form" className="pb-btn pb-btn--primary">
        <Icon name={isNew ? 'plus' : 'check'} size={15} />
        {tr(t, isNew ? 'plan.create' : 'plan.save')}
      </button>
    </>
  );

  return (
    <Modal
      title={tr(t, isNew ? 'plan.newTitle' : 'plan.editTitle')}
      kicker={tr(t, 'plan.kicker')}
      onClose={onClose}
      closeLabel={tr(t, 'action.close')}
      footer={footer}
      width={520}
    >
      <form id="pb-plan-form" className="pb-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="pb-form__error" role="alert">
            <Icon name="warning" size={14} />
            {error}
          </div>
        ) : null}
        <label className="pb-field">
          <span className="pb-field__label">
            {tr(t, 'plan.title')}
            <em>required</em>
          </span>
          <input
            data-autofocus
            className="pb-input pb-input--title"
            type="text"
            value={title}
            maxLength={LIMITS.title}
            placeholder={tr(t, 'plan.titlePlaceholder')}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError('');
            }}
          />
        </label>
        <label className="pb-field">
          <span className="pb-field__label">{tr(t, 'plan.description')}</span>
          <textarea
            className="pb-input pb-textarea"
            rows={3}
            value={description}
            maxLength={LIMITS.description}
            placeholder={tr(t, 'plan.descriptionPlaceholder')}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <div className="pb-field">
          <span className="pb-field__label">{tr(t, 'plan.color')}</span>
          <div className="pb-swatches" role="radiogroup" aria-label={tr(t, 'plan.color')}>
            {PLAN_COLORS.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={color === value}
                aria-label={tr(t, `color.${value}`)}
                title={tr(t, `color.${value}`)}
                className={`pb-swatch${color === value ? ' is-active' : ''}`}
                style={{ '--swatch': `var(--pb-c-${value})` }}
                onClick={() => setColor(value)}
              >
                <i />
                <span>{tr(t, `color.${value}`)}</span>
              </button>
            ))}
          </div>
        </div>
        {!isNew ? <p className="pb-plan__count">{tr(t, 'plan.nodesCount', { n: nodeCount })}</p> : null}
      </form>
    </Modal>
  );
}
