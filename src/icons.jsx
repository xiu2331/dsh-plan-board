import React from './react.js';

// Factories, not elements: the real React object arrives when ModuleLoader
// calls our factory, after this module has been evaluated.
const PATHS = {
  plus: () => <path d="M12 5v14M5 12h14" />,
  close: () => <path d="M6 6l12 12M18 6L6 18" />,
  edit: () => (
    <>
      <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" />
      <path d="M13.5 7.5l3 3" />
    </>
  ),
  trash: () => (
    <>
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l.9 12h9.2l.9-12" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  check: () => <path d="M5 12.5l4.2 4.2L19 6.8" />,
  clock: () => (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  calendar: () => (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="2" />
      <path d="M4 10h16M8 3.5v4M16 3.5v4" />
    </>
  ),
  search: () => (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l4.5 4.5" />
    </>
  ),
  download: () => (
    <>
      <path d="M12 4v11M7.5 11l4.5 4.5L16.5 11" />
      <path d="M5 19.5h14" />
    </>
  ),
  upload: () => (
    <>
      <path d="M12 16V5M7.5 9L12 4.5 16.5 9" />
      <path d="M5 19.5h14" />
    </>
  ),
  chevronLeft: () => <path d="M14.5 6l-6 6 6 6" />,
  chevronRight: () => <path d="M9.5 6l6 6-6 6" />,
  chevronDown: () => <path d="M6 9.5l6 6 6-6" />,
  branch: () => (
    <>
      <circle cx="6" cy="12" r="2.2" />
      <circle cx="18" cy="6" r="2.2" />
      <circle cx="18" cy="18" r="2.2" />
      <path d="M8.2 12h2.3c3 0 2.5-6 5.3-6M10.5 12c3 0 2.5 6 5.3 6" />
    </>
  ),
  target: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none" />
    </>
  ),
  flag: () => (
    <>
      <path d="M6 21V4M6 5h11l-2.2 3.6L17 12H6" />
    </>
  ),
  warning: () => (
    <>
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 9.5v4.5M12 17h.01" />
    </>
  ),
  refresh: () => (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.8h-4.8" />
    </>
  ),
  spark: () => (
    <>
      <path d="M12 3.5l1.8 5.4 5.7 1.8-5.7 1.8L12 18l-1.8-5.5L4.5 10.7l5.7-1.8L12 3.5z" />
    </>
  ),
  layers: () => (
    <>
      <path d="M12 4l8 4.2-8 4.2-8-4.2L12 4z" />
      <path d="M4 12.2l8 4.2 8-4.2M4 16.2l8 4.2 8-4.2" />
    </>
  ),
  undo: () => (
    <>
      <path d="M9 6.5L4 11.5l5 5" />
      <path d="M4.5 11.5h9.2a5.2 5.2 0 0 1 0 10.4H10" />
    </>
  ),
  redo: () => (
    <>
      <path d="M15 6.5l5 5-5 5" />
      <path d="M19.5 11.5h-9.2a5.2 5.2 0 0 0 0 10.4H14" />
    </>
  ),
  chevronUp: () => <path d="M6 14.5l6-6 6 6" />,
  link: () => (
    <>
      <path d="M10.2 13.8a4 4 0 0 0 5.7 0l2.4-2.4a4 4 0 0 0-5.7-5.7l-1.2 1.2" />
      <path d="M13.8 10.2a4 4 0 0 0-5.7 0l-2.4 2.4a4 4 0 0 0 5.7 5.7l1.2-1.2" />
    </>
  ),
  todo: () => (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M8 9.5l1.8 1.8L13 7.8M13.2 10.2H16M8 15.2h2M13.2 15.2H16" />
    </>
  ),
  maximize: () => (
    <>
      <path d="M9 4H4v5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    </>
  ),
  minimize: () => (
    <>
      <path d="M4 9h5V4M20 9h-5V4M15 20v-5h5M9 20v-5H4" />
    </>
  ),
};

export function Icon({ name, size = 16, strokeWidth = 1.7, className = '' }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {(PATHS[name] ?? PATHS.spark)()}
    </svg>
  );
}

/** Monochrome sidebar glyph; inherits the host's icon color and active state. */
export function SidebarGlyph({ size = 20, active = false }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', color: active ? 'var(--dsw-alias-brand-primary)' : 'currentColor' }}
    >
      <path
        d="M4.5 12h4.2c3.4 0 3-6 6.6-6h3.8M8.7 12c3.4 0 3 6 6.6 6h3.8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="4.5" cy="12" r="2" fill="currentColor" />
      <circle cx="19.3" cy="6" r="2" fill="currentColor" />
      <circle cx="19.3" cy="18" r="2" fill="currentColor" />
    </svg>
  );
}

/** Larger brand mark for the panel header. */
export function BrandMark({ size = 38 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="pb-brand-line" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a3e635" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="46" height="46" rx="12" fill="var(--dsw-alias-bg-layer-2)" stroke="var(--dsw-alias-border-l2)" />
      <path
        d="M10 24h7c5 0 5-10 10-10h10M17 24c5 0 5 10 10 10h10"
        stroke="url(#pb-brand-line)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="10" cy="24" r="3" fill="var(--dsw-alias-bg-layer-2)" stroke="#22d3ee" strokeWidth="2" />
      <circle cx="37" cy="14" r="3" fill="var(--dsw-alias-bg-layer-2)" stroke="#a3e635" strokeWidth="2" />
      <circle cx="37" cy="34" r="3" fill="var(--dsw-alias-bg-layer-2)" stroke="#a3e635" strokeWidth="2" />
    </svg>
  );
}
