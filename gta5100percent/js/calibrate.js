// Calibration mode: live world coordinates under the cursor, replace any of
// the three calibration points by clicking the map and typing the in-game
// coordinates, saved to localStorage, with a "copy config JSON" button.
import { h, toast, copyText } from './ui.js';
import { uiIcon } from './icons.js';
import { makeTransform, residuals } from './transform.js';

const r1 = (n) => (Math.round(n * 10) / 10).toFixed(1);

export function initCalibration(ctx, panel, chip) {
  const { data, store } = ctx;
  const L = globalThis.L;
  let active = false;
  let picking = null;   // index of the point being replaced
  let draft = null;     // { index, pixel:{x,y} } once the map was clicked
  let error = null;
  let live = null;
  const layer = L && ctx.map ? L.layerGroup() : null;

  const configPoints = () => data.config.calibration?.points || [];
  const points = () => store.get().calibration?.points || configPoints();
  const isCustom = () => !!store.get().calibration;

  function syncChip() {
    const provisional = !!data.config.calibration?.provisional && !isCustom();
    const broken = ctx.map?.transformError;
    chip.hidden = !(provisional || broken) || active;
    chip.replaceChildren(h('span', { html: uiIcon('target', 18) }),
      h('span', null, broken ? 'Calibration is broken. Markers are only roughly placed. Fix' : 'Provisional calibration: markers may sit off their real spots. Calibrate'));
  }

  function drawPoints() {
    if (!layer) return;
    layer.clearLayers();
    if (!active) return;
    points().forEach((p, i) => {
      L.marker(ctx.map.pixel2ll(p.pixel.x, p.pixel.y), { interactive: false, keyboard: false, zIndexOffset: 2000,
        icon: L.divIcon({ className: 'cal-pt', html: `${uiIcon('target', 34)}<b>${i + 1}</b>`, iconSize: [34, 34], iconAnchor: [17, 17] }) }).addTo(layer);
    });
    if (draft) {
      L.marker(ctx.map.pixel2ll(draft.pixel.x, draft.pixel.y), { interactive: false, keyboard: false, zIndexOffset: 2100,
        icon: L.divIcon({ className: 'cal-pt cal-pt-new', html: `${uiIcon('target', 34)}<b>${draft.index + 1}</b>`, iconSize: [34, 34], iconAnchor: [17, 17] }) }).addTo(layer);
    }
  }

  function configJson() {
    const cfg = JSON.parse(JSON.stringify(data.config));
    cfg.calibration = { ...cfg.calibration, provisional: false, points: points().map((p) => ({ name: p.name || '', world: { x: p.world.x, y: p.world.y }, pixel: { x: p.pixel.x, y: p.pixel.y } })) };
    return JSON.stringify(cfg, null, 2);
  }

  function savePoint(index, next) {
    const pts = points().map((p) => JSON.parse(JSON.stringify(p)));
    pts[index] = next;
    try {
      makeTransform(pts); // throws if the three points do not make a triangle
    } catch (err) {
      error = err.message;
      return render();
    }
    error = null; draft = null; picking = null;
    store.commit(`Calibration point ${index + 1} replaced`, (s) => { s.calibration = { points: pts, savedAt: new Date().toISOString() }; });
    toast('Calibration saved on this device. Copy the config JSON to make it permanent.', { timeout: 5000, slot: 'cal' });
  }

  function draftForm() {
    const old = points()[draft.index];
    const name = h('input', { type: 'text', value: old.name || '', 'aria-label': 'Landmark name', placeholder: 'Landmark name' });
    const wx = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'World X', placeholder: 'World X' });
    const wy = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'World Y', placeholder: 'World Y' });
    const form = h('form', { class: 'cal-form', onsubmit: (e) => {
      e.preventDefault();
      const x = Number(wx.value.trim().replace(',', '.')), y = Number(wy.value.trim().replace(',', '.'));
      if (wx.value.trim() === '' || wy.value.trim() === '' || !Number.isFinite(x) || !Number.isFinite(y)) { error = 'Type the in-game world X and Y as numbers.'; return render(); }
      savePoint(draft.index, { name: name.value.trim(), world: { x, y }, pixel: { x: Math.round(draft.pixel.x * 10) / 10, y: Math.round(draft.pixel.y * 10) / 10 } });
    } },
      h('p', null, `Point ${draft.index + 1}: map spot picked at pixel ${r1(draft.pixel.x)}, ${r1(draft.pixel.y)}. Now type the in-game world coordinates of that exact spot.`),
      name, h('div', { class: 'cal-xy' }, wx, wy),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save point'),
        h('button', { class: 'btn', type: 'button', onclick: () => { draft = null; picking = null; error = null; render(); } }, 'Cancel')));
    for (const i of [name, wx, wy]) i.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    setTimeout(() => wx.focus(), 0);
    return form;
  }

  function render() {
    syncChip();
    panel.hidden = !active;
    document.getElementById('map')?.classList.toggle('picking-cal', active && picking !== null && !draft);
    drawPoints();
    if (!active) return;
    const pts = points();
    let checks = [];
    try { checks = residuals(ctx.map.transform, data.config.calibration?.checkPoints || []); } catch { checks = []; }
    live = h('div', { class: 'cal-live', 'aria-live': 'off' }, 'Move over the map to read coordinates');

    const parts = [
      h('header', { class: 'cal-head' }, h('h2', null, 'Calibration'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close calibration', html: uiIcon('close'), onclick: () => api.toggle(false) })),
      live,
      h('p', { class: 'facts' }, isCustom() ? 'Using the calibration saved on this device.' : `Using data/config.json${data.config.calibration?.provisional ? ' (marked provisional)' : ''}.`),
      error ? h('p', { class: 'cal-error', role: 'alert' }, error) : null,
      draft ? draftForm() : h('ol', { class: 'cal-points' }, pts.map((p, i) => h('li', { class: picking === i ? 'is-picking' : '' },
        h('div', { class: 'cal-pt-text' },
          h('b', null, p.name || `Point ${i + 1}`),
          h('span', null, `world ${r1(p.world.x)}, ${r1(p.world.y)}`),
          h('span', null, `pixel ${r1(p.pixel.x)}, ${r1(p.pixel.y)}`)),
        h('button', { class: 'btn btn-small', type: 'button', 'aria-pressed': String(picking === i), onclick: () => { picking = picking === i ? null : i; error = null; render(); } }, picking === i ? 'Cancel' : 'Replace')))),
      picking !== null && !draft ? h('p', { class: 'cal-hint' }, `Now click the exact spot on the map for point ${picking + 1}. Zoom in first for accuracy.`) : null,
      checks.length ? h('details', { class: 'cal-checks' }, h('summary', null, `Check landmarks: worst error ${r1(Math.max(...checks.map((c) => c.worldError)))} units`),
        h('ul', null, checks.map((c) => h('li', null, `${c.name || 'landmark'}: ${r1(c.worldError)} units (${r1(c.pixelError)} px)`)))) : null,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-small', type: 'button', html: `${uiIcon('copy', 16)}<span>Copy config JSON</span>`,
          onclick: async () => { const ok = await copyText(configJson()); toast(ok ? 'Copied. Paste it over data/config.json.' : 'Could not copy from this browser.', { timeout: 4000, slot: 'cal' }); } }),
        isCustom() ? h('button', { class: 'btn btn-small', type: 'button', onclick: () => { store.commit('Calibration reset to config.json', (s) => { s.calibration = null; }); } }, 'Back to config.json') : null),
    ];
    panel.replaceChildren(...parts.filter(Boolean));
  }

  if (ctx.map && layer) {
    layer.addTo(ctx.map.map);
    const show = (ll) => {
      if (!active || !live) return;
      const [x, y] = ctx.map.ll2world(ll);
      const [px, py] = ctx.map.ll2pixel(ll);
      live.replaceChildren(h('span', null, 'World ', h('b', null, `${r1(x)}, ${r1(y)}`)), h('span', null, 'Pixel ', h('b', null, `${r1(px)}, ${r1(py)}`)));
    };
    ctx.map.map.on('mousemove', (e) => show(e.latlng));
    ctx.map.map.on('click', (e) => {
      if (!active) return;
      show(e.latlng);
      if (picking === null || draft) return;
      const [px, py] = ctx.map.ll2pixel(e.latlng);
      draft = { index: picking, pixel: { x: px, y: py } };
      render();
    });
  }

  chip.addEventListener('click', () => api.toggle(true));
  store.subscribe((_, change) => { if (change.kind === 'progress' || change.kind === 'replace') render(); });

  const api = {
    active: () => active,
    toggle(on = !active) {
      if (!ctx.map) { toast('The map did not load, so there is nothing to calibrate.', { slot: 'cal' }); return; }
      active = on;
      if (!on) { picking = null; draft = null; error = null; }
      else { ctx.map.setRouteMode(false); ctx.actions.revealMap(); }
      render();
    },
    syncChip,
  };
  render();
  return api;
}
