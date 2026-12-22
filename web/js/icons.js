// Iconos de trazo (24×24) y piezas de marca: el emblema del pulpo, el cultista y los símbolos de cada asistente.
import { html, h, cx } from './lib.js';

const P = {
  home: 'M4 11.5 12 4l8 7.5M6 10v9.5h4.5V14h3v5.5H18V10',
  board: 'M4.5 4h4v16h-4zM10.5 4h4v11h-4zM16.5 4h4v7h-4z',
  office: 'M3 21h18M5 21V8l7-4 7 4v13M9 21v-4h6v4M9 10h.01M15 10h.01M9 13.5h.01M15 13.5h.01',
  bot: 'M5 9.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM12 7.5V4M9.5 12.5v1.5M14.5 12.5v1.5M2.5 12v3M21.5 12v3',
  puzzle: 'M9.5 5.5a2 2 0 1 1 4 0V7H18v4.5h-1.5a2 2 0 1 0 0 4H18V20h-4.5v-1.5a2 2 0 1 0-4 0V20H5v-4.5H3.8M5 11.5V7h4.5V5.5',
  store: 'M4 9.5 5.5 4h13L20 9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12v8h13v-8M10 20v-4.5h4V20',
  memory: 'M5 5.5A2.5 2.5 0 0 1 7.5 3H19v18H7.5A2.5 2.5 0 0 1 5 18.5zM5 18.5A2.5 2.5 0 0 1 7.5 16H19M12 6.5l.9 1.9 2.1.3-1.5 1.5.3 2.1-1.8-1-1.8 1 .3-2.1L9 8.7l2.1-.3z',
  repo: 'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6',
  git: 'M6 8.5v7M8.3 6.8l7.2 1.5M18 11.5c0 4-5 3.5-9.5 5.5M6 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6 15.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM18 6.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  code: 'm8.5 7.5-5 4.5 5 4.5M15.5 7.5l5 4.5-5 4.5M13.5 5l-3 14',
  docs: 'M12 6.5C10 5 7 4.5 3.5 4.7v13.6c3.5-.2 6.5.3 8.5 1.8 2-1.5 5-2 8.5-1.8V4.7C17 4.5 14 5 12 6.5zM12 6.5v13.6',
  server: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v3.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 9zM4 15a1.5 1.5 0 0 1 1.5-1.5h13A1.5 1.5 0 0 1 20 15v3.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM7.5 7.2h.01M7.5 16.7h.01M11 7.2h5.5M11 16.7h5.5',
  key: 'M14.5 3.5a6 6 0 1 1-4.3 10.2L9 15H7v2H5v2.5H3V17l6.2-6.2A6 6 0 0 1 14.5 3.5zM16 8h.01',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  settings: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7.2 19.7l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1A2 2 0 1 1 7 4.2l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1A2 2 0 1 1 19.8 7l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  terminal: 'M3.5 6A1.5 1.5 0 0 1 5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18zM7 9l3 3-3 3M12.5 15H17',
  play: 'M7 4.5v15l12-7.5z',
  stop: 'M6.5 6.5h11v11h-11z',
  refresh: 'M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4.5V9h4.5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 19.5V15h-4.5',
  plus: 'M12 5v14M5 12h14',
  h1: 'M4 6v12M12 6v12M4 12h8M17 10l3-2v10', h2: 'M4 6v12M12 6v12M4 12h8M16 10a2.5 2.5 0 0 1 5 0c0 2-5 4-5 8h5', h3: 'M4 6v12M12 6v12M4 12h8M16 8.5a2.5 2.5 0 1 1 2.5 3.5 2.5 2.5 0 1 1-2.5 3.5',
  ol: 'M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1', quote: 'M3 21c3 0 7-1 7-8V5H3v7h4M14 21c3 0 7-1 7-8V5h-7v7h4', minus: 'M5 12h14',
  grid: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18', bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z', italic: 'M19 4h-9M14 20H5M15 4 9 20',
  strike: 'M16 4H9a3 3 0 0 0-2.83 4M14 12a4 4 0 0 1 0 8H6M4 12h16', notebook: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 3v18M11 8h5M11 12h5', api: 'M4 7h4v10H4zM10 7l2 10M14 7h3a2 2 0 0 1 0 4h-3zM14 11v6M20 7v10',
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20.5 20.5 16 16',
  down: 'm6 9 6 6 6-6', up: 'm6 15 6-6 6 6', right: 'm9 6 6 6-6 6', left: 'm15 6-6 6 6 6',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
  todo: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  pin: 'M9 4h6l-1 6 3.5 3.5h-11L10 10zM12 13.5V20',
  star: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  folderOpen: 'M3 18V7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v1.5M3 18.5l3-8h16l-3 8z',
  external: 'M14 4h6v6M20 4 10.5 13.5M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  check: 'm5 12.5 4.5 4.5L19.5 7', x: 'M6 6l12 12M18 6 6 18',
  alert: 'M12 4 2.5 20h19zM12 10v4.5M12 17.5h.01',
  help: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM9.6 9.4a2.45 2.45 0 0 1 4.8.7c0 1.7-2.4 2-2.4 3.5M12 16.6h.01',
  info: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 11v5M12 8h.01',
  download: 'M12 4v11M7.5 11 12 15.5 16.5 11M4.5 19.5h15',
  upload: 'M12 16V5M7.5 9 12 4.5 16.5 9M4.5 19.5h15',
  sun: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  copy: 'M9 9h10.5v11.5H9zM5.5 15H4.5V3.5H15V5',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  history: 'M4 5v4.5h4.5M4.3 9.5A8 8 0 1 1 4 13M12 8v4.5l3 2',
  branch: 'M7 8.5v7M7 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7 15.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM17 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM17 8.5c0 5-7 3.5-9.5 7',
  commit: 'M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM2.5 12h6M15.5 12h6',
  lock: 'M5.5 11h13v9.5h-13zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  clock: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 7.5V12l3 2',
  bolt: 'M13 3 5 13.5h6L10.5 21 19 10.5h-6z',
  wand: 'M4 20 15 9M13 7l4 4M17 3v3M15.5 4.5h3M20.5 8.5v3M19 10h3M9 3.5v2M8 4.5h2',
  user: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21a8 8 0 0 1 16 0',
  pointer: 'M6 4l12 6.5-5.2 1.6L10 17.5z', nodes: 'M5 19C5 9 9 5 19 5M3.5 17.5h3v3h-3zM17.5 3.5h3v3h-3zM8 8h2.5v2.5H8z', hand: 'M8 12V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V6a1.5 1.5 0 0 1 3 0v7c0 4.5-2.2 7.5-5.8 7.5-2.8 0-4.2-1.4-5.6-4L4.3 13a1.5 1.5 0 0 1 2.5-1.5z',
  circle: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z', penTool: 'M12 3.5 7 13l2.5 4h5L17 13zM9 20.5h6M12 3.5V11M12 11a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8', brush: 'M19.5 4.5 11 13M9.5 12.5c2 .2 3 1.4 2.8 3.2-.2 2.6-2.4 4-6.8 3.8 1.2-.8 1.3-1.8 1.4-3.2.1-2.200 1-3.900 2.600-3.800zM15 4.500l4.500 4.500',
  eraser: 'M4 15.5 13.500 6a1.500 1.500 0 0 1 2.100 0l3.900 3.900a1.500 1.500 0 0 1 0 2.100L12.500 19H7.500zM9 10.500l6 6M12.500 19H20', bucket: 'M10.500 4 19 12.500l-6.500 6.500a1.500 1.500 0 0 1-2.100 0L4.500 13a1.500 1.500 0 0 1 0-2.100zM4.500 12h14M20.500 16c1 1.500 1 3 0 3s-1-1.500 0-3', dropper: 'M13.500 7.500l3 3M4 20l1-4 8.500-8.500 3 3L8 19zM14.500 6.500 17 4a2.100 2.100 0 0 1 3 3l-2.500 2.500',
  unlock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 6.800-1.200', flipH: 'M12 4v16M9 7v10H3.500zM15 7v10h5.500z', flipV: 'M4 12h16M7 9h10V3.500zM7 15h10v5.500z', front: 'M8 8h11v11H8zM5 15V5h10', back: 'M5 5h11v11H5zM19 9v10H9',
  alignL: 'M4 4v16M8 7h11v3H8zM8 14h7v3H8z', alignC: 'M12 4v16M6 7h12v3H6zM8 14h8v3H8z', alignR: 'M20 4v16M5 7h11v3H5zM9 14h7v3H9z', alignT: 'M4 4h16M7 8h3v11H7zM14 8h3v7h-3z', alignM: 'M4 12h16M7 6h3v12H7zM14 8h3v8h-3z', alignB: 'M4 20h16M7 5h3v11H7zM14 9h3v7h-3z',
  dockTop: 'M4 4.5h16v15H4zM4 9.5h16M7 7h.01', dockBottom: 'M4 4.5h16v15H4zM4 14.5h16M7 17h.01', dockSide: 'M4 4.5h16v15H4zM14 4.5v15M17 8h.01',
  github: 'M9 19.5c-4 1.3-4-2-5.6-2.4M14.8 21.5v-3.2c0-.9-.3-1.5-.7-1.9 2.6-.3 5.4-1.3 5.4-5.8a4.5 4.5 0 0 0-1.2-3.1 4.2 4.2 0 0 0-.1-3.1s-1-.3-3.2 1.2a11 11 0 0 0-5.8 0C6.9 4.1 5.9 4.4 5.9 4.4a4.2 4.2 0 0 0-.1 3.1 4.5 4.5 0 0 0-1.2 3.1c0 4.5 2.700 5.5 5.3 5.8-.4.4-.7 1-.7 1.9v3.2',
  users: 'M9 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM1 21a8 8 0 0 1 16 0M16 4.1a4 4 0 0 1 0 7.8M23 21a8 8 0 0 0-5-7.4',
  square: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
  arrowUpRight: 'M6 18 18 6M9 6h9v9',
  type: 'M5 7V5h14v2M12 5v14M9 19h6',
  eyeOff: 'M3 3l18 18M10.6 6.1A9.7 9.7 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-2.6 3.3M6.6 7.6A16 16 0 0 0 2.5 12S6 18 12 18a9.2 9.2 0 0 0 4.4-1.1M10 10.1a2.5 2.5 0 0 0 3.9 3.1',
  crop: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14',
  camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 10.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z',
  film: 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM7 3v18M17 3v18M3 8h4M17 8h4M3 16h4M17 16h4M3 12h18',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  diagram: 'M3 3h7v5H3zM14 16h7v5h-7zM14 3h7v5h-7zM6.5 8v5.5H17.5V16M17.5 8v3',
  media: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM10 8.5v7l5.5-3.5z',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  globe: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  scale: 'M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0zM12 3l-1 1h2z',
  menu: 'M4 6.5h16M4 12h16M4 17.5h16',
  sidebar: 'M4 5h16v14H4zM9.5 5v14',
  max: 'M4 9.5V4h5.5M20 14.5V20h-5.5M14.5 4H20v5.5M9.5 20H4v-5.5',
  filter: 'M4 5h16l-6 8v6l-4-2v-4z',
  stack: 'M4 6.5c0-1.4 3.6-2.5 8-2.5s8 1.1 8 2.5S16.4 9 12 9 4 7.9 4 6.5zM4 6.5v11C4 18.9 7.6 20 12 20s8-1.1 8-2.5v-11M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5',
  layers: 'm12 3.5 9 4.5-9 4.5L3 8zM3.5 12.5 12 16.8l8.5-4.3M3.5 16.5 12 20.8l8.5-4.3',
  hook: 'M12 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM12 7v8.5a3.5 3.5 0 0 1-7 0V13M5 13l-2 2.5M5 13l2.5 1.5',
  prompt: 'M4 5.5h16v11h-9L6.5 20v-3.5H4zM8 9.5h8M8 12.5h5',
  rule: 'M12 4v16M7 20h10M5 7.5h14M5 7.5l-2.5 6h5zM19 7.5l-2.5 6h5z',
  tool: 'M14.5 6.5a4 4 0 0 1 5-3l-2.5 2.5 1 2 2 1 2.2-2.3a4 4 0 0 1-5.5 4.5L8 20a2 2 0 0 1-3-3l9-8a4 4 0 0 1 .5-2.5z',
  cube: 'm12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  scroll: 'M7 4h11a2 2 0 0 1 2 2v2h-4M7 4a2 2 0 0 0-2 2v11M7 4a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-1H11M5 17H3v1a2 2 0 0 0 2 2h6M12 9h3M12 12.5h3',
  plug: 'M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4',
  flask: 'M10 3.5v6L4.5 18.5A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2.5L14 9.5v-6M8.5 3.5h7M7.5 15h9',
  cloud: 'M7 18.5a4.5 4.5 0 1 1 .8-8.9 5.5 5.5 0 0 1 10.5 1.6A3.7 3.7 0 0 1 18 18.5zM12 16v-4.5M10 13.3l2-2 2 2',
  sync: 'M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5',
  heart: 'M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10z',
  shield: 'M12 3 4.5 6v5.5c0 4.5 3 8 7.5 9.5 4.5-1.5 7.5-5 7.5-9.5V6zM9 12l2 2 4-4',
  send: 'M21 3 10 14M21 3l-6.500 18-4.500-7-7-4.500z',
  chat: 'M21 11.5a8 8 0 0 1-11.8 7L4 20l1.3-4.5a8 8 0 1 1 15.7-4z',
  gift: 'M4 11h16v9.5H4zM3 7h18v4H3zM12 7v13.5M12 7S11 3 8.5 3a2 2 0 0 0 0 4zM12 7s1-4 3.5-4a2 2 0 0 1 0 4z',
  pr: 'M6 8.5v7M6 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6 15.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM18 15.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM18 15.5V9a3 3 0 0 0-3-3h-3M14 3.5 11.5 6 14 8.5',
  ticket: 'M4 6.5h16V10a2 2 0 0 0 0 4v3.5H4V14a2 2 0 0 0 0-4zM13.5 6.5v11',
  graph: 'M3.5 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M15.5 8a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M7.5 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M8.4 6.4l7.1 1.2M6.8 8.4l2.4 7.2M16.4 9.9l-4.8 6.2',
  power: 'M12 3.5v8M7 6.5a7.5 7.5 0 1 0 10 0',
  file: 'M6 3.5h8l4 4V20.5H6zM14 3.5v4h4',
  chart: 'M4 20V11M10 20V4M16 20v-7M21 20H3',
  undo: 'M4 9h10a5.5 5.5 0 0 1 0 11H8M8 5 4 9l4 4',
  sort: 'M7 4v16M3.5 16.5 7 20l3.5-3.5M13 6h8M13 11h6M13 16h4',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
};
const FILL = new Set(['play', 'stop']);
const DOTS = new Set(['more', 'grip']);

export function Icon({ name, size = 18, class: cls, title }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', class: cx('icon', cls), fill: FILL.has(name) ? 'currentColor' : 'none', stroke: 'currentColor',
    'stroke-width': DOTS.has(name) ? 2.6 : 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': title ? undefined : 'true', role: title ? 'img' : undefined, 'aria-label': title,
  }, h('path', { d: P[name] || P.info }));
}

const EMBLEM = 'M6 0h7v1h-7zM5 1h2v1h-2zM12 1h2v1h-2zM5 2h1v3h-1zM13 2h1v3h-1zM6 4h1v1h-1zM12 4h1v1h-1zM6 5h7v1h-7zM1 6h3v1h-3zM7 6h5v3h-5zM15 6h3v1h-3zM0 7h2v3h-2zM3 7h1v1h-1zM15 7h1v1h-1zM17 7h2v3h-2zM6 9h7v1h-7zM1 10h17v1h-17zM2 11h4v1h-4zM7 11h5v1h-5zM13 11h4v1h-4zM6 12h2v1h-2zM9 12h1v3h-1zM11 12h2v1h-2zM5 13h2v1h-2zM12 13h2v1h-2zM5 14h1v2h-1zM13 14h1v2h-1z';
/** El emblema de Necodemicon: el pulpo pixelado. */
export const Emblem = ({ size = 24 }) => html`<svg width=${size} height=${size} viewBox="-2.5 -4 24 24" shape-rendering="crispEdges" class="emblem" aria-hidden="true"><path fill="currentColor" d=${EMBLEM} /></svg>`;

/** El cultista. `vortex`: invocando. */
export const Mage = ({ size = 120, vortex = false, class: cls }) => html`<img class=${cx('mage', cls)} src=${vortex ? '/brand/mago-vortice.png' : '/brand/mago.png'} width=${size} alt="" draggable=${false} />`;

const MARKS = {
  claude: ['#d97757', 'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4'],
  opencode: ['#5ee87a', 'M9 4.5H5v15h4M15 4.5h4v15h-4M12 9v6'],
  codex: ['#8b9dff', 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM8.5 9.5l2.5 2.5-2.5 2.5M13 14.5h3'],
  gemini: ['#6aa5ff', 'M12 3c.8 5 4 8.2 9 9-5 .8-8.2 4-9 9-.8-5-4-8.2-9-9 5-.8 8.2-4 9-9z'],
  qwen: ['#8f7bff', 'M11.5 4a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM14.5 15l5 5'],
  copilot: ['#c79bff', 'M5 12.5V9.5C5 6.5 7 5 9 5s3 1 3 3c0-2 1-3 3-3s4 1.5 4 4.5v3M4 12.5h16v4c-2 2-5 3-8 3s-6-1-8-3zM9.5 14.5v2M14.5 14.5v2'],
  grok: ['#d6dbe6', 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM6.5 17.5l11-11'],
  kilo: ['#f2e85c', 'M7 4v16M17 4l-8 8 8 8'],
  kiro: ['#a274ff', 'M6 20v-9a6 6 0 0 1 12 0v9l-3-2-3 2-3-2zM10 10.5v1M14 10.5v1'],
  kimi: ['#5aa9ff', 'M15.5 4a8 8 0 1 0 4.5 12.5A6.5 6.5 0 0 1 15.5 4z'],
  vibe: ['#ff8f3a', 'M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0'],
  muse: ['#3d8bff', 'M6.5 8.5c-3.5 0-3.5 7 0 7 3 0 4.5-3.5 5.5-3.5s2.5 3.5 5.5 3.5c3.5 0 3.5-7 0-7-3 0-4.5 3.5-5.5 3.5S9.5 8.5 6.5 8.5z'],
  openharness: ['#40d4c8', 'M12 3l7.5 4.3v9.4L12 21l-7.5-4.3V7.3zM12 12l7.5-4.7M12 12v9M12 12L4.5 7.3'],
};
// Herramientas del equipo (página Herramientas).
const TOOL_MARKS = {
  sops: ['#4f9cf9', 'M5.5 11h13v9.5h-13zM8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
  age: ['#9ad66b', 'M14.5 3.5a6 6 0 1 1-4.3 10.2L9 15H7v2H5v2.5H3V17l6.2-6.2A6 6 0 0 1 14.5 3.5zM16 8h.01'],
  gopass: ['#6cc4c4', 'M14.5 3.5a6 6 0 1 1-4.3 10.2L9 15H7v2H5v2.5H3V17l6.2-6.2A6 6 0 0 1 14.5 3.5zM16 8h.01'],
  infisical: ['#e6c34a', 'M12 3 4.5 6v5.5c0 4.5 3 8 7.5 9.5 4.5-1.5 7.5-5 7.5-9.5V6zM9 12l2 2 4-4'],
  openbao: ['#7d8cff', 'M12 3 4.5 6v5.5c0 4.5 3 8 7.5 9.5 4.5-1.5 7.5-5 7.5-9.5V6zM9 12l2 2 4-4'],
  homebrew: ['#f2a93b', 'M6 9h10v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M7 5.5c1-1.2 2.6-1.2 3.5 0 1-1.2 2.6-1.2 3.5 0'],
  git: ['#f0653f', 'M6 3.5v11M18 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 20.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9.5a9 9 0 0 1-9 9'],
  gh: ['#c9d1d9', 'M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21'],
  docker: ['#3ea2f0', 'M3 13h18c-.6 4.2-4.2 7-9 7s-8.4-2.8-9-7zM5.5 13V9.5h3V13M8.5 13V9.5h3V13M11.5 13V9.5h3V13M8.5 9.5V6h3v3.5'],
  node: ['#6cc24a', 'M12 2.5l8.5 4.9v9.2L12 21.5l-8.5-4.9V7.4zM12 8.5v7M9 10.5l3-2 3 2'],
  nvm: ['#e9d44a', 'M12 3l9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5'],
  pnpm: ['#f9ad00', 'M4 4h4.5v4.5H4zM9.75 4h4.5v4.5h-4.5zM15.5 4H20v4.5h-4.5zM15.5 9.75H20v4.5h-4.5zM9.75 15.5h4.5V20h-4.5zM4 15.5h4.5V20H4zM15.5 15.5H20V20h-4.5z'],
  python: ['#5a9fd4', 'M12 3c-3 0-4.5 1-4.5 3v2.5H12v1H6c-2 0-3 1.5-3 4s1 4 3 4h1.5V15c0-1.5 1-2.5 2.5-2.5h4.5c1.5 0 2.5-1 2.5-2.5V6c0-2-1.5-3-4.5-3zM12 21c3 0 4.5-1 4.5-3v-2.5H12v-1h6c2 0 3-1.5 3-4s-1-4-3-4h-1.5V9'],
  uv: ['#de5fe9', 'M13 2 4.5 13.5H12L11 22l8.5-11.5H12z'],
  java: ['#f08a24', 'M5 10h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M9 3c-1 1 1 2 0 3.5M12.5 3c-1 1 1 2 0 3.5'],
  maven: ['#e2445f', 'M4 20 20 4M8 16c2-6 6-9 12-12-1 6-4 10-12 12z'],
  go: ['#2ec5e8', 'M2.5 10h5M4 13h3.5M15.5 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z'],
  gitai: ['#9b8cff', 'M6 3.5v11M6 20.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM15 4l1.2 2.8L19 8l-2.8 1.2L15 12l-1.2-2.8L11 8l2.8-1.2z'],
  cloudflared: ['#f6821f', 'M7 18h10.5a3.5 3.5 0 0 0 .4-7A6 6 0 0 0 6.4 9.6 4.2 4.2 0 0 0 7 18z'],
  tailscale: ['#d6d3e3', 'M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M12 19h.01M5 19h.01M19 19h.01'],
  ngrok: ['#5fa8ff', 'M4 12h16M14 6l6 6-6 6M4 6v12'],
};
export const hasMark = (id) => Object.hasOwn(TOOL_MARKS, id);
export const ToolMark = ({ id, size = 36 }) => {
  const [color, d] = TOOL_MARKS[id] || ['#a78bfa', P.tool];
  return html`<span class="mark" style=${`--c:${color};width:${size}px;height:${size}px`}><svg width=${size * 0.56} height=${size * 0.56} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${d} /></svg></span>`;
};

/** El color de marca de un asistente (la camiseta de su personaje en la oficina, por ejemplo). */
export const markColor = (id) => (MARKS[id] || ['#a78bfa'])[0];

export const AssistantMark = ({ id, size = 36 }) => {
  const [color, d] = MARKS[id] || ['#a78bfa', P.bot];
  return html`<span class="mark" style=${`--c:${color};width:${size}px;height:${size}px`}><svg width=${size * 0.56} height=${size * 0.56} viewBox="0 0 24 24" fill=${id === 'gemini' ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${d} /></svg></span>`;
};

const CLIENT_MARKS = [['claude|anthropic', 'claude'], ['opencode', 'opencode'], ['codex', 'codex'], ['gemini', 'gemini'], ['qwen', 'qwen'], ['copilot', 'copilot'], ['grok', 'grok'], ['kimi', 'kimi'], ['kilo', 'kilo'], ['kiro', 'kiro'], ['vibe|mistral', 'vibe']].map(([re, id]) => [new RegExp(re, 'i'), id]);
/** La marca de un cliente MCP (ChatGPT, Claude…): la del asistente si se conoce; si no, sus iniciales. */
export function ClientMark({ name = '', size = 26 }) {
  const id = CLIENT_MARKS.find(([re]) => re.test(name))?.[1];
  if (id) return html`<${AssistantMark} id=${id} size=${size} />`;
  const initials = String(name).split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  return html`<span class="mark mark-text" style=${`--c:#8e83a5;width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px`}>${initials}</span>`;
}

/** Icono de un proyecto: iniciales sobre un color estable. */
/** Las iniciales del proyecto sobre un color propio, o la imagen de su perfil si la tiene (`src`). */
export function ProjectIcon({ name, size = 32, src }) {
  if (src) return html`<img class="project-icon" src=${src} alt="" width=${size} height=${size} style=${`width:${size}px;height:${size}px`} />`;
  const words = String(name || '?').replace(/[^\p{L}\p{N}\s-]/gu, '').split(/[\s-]+/).filter(Boolean);
  const text = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toUpperCase();
  const hue = [...String(name)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
  return html`<span class="project-icon" style=${`width:${size}px;height:${size}px;font-size:${size * 0.38}px;--h:${hue}`} aria-hidden="true">${text}</span>`;
}

export const KINDS = {
  agents: { name: 'Agentes', one: 'agente', icon: 'bot', what: 'Especialistas a los que delegar: arquitectura, revisión, pruebas…' },
  skills: { name: 'Skills', one: 'skill', icon: 'wand', what: 'Procedimientos que el asistente sigue cuando la tarea los necesita' },
  prompts: { name: 'Prompts', one: 'prompt', icon: 'prompt', what: 'Encargos listos para lanzar con un clic o con /nombre' },
  rules: { name: 'Reglas', one: 'regla', icon: 'rule', what: 'Normas que el asistente tiene siempre presentes' },
  mcps: { name: 'MCP', one: 'servidor MCP', icon: 'plug', what: 'Conexiones con herramientas y datos externos' },
  hooks: { name: 'Hooks', one: 'hook', icon: 'hook', what: 'Comandos que se ejecutan solos cuando el asistente hace algo' },
  tools: { name: 'Herramientas', one: 'herramienta', icon: 'tool', what: 'Scripts del proyecto que podéis ejecutar tú y la IA' },
  components: { name: 'Componentes', one: 'componente', icon: 'cube', what: 'Piezas de código probadas para reutilizar' },
};
