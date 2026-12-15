import React from './react.js';
import { Icon } from './icons.jsx';

/**
 * Terminal-window modal. Rendered with position:fixed inside the panel tree;
 * Escape closes, a backdrop click closes, and focus returns to the opener.
 */
export function Modal({ title, kicker, tone = 'accent', onClose, closeLabel, children, footer, width = 560 }) {
  const dialogRef = React.useRef(null);

  React.useEffect(() => {
    const previous = typeof document !== 'undefined' ? document.activeElement : null;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    const timer = window.setTimeout(() => {
      const root = dialogRef.current;
      if (!root) return;
      const target =
        root.querySelector('[data-autofocus]') ||
        root.querySelector('input:not([type="hidden"]), select, textarea, button');
      if (target && typeof target.focus === 'function') target.focus();
    }, 30);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.clearTimeout(timer);
      if (previous && typeof previous.focus === 'function') {
        try {
          previous.focus();
        } catch {
          /* opener may have unmounted */
        }
      }
    };
  }, [onClose]);

  return (
    <div
      className="pb-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`pb-modal pb-modal--${tone}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ maxWidth: `${width}px` }}
      >
        <div className="pb-modal__chrome" aria-hidden="true">
          <span />
          <span />
          <span />
          <em>branchline://editor</em>
        </div>
        <header className="pb-modal__head">
          <div className="pb-modal__heading">
            {kicker ? <span className="pb-modal__kicker">{kicker}</span> : null}
            <h2>{title}</h2>
          </div>
          <button type="button" className="pb-iconbtn pb-modal__close" onClick={onClose} aria-label={closeLabel} title={closeLabel}>
            <Icon name="close" size={17} />
          </button>
        </header>
        <div className="pb-modal__body">{children}</div>
        {footer ? <footer className="pb-modal__foot">{footer}</footer> : null}
      </div>
    </div>
  );
}
