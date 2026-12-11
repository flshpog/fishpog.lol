// Inline SVG only: marker shapes (distinct by shape AND colour) and UI glyphs.

const esc = (s) => String(s).replace(/[^#\w(),.% -]/g, '');

function poly(n, r, rot = -90, cx = 12, cy = 12) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (rot + (360 / n) * i) * Math.PI / 180;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

function starPoints(outer, inner) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = (-90 + 36 * i) * Math.PI / 180;
    pts.push(`${(12 + r * Math.cos(a)).toFixed(2)},${(12 + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

// Every shape is drawn in a 24x24 box and filled with `currentColor`-free
// explicit fills so it can be cached as a string.
const SHAPES = {
  circle: () => '<circle cx="12" cy="12" r="7.5"/>',
  square: () => '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
  diamond: () => '<polygon points="12,3.2 20.8,12 12,20.8 3.2,12"/>',
  triangle: () => '<polygon points="12,3.8 21,19.4 3,19.4"/>',
  'triangle-down': () => '<polygon points="12,20.2 21,4.6 3,4.6"/>',
  hexagon: () => `<polygon points="${poly(6, 8.8, 0)}"/>`,
  pentagon: () => `<polygon points="${poly(5, 8.8)}"/>`,
  star: () => `<polygon points="${starPoints(9.6, 4.2)}"/>`,
  cross: () => '<path d="M6.2 3.6 12 9.4l5.8-5.8 2.6 2.6L14.6 12l5.8 5.8-2.6 2.6L12 14.6l-5.8 5.8-2.6-2.6L9.4 12 3.6 6.2z"/>',
  plus: () => '<path d="M9.4 3.6h5.2v5.8h5.8v5.2h-5.8v5.8H9.4v-5.8H3.6V9.4h5.8z"/>',
  drop: () => '<path d="M12 2.8c3.2 4.3 6.4 7.7 6.4 11.4a6.4 6.4 0 0 1-12.8 0C5.6 10.5 8.8 7.100 12 2.8z"/>',
  shield: () => '<path d="M12 3.2 19.6 6v5.6c0 4.6-3 7.7-7.600 9.4-4.6-1.700-7.600-4.800-7.600-9.400V6z"/>',
  flag: () => '<path d="M5 3.200h2.400v1.400h11.800l-2.900 4.300 2.900 4.300H7.400v7.600H5z"/>',
  ring: () => '<path fill-rule="evenodd" d="M12 3.6a8.400 8.400 0 1 1 0 16.800 8.400 8.400 0 0 1 0-16.800zm0 4.600a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 0 0 0-7.600z"/>',
  bolt: () => '<polygon points="14.2,2.6 5.2,13.4 10.8,13.4 9.200,21.4 18.8,10.2 13,10.2"/>',
  leaf: () => '<path d="M19.800 3.800c.6 8.200-2.300 14.200-9.400 14.600L7.200 21l-1.900-1.600 2.500-2.800C5.600 10.800 10.800 4.800 19.800 3.800z"/>',
};

export const SHAPE_NAMES = Object.keys(SHAPES);

/**
 * Marker glyph. `collected` fades it and adds a check, `unverified` adds a
 * dashed ring, `dim` (character filter) greys it out.
 */
export function shapeSvg(shape, colour, { size = 26, collected = false, unverified = false } = {}) {
  const body = (SHAPES[shape] || SHAPES.circle)();
  const c = esc(colour || '#ffffff');
  const ring = unverified
    ? '<circle cx="16" cy="16" r="14.2" fill="none" stroke="#0b0d1a" stroke-width="3.2"/><circle cx="16" cy="16" r="14.2" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-dasharray="3.4 3"/>'
    : '';
  const check = collected
    ? '<circle cx="24.5" cy="24.5" r="6.5" fill="#0b0d1a"/><circle cx="24.5" cy="24.5" r="5.3" fill="#5fd068"/><path d="M21.700 24.600l2 2 3.600-4" fill="none" stroke="#06210b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true" focusable="false">${ring}`
    + `<g transform="translate(4 4)" fill="${c}" stroke="#0b0d1a" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke"${collected ? ' opacity="0.42"' : ''}>${body}</g>${check}</svg>`;
}

const UI = {
  check: '<path d="M4.5 12.500l5 5 10-11"/>',
  chevron: '<path d="M9 5.500l6.500 6.500-6.500 6.500"/>',
  gear: '<circle cx="12" cy="12" r="3.200"/><path d="M12 2.800v3M12 18.200v3M2.800 12h3M18.200 12h3M5.500 5.500l2.100 2.100M16.400 16.400l2.100 2.100M5.500 18.500l2.100-2.100M16.400 7.600l2.100-2.100"/>',
  search: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5.500 5.500"/>',
  close: '<path d="M5.500 5.500l13 13M18.500 5.500l-13 13"/>',
  undo: '<path d="M8.500 5 4 9.500 8.500 14"/><path d="M4.500 9.500h9a6 6 0 0 1 0 12h-3"/>',
  route: '<circle cx="5.500" cy="18.500" r="2.300"/><circle cx="18.500" cy="5.500" r="2.300"/><path d="M7.800 18.500H15a3.500 3.500 0 0 0 0-7H9a3.500 3.500 0 0 1 0-7h7.200"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="1.500"/><path d="M15.500 8.500v-3a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3"/>',
  download: '<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 19.500h14"/>',
  upload: '<path d="M12 15.500v-11M7.500 8.500 12 4l4.500 4.500M5 19.500h14"/>',
  next: '<path d="M4 12h13M12.500 6.500 18 12l-5.500 5.500"/><path d="M20.500 5v14"/>',
  panel: '<rect x="3.500" y="4.500" width="17" height="15" rx="1.500"/><path d="M9.500 4.500v15"/>',
  map: '<path d="M9 4.500 3.500 6.500v13l5.500-2 6 2 5.500-2v-13l-5.500 2zM9 4.500v13M15 6.500v13"/>',
  target: '<circle cx="12" cy="12" r="6.500"/><path d="M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5"/>',
  lock: '<rect x="5.500" y="10.500" width="13" height="9.500" rx="1.500"/><path d="M8.500 10.500v-3a3.500 3.500 0 0 1 7 0v3"/>',
  cluster: '<circle cx="8" cy="9" r="3.500"/><circle cx="16.500" cy="8" r="2.500"/><circle cx="14" cy="16.500" r="3.500"/>',
  eye: '<path d="M2.500 12s3.500-6.500 9.500-6.500 9.500 6.500 9.500 6.500-3.500 6.500-9.500 6.500S2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
  eyeOff: '<path d="M4 4l16 16M9.800 5.800A9 9 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a16 16 0 0 1-2.800 3.500M6.200 7.700A15 15 0 0 0 2.500 12s3.500 6.500 9.500 6.500a9 9 0 0 0 3.700-.8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.300 9.300a2.800 2.800 0 1 1 3.900 2.600c-.8.4-1.200 1-1.200 1.900"/><path d="M12 17.200v.1"/>',
};

export function uiIcon(name, size = 20) {
  return `<svg class="ico" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${UI[name] || ''}</svg>`;
}
