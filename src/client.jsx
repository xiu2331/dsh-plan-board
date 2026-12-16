import { setReact } from './react.js';
import { PlanBoard } from './App.jsx';
import { SidebarGlyph } from './icons.jsx';
import { NS, en, tr, zh } from './i18n.js';
import css from './styles.css';

const STYLE_TAG_ID = 'dsh-plan-board';
const PANEL_ID = 'plan-board';

function installStyles() {
  if (typeof document === 'undefined') return () => {};
  const selector = `style[data-plugin-css=${JSON.stringify(STYLE_TAG_ID)}]`;
  for (const old of document.querySelectorAll(selector)) old.remove();
  const tag = document.createElement('style');
  tag.dataset.pluginCss = STYLE_TAG_ID;
  tag.textContent = css;
  document.head.appendChild(tag);
  return () => {
    if (tag.parentNode !== null) tag.parentNode.removeChild(tag);
  };
}

window.__ModuleLoader__.load({
  id: 'dsh-plan-board',
  factory(require) {
    const ReactRuntime = require('react');
    setReact(ReactRuntime);
    class PlanBoardBoundary extends ReactRuntime.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }
      static getDerivedStateFromError(error) {
        return { error };
      }
      componentDidCatch(error, info) {
        // Keep the stack discoverable in the console without blanking the host.
        console.error('dsh-plan-board render error', error, info);
      }
      render() {
        if (this.state.error) {
          return ReactRuntime.createElement(
            'pre',
            {
              style: {
                margin: '24px',
                padding: '16px',
                whiteSpace: 'pre-wrap',
                color: '#fca5a5',
                font: '12px/1.6 monospace',
              },
            },
            `dsh-plan-board render error:\n${String(this.state.error?.stack || this.state.error)}`,
          );
        }
        return ReactRuntime.createElement(PlanBoard, this.props);
      }
    }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(installStyles, 'dsh-plan-board: styles');
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-plan-board: dictionaries');
        const t = ctx.locale.bind(NS);

        // Sidebar entry id and main-panel key are the same cell key; the shell
        // routes a click on the former to the component registered on the latter.
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 34, label: () => tr(t, 'entry.label') },
            SidebarGlyph,
          ),
        );
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, PlanBoardBoundary),
        );
      },
    };
  },
});
