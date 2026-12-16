import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement> & { size?: number }
const base = ({ size = 16, ...p }: P) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
})
const mk = (d: React.ReactNode) => (p: P) => <svg {...base(p)}>{d}</svg>

export const I = {
  board: mk(
    <>
      <rect x="3" y="4" width="5" height="16" rx="1.5" />
      <rect x="10" y="4" width="5" height="11" rx="1.5" />
      <rect x="17" y="4" width="4" height="7" rx="1.5" />
    </>,
  ),
  backlog: mk(
    <>
      <path d="M4 6h16M4 12h16M4 18h10" />
    </>,
  ),
  list: mk(
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="4.5" cy="12" r="1" />
      <circle cx="4.5" cy="18" r="1" />
    </>,
  ),
  roadmap: mk(
    <>
      <path d="M4 6h9M8 12h10M6 18h7" strokeWidth={3} />
    </>,
  ),
  chart: mk(
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>,
  ),
  activity: mk(
    <>
      <path d="M3 12h4l3-8 4 16 3-8h4" />
    </>,
  ),
  settings: mk(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>,
  ),
  search: mk(
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>,
  ),
  plus: mk(<path d="M12 5v14M5 12h14" />),
  menu: mk(<path d="M4 6h16M4 12h16M4 18h16" />),
  close: mk(<path d="M6 6l12 12M18 6 6 18" />),
  check: mk(<path d="m5 12 5 5L20 7" />),
  chevronDown: mk(<path d="m6 9 6 6 6-6" />),
  chevronUp: mk(<path d="m6 15 6-6 6 6" />),
  chevronRight: mk(<path d="m9 6 6 6-6 6" />),
  chevronLeft: mk(<path d="m15 6-6 6 6 6" />),
  more: mk(
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>,
  ),
  link: mk(
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>,
  ),
  paperclip: mk(<path d="m21 11-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8L13.2 3a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />),
  comment: mk(<path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.4A8 8 0 1 1 21 12z" />),
  trash: mk(
    <>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </>,
  ),
  edit: mk(
    <>
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="m14 6 4 4" />
    </>,
  ),
  external: mk(
    <>
      <path d="M14 4h6v6M20 4 10 14" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </>,
  ),
  filter: mk(<path d="M4 5h16l-6 8v6l-4-2v-4L4 5z" />),
  user: mk(
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>,
  ),
  team: mk(
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6" />
    </>,
  ),
  calendar: mk(
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>,
  ),
  repo: mk(
    <>
      <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15z" />
      <path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7h6" />
    </>,
  ),
  lock: mk(
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>,
  ),
  clock: mk(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>,
  ),
  folder: mk(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />),
  folderOpen: mk(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v1H7l-4 9V7zM3 19l3-8h17l-3 8H3z" />),
  git: mk(
    <>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="9" r="2.5" />
      <path d="M6 8.5v7M18 11.5c0 3-3 3.5-9.5 5" />
    </>,
  ),
  pin: mk(
    <>
      <path d="M9 4h6l-1 5 3 3v2H7v-2l3-3-1-5Z" />
      <path d="M12 14v6" />
    </>,
  ),
  sync: mk(
    <>
      <path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 4v4.5h4.5" />
      <path d="M4 13a8 8 0 0 0 14.3 4.3L20 15.5M20 20v-4.5h-4.5" />
    </>,
  ),
  upload: mk(
    <>
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
    </>,
  ),
  download: mk(
    <>
      <path d="M12 4v12M7 11l5 5 5-5" />
      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
    </>,
  ),
  mic: mk(
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>,
  ),
  sun: mk(
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>,
  ),
  moon: mk(<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />),
  grip: mk(
    <>
      <circle cx="9" cy="6" r="1" />
      <circle cx="15" cy="6" r="1" />
      <circle cx="9" cy="12" r="1" />
      <circle cx="15" cy="12" r="1" />
      <circle cx="9" cy="18" r="1" />
      <circle cx="15" cy="18" r="1" />
    </>,
  ),
  eye: mk(
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>,
  ),
  sprint: mk(
    <>
      <path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" />
      <path d="M18 3v4h-4M6 21v-4h4" />
    </>,
  ),
  flag: mk(<path d="M5 21V4h11l-2 4 2 4H5" />),
  layers: mk(
    <>
      <path d="m12 3 9 5-9 5-9-5 9-5z" />
      <path d="m3 13 9 5 9-5" />
    </>,
  ),
  checklist: mk(
    <>
      <path d="m4 7 2 2 3-3M4 16l2 2 3-3M12 8h8M12 17h8" />
    </>,
  ),
  history: mk(
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5M12 7v5l3 2" />
    </>,
  ),
  keyboard: mk(
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
    </>,
  ),
  copy: mk(
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
    </>,
  ),
  file: mk(
    <>
      <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5z" />
      <path d="M14 3v5h5" />
    </>,
  ),
  play: mk(<path d="M7 4v16l13-8L7 4z" />),
  stop: mk(<rect x="6" y="6" width="12" height="12" rx="2" />),
  arrowUp: mk(<path d="M12 19V5M5 12l7-7 7 7" />),
  arrowDown: mk(<path d="M12 5v14M5 12l7 7 7-7" />),
  target: mk(
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>,
  ),
  alert: mk(
    <>
      <path d="M12 3 2 20h20L12 3z" />
      <path d="M12 10v4M12 17.5v.01" />
    </>,
  ),
  bolt: mk(<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />),
  inbox: mk(
    <>
      <path d="M3 13h5l2 3h4l2-3h5" />
      <path d="M5 5h14l2 8v6H3v-6l2-8z" />
    </>,
  ),
  // Emblema de Necodemi: el pulpo pixelado sobre su sello.
  logo: (p: P) => (
    <svg {...base(p)} viewBox="-3.5 -5 26 26" stroke="none" shapeRendering="crispEdges">
      <rect x="-3.5" y="-5" width="26" height="26" rx="6" fill="var(--logo-bg)" />
      <path
        fill="var(--logo-fg, #5ee87a)"
        d="M6 0h7v1h-7zM5 1h2v1h-2zM12 1h2v1h-2zM5 2h1v1h-1zM13 2h1v1h-1zM5 3h1v1h-1zM13 3h1v1h-1zM5 4h2v1h-2zM12 4h2v1h-2zM6 5h7v1h-7zM1 6h3v1h-3zM7 6h5v1h-5zM15 6h3v1h-3zM0 7h2v1h-2zM3 7h1v1h-1zM7 7h5v1h-5zM15 7h1v1h-1zM17 7h2v1h-2zM0 8h2v1h-2zM7 8h5v1h-5zM17 8h2v1h-2zM0 9h2v1h-2zM6 9h7v1h-7zM17 9h2v1h-2zM1 10h17v1h-17zM2 11h4v1h-4zM7 11h5v1h-5zM13 11h4v1h-4zM6 12h2v1h-2zM9 12h1v1h-1zM11 12h2v1h-2zM5 13h2v1h-2zM9 13h1v1h-1zM12 13h2v1h-2zM5 14h1v1h-1zM9 14h1v1h-1zM13 14h1v1h-1zM5 15h1v1h-1zM13 15h1v1h-1z"
      />
    </svg>
  ),
}

/** Icono de tipo de issue: cuadrado de color con glifo, como en Jira. */
export function TypeGlyph({ icon, color, size = 16, title }: { icon: string; color: string; size?: number; title?: string }) {
  const glyph: Record<string, React.ReactNode> = {
    epic: <path d="M9.2 3.5 5 9h3l-.8 3.5L11.5 7h-3l.7-3.5z" fill="#fff" />,
    story: <path d="M5.5 4h5v8l-2.5-1.8L5.5 12z" fill="#fff" />,
    task: <path d="m5 8.2 2 2 4-4.2" stroke="#fff" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
    bug: <circle cx="8" cy="8" r="2.8" fill="#fff" />,
    subtask: (
      <>
        <rect x="4" y="4" width="4.5" height="4.5" rx="1" fill="none" stroke="#fff" strokeWidth="1.4" />
        <rect x="7.5" y="7.5" width="4.5" height="4.5" rx="1" fill="#fff" />
      </>
    ),
    spike: <path d="M8 3.5v9M3.5 8h9" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />,
    improvement: <path d="M8 12V4.5M4.8 7.5 8 4.3l3.2 3.2" stroke="#fff" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
    doc: <path d="M5 4.5h6M5 8h6M5 11.5h4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />,
    feature: <path d="m8 3.4 1.4 2.9 3.1.4-2.3 2.2.6 3.1L8 10.5 5.2 12l.6-3.1-2.3-2.2 3.1-.4z" fill="#fff" />,
    idea: (
      <>
        <path d="M8 3.5a3 3 0 0 0-1.8 5.4c.4.3.6.7.6 1.1h2.4c0-.4.2-.8.6-1.1A3 3 0 0 0 8 3.5z" fill="#fff" />
        <path d="M6.9 11.6h2.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    question: (
      <>
        <path d="M6.2 6.3a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.5" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="8" cy="11.8" r=".9" fill="#fff" />
      </>
    ),
    incident: (
      <>
        <path d="M8 3.6 13 12H3z" fill="#fff" />
        <path d="M8 6.6v2.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" style={{ color: 'var(--glyph-bg)' }} />
      </>
    ),
    security: <path d="M8 3.3 12 4.8v3c0 2.4-1.7 4.2-4 4.9-2.3-.7-4-2.5-4-4.9v-3z" fill="#fff" />,
    test: <path d="M6.5 3.8h3M7 3.8v3L4.4 11.4a.8.8 0 0 0 .7 1.2h5.8a.8.8 0 0 0 .7-1.2L9 6.8v-3" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
    research: (
      <>
        <circle cx="7.2" cy="7.2" r="2.8" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m9.3 9.3 2.6 2.6" stroke="#fff" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    design: <path d="M4.2 11.8 5 9.2l5.3-5.3a1.1 1.1 0 0 1 1.6 1.6L6.6 10.8z" fill="#fff" />,
    ui: (
      <>
        <rect x="3.5" y="4" width="9" height="8" rx="1.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M3.5 6.5h9" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    refactor: (
      <>
        <path d="M11.6 6.2A3.8 3.8 0 0 0 4.7 6" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4.4 9.8a3.8 3.8 0 0 0 6.9.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11.8 3.8v2.6H9.2M4.2 12.2V9.6h2.6" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    performance: (
      <>
        <path d="M3.8 10.8a4.3 4.3 0 1 1 8.4 0" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m8 10 2-3" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    deploy: <path d="M8 3.6c2.3 1.2 3.4 3.6 3 6.4H5c-.4-2.8.7-5.2 3-6.4zM6.6 11.2 8 12.8l1.4-1.6" fill="#fff" />,
    release: (
      <>
        <path d="M5 12.5v-9" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5.6 3.8h6l-1.6 2.3 1.6 2.3h-6z" fill="#fff" />
      </>
    ),
    milestone: <path d="M8 3.2 12.8 8 8 12.8 3.2 8z" fill="#fff" />,
    goal: (
      <>
        <circle cx="8" cy="8" r="4.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="8" cy="8" r="1.6" fill="#fff" />
      </>
    ),
    support: (
      <>
        <circle cx="8" cy="8" r="4.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="8" cy="8" r="1.7" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m5 5 1.8 1.8M11 5 9.2 6.8M5 11l1.8-1.8M11 11 9.2 9.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    chore: <path d="M10.6 3.6a2.6 2.6 0 0 0-3.1 3.4l-3.6 3.6a1 1 0 0 0 1.4 1.4L8.9 8.4a2.6 2.6 0 0 0 3.4-3.1l-1.5 1.5-1.4-.3-.3-1.4z" fill="#fff" />,
    data: (
      <>
        <ellipse cx="8" cy="4.8" rx="3.8" ry="1.4" fill="#fff" />
        <path d="M4.2 4.8v6.4c0 .8 1.7 1.4 3.8 1.4s3.8-.6 3.8-1.4V4.8M4.2 8c0 .8 1.7 1.4 3.8 1.4s3.8-.6 3.8-1.4" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    infra: (
      <>
        <rect x="3.8" y="3.8" width="8.4" height="3.4" rx=".8" fill="#fff" />
        <rect x="3.8" y="8.8" width="8.4" height="3.4" rx=".8" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    request: <path d="M4 4.5h8a.8.8 0 0 1 .8.8v4.6a.8.8 0 0 1-.8.8H7.3L4.6 12.6v-1.9H4a.8.8 0 0 1-.8-.8V5.3a.8.8 0 0 1 .8-.8z" fill="#fff" />,
    feedback: <path d="M8 12.3 4.3 8.6a2.3 2.3 0 0 1 3.2-3.3l.5.5.5-.5a2.3 2.3 0 0 1 3.2 3.3z" fill="#fff" />,
    meeting: (
      <>
        <rect x="3.6" y="4.6" width="8.8" height="7.8" rx="1.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M3.6 7.2h8.8M6 3.4v2.2M10 3.4v2.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    money: (
      <>
        <circle cx="8" cy="8" r="4.3" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M9.6 6.2a2 2 0 1 0 0 3.6M5.6 7.4h3M5.6 8.7h3" stroke="#fff" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    note: <path d="M4.2 3.8h7.6v5.4L9.2 11.8H4.2zM9.2 11.8V9.2h2.6" fill="#fff" />,
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" role="img" aria-label={title} className="type-glyph">
      {title && <title>{title}</title>}
      <rect width="16" height="16" rx="3.5" fill={color} />
      <g style={{ '--glyph-bg': color } as React.CSSProperties}>{glyph[icon] ?? glyph.task}</g>
    </svg>
  )
}
export const typeIcons = [
  'epic', 'story', 'task', 'bug', 'subtask', 'spike', 'improvement', 'doc',
  'feature', 'idea', 'question', 'incident', 'security', 'test', 'research', 'design', 'ui', 'refactor', 'performance',
  'deploy', 'release', 'milestone', 'goal', 'support', 'chore', 'data', 'infra', 'request', 'feedback', 'meeting', 'money', 'note',
]
/** Nombre en castellano de cada icono de tipo (para elegirlo en Ajustes). */
export const typeIconNames: Record<string, string> = {
  epic: 'Épica', story: 'Historia', task: 'Tarea', bug: 'Bug', subtask: 'Subtarea', spike: 'Spike', improvement: 'Mejora', doc: 'Documentación',
  feature: 'Funcionalidad', idea: 'Idea', question: 'Pregunta', incident: 'Incidencia', security: 'Seguridad', test: 'Pruebas', research: 'Investigación',
  design: 'Diseño', ui: 'Interfaz', refactor: 'Refactor', performance: 'Rendimiento', deploy: 'Despliegue', release: 'Versión', milestone: 'Hito',
  goal: 'Objetivo', support: 'Soporte', chore: 'Mantenimiento', data: 'Datos', infra: 'Infraestructura', request: 'Petición', feedback: 'Feedback',
  meeting: 'Reunión', money: 'Coste', note: 'Nota',
}

export function PriorityGlyph({ icon, color, size = 16, title }: { icon: string; color: string; size?: number; title?: string }) {
  const d: Record<string, React.ReactNode> = {
    highest: (
      <>
        <path d="m3.5 9.5 4.5-4 4.5 4" />
        <path d="m3.5 13 4.5-4 4.5 4" />
        <path d="m3.5 6 4.5-4 4.5 4" />
      </>
    ),
    high: (
      <>
        <path d="m3.5 10.5 4.5-4 4.5 4" />
        <path d="m3.5 6.5 4.5-4 4.5 4" opacity=".0" />
      </>
    ),
    medium: (
      <>
        <path d="M3.5 6h9M3.5 10h9" />
      </>
    ),
    low: <path d="m3.5 6 4.5 4 4.5-4" />,
    lowest: (
      <>
        <path d="m3.5 4.5 4.5 4 4.5-4" />
        <path d="m3.5 8.5 4.5 4 4.5-4" />
      </>
    ),
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      role="img"
      aria-label={title}
      className="prio-glyph"
      fill="none"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {title && <title>{title}</title>}
      {d[icon] ?? d.medium}
    </svg>
  )
}
export const priorityIcons = ['highest', 'high', 'medium', 'low', 'lowest']
