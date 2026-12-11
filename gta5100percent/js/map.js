// Leaflet map: tile styles, markers, clustering, popups, next-nearest, route.
import { makeTransform } from './transform.js';
import { shapeSvg, uiIcon } from './icons.js';
import { h, toast, copyText, debounce, fmtNum } from './ui.js';
import { isTickable, characterMatches, isLayerOn, passesLayerFilter, ownersOf } from './progress.js';

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
// Ocean colour of each known style so the area outside the tiles blends in.
const BACKDROP = { atlas: '#0fa8d2', satellite: '#143d6b', road: '#1862ad', uv: '#0a0c14' };

const money = (v) => (typeof v === 'number' ? `$${fmtNum(v)}` : String(v));
const fmtCoord = (n) => (Math.round(n * 10) / 10).toFixed(1);

export function createMap(ctx, el, toolsEl) {
  const L = globalThis.L;
  if (!L) return null;
  const { data, store } = ctx;
  const T = data.config.tiles || {};
  const NZ = T.maxZoom ?? 7;
  const W = T.width || 11008, H = T.height || 11008;
  const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

  // ---- transform ----------------------------------------------------------
  let transform;
  let transformError = null;
  function buildTransform() {
    transformError = null;
    const custom = store.get().calibration?.points;
    for (const pts of [custom, data.config.calibration?.points]) {
      if (!pts) continue;
      try { transform = makeTransform(pts); return; } catch (err) { transformError = err.message; }
    }
    // Last resort so the app still opens: stretch worldBounds over the image.
    const b = data.config.worldBounds || { minX: -7000, maxX: 8000, minY: -5500, maxY: 9500 };
    transform = makeTransform([
      { world: { x: b.minX, y: b.maxY }, pixel: { x: 0, y: 0 } },
      { world: { x: b.maxX, y: b.maxY }, pixel: { x: W, y: 0 } },
      { world: { x: b.minX, y: b.minY }, pixel: { x: 0, y: H } },
    ]);
  }
  buildTransform();

  // ---- map + tiles --------------------------------------------------------
  const map = L.map(el, {
    crs: L.CRS.Simple,
    minZoom: 1,
    maxZoom: NZ + 2,
    zoomSnap: 0.5,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 90,
    zoomControl: false,
    attributionControl: false,
    maxBoundsViscosity: 0.7,
  });
  const px2ll = (px, py) => map.unproject([px, py], NZ);
  const world2ll = (x, y) => { const [px, py] = transform.toPixel(x, y); return px2ll(px, py); };
  const ll2world = (ll) => { const p = map.project(ll, NZ); return transform.toWorld(p.x, p.y); };
  const imageBounds = L.latLngBounds(px2ll(0, H), px2ll(W, 0));
  map.setMaxBounds(imageBounds.pad(1)); // room for a tall popup above markers on the north coast
  // The island sits in the middle of a lot of ocean: frame the land, not the whole image.
  const landBounds = imageBounds.pad(-0.17);
  map.on('popupopen', () => el.parentElement.classList.add('has-popup'));
  map.on('popupclose', () => el.parentElement.classList.remove('has-popup'));
  map.createPane('overlayTiles').style.zIndex = 250;
  map.createPane('routePane').style.zIndex = 450;
  map.getPane('routePane').style.pointerEvents = 'none';

  const GtaTiles = L.TileLayer.extend({
    // Files are named {z}-{x}_{y}.ext, not the usual z/x/y folders.
    getTileUrl(c) { return `${this.options.path}/${c.z}-${c.x}_${c.y}.${this.options.ext}`; },
  });
  const styles = (T.styles || []).filter((s) => s && s.id && s.path);
  const baseStyles = styles.filter((s) => !s.overlay);
  const overlayStyles = styles.filter((s) => s.overlay);
  const tileLayers = {};
  for (const s of styles) {
    tileLayers[s.id] = new GtaTiles('', {
      path: s.path, ext: s.ext || 'png',
      tileSize: T.size || 256,
      minZoom: 0, maxZoom: NZ + 2,
      minNativeZoom: T.minZoom ?? 0, maxNativeZoom: NZ,
      bounds: imageBounds, noWrap: true, keepBuffer: 3,
      errorTileUrl: BLANK,
      pane: s.overlay ? 'overlayTiles' : 'tilePane',
    });
  }
  // If config names the wrong file extension (tiles re-encoded as webp, say),
  // find the one that exists by probing the single zoom-0 tile. Local only.
  for (const s of styles) {
    const layer = tileLayers[s.id];
    const tryExt = (list) => {
      const ext = list.shift();
      if (!ext) return;
      const img = new Image();
      img.onload = () => { if (layer.options.ext !== ext) { layer.options.ext = ext; layer.redraw(); } };
      img.onerror = () => tryExt(list);
      img.src = `${s.path}/${T.minZoom ?? 0}-0_0.${ext}`;
    };
    tryExt([...new Set([layer.options.ext, 'webp', 'png', 'jpg', 'avif'])]);
  }

  let currentBase = null;
  function applyStyle() {
    const st = store.get().settings;
    const want = baseStyles.find((s) => s.id === st.mapStyle) || baseStyles.find((s) => s.id === T.defaultStyle) || baseStyles[0];
    if (want && currentBase !== want.id) {
      if (currentBase) map.removeLayer(tileLayers[currentBase]);
      tileLayers[want.id].addTo(map);
      currentBase = want.id;
      el.style.background = want.background || BACKDROP[want.id] || '#0a0c14';
    }
    for (const s of overlayStyles) {
      const on = !!st.overlays[s.id];
      if (on && !map.hasLayer(tileLayers[s.id])) tileLayers[s.id].addTo(map);
      if (!on && map.hasLayer(tileLayers[s.id])) map.removeLayer(tileLayers[s.id]);
    }
  }

  // ---- markers ------------------------------------------------------------
  const entries = new Map();      // marker id -> entry
  const byLayer = {};             // layer id -> entry[]
  const containers = {};          // layer id -> { group, polys, clustered }
  let pinned = null;              // id whose popup is open: never filtered out from under you
  let openEntry = null;
  const iconCache = new Map();
  const layerHasRequired = Object.fromEntries(data.layers.map((l) => [l.id, (data.markersByLayer[l.id] || []).some((m) => m.required && isTickable(m))]));

  const layerOn = (id) => isLayerOn(data.layerById[id], store.get().settings);
  const isCollected = (m) => isTickable(m) && !!store.get().collected[m.id];

  function passes(m) {
    const st = store.get().settings;
    if (m.id === pinned) return true;
    if (st.hideCollected && isCollected(m)) return false;
    return passesLayerFilter(m, st.layerFilters[m.layer]);
  }

  function iconFor(m) {
    const layer = data.layerById[m.layer];
    const collected = isCollected(m);
    const dim = !characterMatches(m, store.get().settings.character);
    const key = `${m.layer}|${collected ? 1 : 0}|${m.unverified ? 1 : 0}|${dim ? 1 : 0}|${m.info ? 1 : 0}|${m.easyPick ? 1 : 0}`;
    let icon = iconCache.get(key);
    if (!icon) {
      icon = L.divIcon({
        html: shapeSvg(layer.shape, layer.colour, { size: 30, collected, unverified: !!m.unverified }),
        className: `mk${dim ? ' mk-dim' : ''}${collected ? ' mk-done' : ''}${m.info ? ' mk-info' : ''}${m.easyPick ? ' mk-easy' : ''}`,
        iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -12],
      });
      iconCache.set(key, icon);
    }
    return icon;
  }

  function makeGroup(layer) {
    const clustered = store.get().settings.cluster && typeof L.markerClusterGroup === 'function';
    if (!clustered) return { group: L.layerGroup(), clustered: false };
    const group = L.markerClusterGroup({
      maxClusterRadius: 46,
      disableClusteringAtZoom: 6,
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: false,
      chunkedLoading: true,
      iconCreateFunction: (c) => L.divIcon({
        html: `<span class="cl" style="--c:${layer.colour}">${shapeSvg(layer.shape, layer.colour, { size: 20 })}<b>${c.getChildCount()}</b></span>`,
        className: 'cl-wrap', iconSize: [52, 30], iconAnchor: [26, 15],
      }),
    });
    return { group, clustered: true };
  }

  function buildEntries() {
    for (const layer of data.layers) {
      const list = data.markersByLayer[layer.id] || [];
      byLayer[layer.id] = list.map((m) => {
        const marker = L.marker(world2ll(m.x, m.y), { icon: iconFor(m), title: m.name || m.id, alt: m.name || m.id, keyboard: true, riseOnHover: true });
        const e = { m, marker, poly: null, shown: false };
        marker.bindPopup(() => buildPopup(e), { className: 'gta-popup', maxWidth: 340, minWidth: 264, autoPanPaddingTopLeft: [16, 76], autoPanPaddingBottomRight: [64, 24] });
        marker.on('popupopen', () => { pinned = m.id; openEntry = e; });
        marker.on('popupclose', () => {
          if (pinned === m.id) pinned = null;
          if (openEntry === e) openEntry = null;
          refreshLayer(m.layer);
        });
        if (m.shape === 'polygon' && m.points) {
          e.poly = L.polygon(m.points.map(([x, y]) => world2ll(x, y)), { color: layer.colour, weight: 2, dashArray: m.unverified ? '6 6' : null, fillColor: layer.colour, fillOpacity: 0.16, interactive: false });
        }
        entries.set(m.id, e);
        return e;
      });
      containers[layer.id] = { ...makeGroup(layer), polys: L.layerGroup() };
    }
  }

  function refreshLayer(layerId) {
    const c = containers[layerId];
    if (!c) return;
    const on = layerOn(layerId);
    const add = [], remove = [];
    for (const e of byLayer[layerId]) {
      const want = on && passes(e.m);
      if (want && !e.shown) add.push(e);
      else if (!want && e.shown) remove.push(e);
    }
    if (c.clustered) {
      if (remove.length) c.group.removeLayers(remove.map((e) => e.marker));
      if (add.length) c.group.addLayers(add.map((e) => e.marker));
    } else {
      for (const e of remove) c.group.removeLayer(e.marker);
      for (const e of add) c.group.addLayer(e.marker);
    }
    for (const e of remove) { e.shown = false; if (e.poly) c.polys.removeLayer(e.poly); }
    for (const e of add) { e.shown = true; if (e.poly) c.polys.addLayer(e.poly); }
    for (const g of [c.polys, c.group]) {
      if (on && !map.hasLayer(g)) map.addLayer(g);
      else if (!on && map.hasLayer(g)) map.removeLayer(g);
    }
  }

  function refreshAll({ icons = false } = {}) {
    if (icons) for (const e of entries.values()) e.marker.setIcon(iconFor(e.m));
    for (const layer of data.layers) refreshLayer(layer.id);
    if (route.start) drawRoute();
  }

  /** Throw the containers away and rebuild (cluster toggle, recalibration). */
  function rebuildContainers({ reposition = false } = {}) {
    map.closePopup();
    for (const layer of data.layers) {
      const c = containers[layer.id];
      map.removeLayer(c.group);
      map.removeLayer(c.polys);
      c.polys.clearLayers();
      for (const e of byLayer[layer.id]) {
        e.shown = false;
        if (reposition) {
          e.marker.setLatLng(world2ll(e.m.x, e.m.y));
          if (e.poly) e.poly.setLatLngs(e.m.points.map(([x, y]) => world2ll(x, y)));
        }
      }
      Object.assign(c, makeGroup(layer));
    }
    refreshAll();
  }

  // ---- popup --------------------------------------------------------------
  function chip(text, cls = '') { return h('span', { class: `chip ${cls}` }, text); }

  function buildPopup(e) {
    const { m } = e;
    const s = store.get();
    const layer = data.layerById[m.layer];
    const tickable = isTickable(m);
    const collected = isCollected(m);
    const chars = m.character == null ? [] : (Array.isArray(m.character) ? m.character : [m.character]);

    const chips = [];
    for (const c of chars) chips.push(chip(c === 'any' ? 'Any character' : c, `chip-char chip-${String(c).toLowerCase()}`));
    if (m.required) chips.push(chip('Counts for 100%', 'chip-good'));
    else if (tickable && layerHasRequired[m.layer]) chips.push(chip('Optional', 'chip-plain'));
    if (m.easyPick) chips.push(chip('Easy pick', 'chip-good'));
    if (m.subtype) chips.push(chip(String(m.subtype).replace(/-/g, ' ')));
    if (m.time) chips.push(chip(m.time, 'chip-warn'));
    if (m.underwater) chips.push(chip('Underwater', 'chip-water'));
    if (m.needsAircraft) chips.push(chip('Needs aircraft', 'chip-warn'));
    if (m.info) chips.push(chip('Info only'));

    const rows = [];
    const row = (k, v) => rows.push(h('div', { class: 'pp-row' }, h('dt', null, k), h('dd', null, v)));
    if (m.giver) row('Given by', m.giver);
    if (m.requires) row('Requires', m.requires);
    if (m.needs) row('Needed', m.needs);
    const owners = ownersOf(m);
    if (owners.length) row('Buyer', owners.join(', '));
    if (m.price != null && m.price !== '') row('Price', money(m.price));
    if (m.income != null && m.income !== '') row('Income', typeof m.income === 'number' ? `${money(m.income)} a week` : String(m.income));

    const tick = tickable ? h('label', { class: `pp-tick${collected ? ' is-done' : ''}` },
      h('input', { type: 'checkbox', checked: collected, onchange: (ev) => ctx.actions.setCollected(m.id, ev.target.checked, { fromPopup: true }) }),
      h('span', { class: 'tickbox', html: uiIcon('check', 18) }),
      h('span', null, layer.group === 'story-collectibles' || layer.group === 'extras' ? 'Collected' : 'Done')) : null;

    const coordText = `${fmtCoord(m.x)}, ${fmtCoord(m.y)}${typeof m.z === 'number' ? `, ${fmtCoord(m.z)}` : ''}`;
    const copyBtn = h('button', { class: 'btn btn-small', type: 'button', html: `${uiIcon('copy', 16)}<span>Copy</span>`, 'aria-label': 'Copy coordinates',
      onclick: async () => { const ok = await copyText(coordText); toast(ok ? `Copied ${coordText}` : 'Could not copy. Select the numbers by hand.', { timeout: 2500, slot: 'copy' }); } });

    const note = h('textarea', { class: 'pp-note', rows: 2, placeholder: 'Your note', 'aria-label': 'Personal note', maxlength: 2000 });
    note.value = s.notes[m.id] || '';
    let noteStarted = false;
    note.addEventListener('input', () => {
      if (!noteStarted) { store.checkpoint(`Note on ${m.name || m.id}`); noteStarted = true; }
      const text = note.value;
      store.patch((st) => { if (text.trim()) st.notes[m.id] = text; else delete st.notes[m.id]; }, { note: m.id });
    });
    // Keyboard shortcuts must not fire while typing, and Leaflet must not eat keys.
    note.addEventListener('keydown', (ev) => { if (ev.key !== 'Escape') ev.stopPropagation(); });

    const achs = data.achievementsFor(m);
    const achRow = achs.length ? h('div', { class: 'pp-ach' }, h('span', { class: 'pp-label' }, 'Counts toward'),
      achs.map((a) => (a.missing ? chip(a.name) : h('button', { class: 'link-chip', type: 'button', onclick: () => ctx.actions.openAchievement(a.id) }, a.name)))) : null;

    // 100% checklist lines this marker feeds (e.g. a hobby): tick them right here.
    const lines = (Array.isArray(m.checklist) ? m.checklist : []).map((id) => data.completionItemById[id]).filter(Boolean);
    const lineRow = lines.length ? h('div', { class: 'pp-lines' }, h('span', { class: 'pp-label' }, lines.length === 1 ? '100% checklist line' : '100% checklist lines'),
      lines.map(({ item }) => h('label', { class: 'step-tick' },
        h('input', { type: 'checkbox', checked: !!s.completion[item.id], onchange: (ev) => ctx.actions.setCompletion(item.id, ev.target.checked) }),
        h('span', { class: 'tickbox', html: uiIcon('check', 16) }),
        h('span', { class: 'step-text' }, item.text || item.id)))) : null;

    return h('div', { class: 'pp' },
      h('div', { class: 'pp-head' },
        h('span', { class: 'pp-glyph', html: shapeSvg(layer.shape, layer.colour, { size: 34, unverified: !!m.unverified }) }),
        h('div', null, h('h3', null, m.name || m.id), h('div', { class: 'pp-sub' }, [layer.name, m.region].filter(Boolean).join(' · ')))),
      chips.length ? h('div', { class: 'pp-chips' }, chips) : null,
      m.tip ? h('p', { class: 'pp-tip' }, m.tip) : null,
      rows.length ? h('dl', { class: 'pp-rows' }, rows) : null,
      m.unverified ? h('p', { class: 'pp-unverified' }, h('b', null, 'Unverified spot. '), m.sourceNote || 'Only one source, or estimated from a description.') : null,
      tick,
      h('div', { class: 'pp-coords' }, h('code', null, coordText), copyBtn),
      lineRow,
      note,
      achRow,
      h('div', { class: 'pp-actions' },
        h('button', { class: 'btn btn-primary', type: 'button', html: `${uiIcon('next', 18)}<span>Next nearest</span>`, onclick: () => nextNearest(m.id) })),
    );
  }

  // ---- focusing -----------------------------------------------------------
  function padding() {
    return isMobile() ? { paddingTopLeft: [24, 80], paddingBottomRight: [24, 110] } : { paddingTopLeft: [40, 80], paddingBottomRight: [80, 40] };
  }

  function focusMarker(id, { zoom = true } = {}) {
    const e = entries.get(id);
    if (!e) return false;
    map.closePopup();
    pinned = id;
    if (!layerOn(e.m.layer)) store.setSettings((st) => { st.layersOn[e.m.layer] = true; });
    else refreshLayer(e.m.layer);
    const c = containers[e.m.layer];
    const open = () => e.marker.openPopup();
    const visible = !c.clustered || c.group.getVisibleParent(e.marker) === e.marker;
    if (visible) {
      const target = zoom ? Math.max(map.getZoom(), 5) : map.getZoom();
      map.once('moveend', open);
      map.setView(e.marker.getLatLng(), target, { animate: !reducedMotion() });
      // setView to the same place fires no moveend.
      setTimeout(() => { if (!e.marker.isPopupOpen()) { map.off('moveend', open); open(); } }, 450);
    } else {
      c.group.zoomToShowLayer(e.marker, open);
    }
    return true;
  }

  function candidates() {
    const st = store.get().settings;
    const out = [];
    for (const layer of data.layers) {
      if (!layerOn(layer.id)) continue;
      for (const e of byLayer[layer.id]) {
        const { m } = e;
        if (!isTickable(m) || isCollected(m)) continue;
        if (!passesLayerFilter(m, st.layerFilters[m.layer])) continue;
        if (!characterMatches(m, st.character)) continue;
        out.push(e);
      }
    }
    return out;
  }

  function nextNearest(fromId) {
    const from = entries.get(fromId)?.m;
    if (!from) return;
    let best = null, bestD = Infinity;
    for (const e of candidates()) {
      if (e.m.id === fromId) continue;
      const d = Math.hypot(e.m.x - from.x, e.m.y - from.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) { toast('Nothing left to collect in the layers you have on.', { timeout: 3500, slot: 'next' }); return; }
    focusMarker(best.m.id, { zoom: false });
  }

  function fitWorld(points, { maxZoom = 6 } = {}) {
    if (!points.length) return;
    const b = L.latLngBounds(points.map(([x, y]) => world2ll(x, y)));
    map.fitBounds(b.pad(0.12), { maxZoom, animate: !reducedMotion(), ...padding() });
  }

  function fitLayers(layerIds, { uncollectedOnly = true } = {}) {
    const all = layerIds.flatMap((id) => byLayer[id] || []).filter((e) => passesLayerFilter(e.m, store.get().settings.layerFilters[e.m.layer]));
    const todo = all.filter((e) => isTickable(e.m) && !isCollected(e.m));
    const pick = uncollectedOnly && todo.length ? todo : all;
    fitWorld(pick.flatMap((e) => (e.m.points ? e.m.points : [[e.m.x, e.m.y]])));
  }

  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- route mode ---------------------------------------------------------
  const route = { active: false, start: null, layer: L.layerGroup().addTo(map) };
  const routeChip = h('div', { class: 'route-chip', hidden: true });
  el.parentElement.append(routeChip);

  function setRouteMode(on) {
    route.active = on;
    if (!on) { route.start = null; route.layer.clearLayers(); }
    el.classList.toggle('picking', on && !route.start);
    renderRouteChip();
    syncTools();
  }

  function drawRoute() {
    route.layer.clearLayers();
    if (!route.start) return renderRouteChip();
    let left = candidates();
    const capped = left.length > 400;
    let [cx, cy] = route.start;
    const order = [];
    let dist = 0;
    while (left.length && order.length < 400) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < left.length; i++) {
        const d = Math.hypot(left[i].m.x - cx, left[i].m.y - cy);
        if (d < bd) { bd = d; bi = i; }
      }
      const [e] = left.splice(bi, 1);
      order.push(e); dist += bd; cx = e.m.x; cy = e.m.y;
    }
    const lls = [world2ll(...route.start), ...order.map((e) => e.marker.getLatLng())];
    L.polyline(lls, { pane: 'routePane', color: '#0b0d1a', weight: 7, opacity: 0.75, interactive: false }).addTo(route.layer);
    L.polyline(lls, { pane: 'routePane', color: '#ffd166', weight: 3, dashArray: '2 8', lineCap: 'round', interactive: false }).addTo(route.layer);
    L.marker(lls[0], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'route-start', html: uiIcon('target', 26), iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(route.layer);
    if (order.length <= 120) {
      order.forEach((e, i) => L.marker(e.marker.getLatLng(), { interactive: false, keyboard: false, zIndexOffset: -500,
        icon: L.divIcon({ className: 'route-n', html: `<b>${i + 1}</b>`, iconSize: [26, 18], iconAnchor: [-8, 22] }) }).addTo(route.layer));
    }
    route.info = { stops: order.length, km: dist / 1000, capped };
    renderRouteChip();
  }

  function renderRouteChip() {
    routeChip.hidden = !route.active;
    if (!route.active) return;
    routeChip.replaceChildren();
    if (!route.start) {
      routeChip.append(h('span', null, 'Route: tap the map where you are standing.'));
    } else {
      const i = route.info;
      routeChip.append(h('span', null,
        h('b', null, i.stops ? `${i.stops} stop${i.stops === 1 ? '' : 's'}, about ${i.km.toFixed(1)} km` : 'Nothing left in the visible layers'),
        i.stops ? ' in a straight line. Rough nearest-first order, not the best possible route.' : '',
        i.capped ? ' Showing the first 400.' : ''),
      h('button', { class: 'btn btn-small', type: 'button', onclick: () => { route.start = null; route.layer.clearLayers(); el.classList.add('picking'); renderRouteChip(); } }, 'New start'));
    }
    routeChip.append(h('button', { class: 'btn btn-small', type: 'button', onclick: () => setRouteMode(false) }, 'End route'));
  }

  map.on('click', (ev) => {
    if (ctx.calibrating?.()) return;
    if (route.active && !route.start) {
      route.start = ll2world(ev.latlng);
      el.classList.remove('picking');
      drawRoute();
    }
  });

  // ---- on-map tools -------------------------------------------------------
  const tools = {};
  function toolBtn(name, label, iconName, onClick) {
    const b = h('button', { class: 'tool', type: 'button', title: label, 'aria-label': label, html: uiIcon(iconName, 22), onclick: onClick });
    tools[name] = b;
    return b;
  }

  function buildTools() {
    if (!toolsEl) return;
    const styleBar = h('div', { class: 'stylebar', role: 'group', 'aria-label': 'Map style' });
    for (const s of baseStyles) {
      const b = h('button', { class: 'seg', type: 'button', dataset: { style: s.id }, onclick: () => store.setSettings((st) => { st.mapStyle = s.id; }) }, s.name || s.id);
      tools[`style:${s.id}`] = b;
      styleBar.append(b);
    }
    for (const s of overlayStyles) {
      const b = h('button', { class: 'seg seg-overlay', type: 'button', onclick: () => store.setSettings((st) => { st.overlays[s.id] = !st.overlays[s.id]; }) }, `+ ${s.name || s.id}`);
      tools[`overlay:${s.id}`] = b;
      styleBar.append(b);
    }
    const column = h('div', { class: 'toolcol', role: 'group', 'aria-label': 'Map tools' },
      toolBtn('zin', 'Zoom in', 'plus', () => map.zoomIn(1)),
      toolBtn('zout', 'Zoom out', 'minus', () => map.zoomOut(1)),
      toolBtn('fit', 'Fit the whole island', 'fit', () => map.fitBounds(landBounds, padding())),
      toolBtn('hide', 'Hide collected (H)', 'eyeOff', () => ctx.actions.toggleHideCollected()),
      toolBtn('cluster', 'Group nearby markers', 'cluster', () => store.setSettings((st) => { st.cluster = !st.cluster; })),
      toolBtn('route', 'Rough route through what is left', 'route', () => setRouteMode(!route.active)));
    toolsEl.append(styleBar, column);
  }

  function syncTools() {
    const st = store.get().settings;
    for (const s of baseStyles) tools[`style:${s.id}`]?.setAttribute('aria-pressed', String(currentBase === s.id));
    for (const s of overlayStyles) tools[`overlay:${s.id}`]?.setAttribute('aria-pressed', String(!!st.overlays[s.id]));
    tools.hide?.setAttribute('aria-pressed', String(!!st.hideCollected));
    tools.cluster?.setAttribute('aria-pressed', String(!!st.cluster));
    tools.route?.setAttribute('aria-pressed', String(route.active));
    if (tools.cluster) tools.cluster.disabled = typeof L.markerClusterGroup !== 'function';
  }

  // ---- state changes ------------------------------------------------------
  let last = {};
  const remember = () => { const st = store.get().settings; last = { cluster: st.cluster, character: st.character, cal: JSON.stringify(store.get().calibration) }; };

  function refreshOpenPopup(refocus) {
    if (!openEntry || !openEntry.marker.isPopupOpen()) return;
    openEntry.marker.getPopup().setContent(buildPopup(openEntry));
    if (refocus) openEntry.marker.getPopup().getElement()?.querySelector('.pp-tick input')?.focus({ preventScroll: true });
  }

  store.subscribe((state, change) => {
    if (change.kind === 'quiet' || change.viewOnly || change.kind === 'storage') return;
    const st = state.settings;
    const calNow = JSON.stringify(state.calibration);
    if (calNow !== last.cal) {
      buildTransform();
      rebuildContainers({ reposition: true });
    }
    if (change.kind === 'settings') {
      applyStyle();
      if (st.cluster !== last.cluster) rebuildContainers();
      refreshAll({ icons: st.character !== last.character });
    } else if (change.kind === 'progress' && change.markerIds) {
      for (const id of change.markerIds) {
        const e = entries.get(id);
        if (!e) continue;
        e.marker.setIcon(iconFor(e.m));
        refreshLayer(e.m.layer);
      }
      if (route.start) drawRoute();
      refreshOpenPopup(change.fromPopup);
    } else {
      refreshAll({ icons: true });
      refreshOpenPopup(false);
    }
    remember();
    syncTools();
  });

  // ---- boot ---------------------------------------------------------------
  buildEntries();
  buildTools();
  applyStyle();
  const view = store.get().settings.view;
  if (view && Array.isArray(view.c) && typeof view.z === 'number') map.setView(view.c, view.z, { animate: false });
  else map.fitBounds(landBounds, { animate: false });
  refreshAll();
  remember();
  syncTools();
  map.on('moveend', debounce(() => {
    const c = map.getCenter();
    store.setSettings((st) => { st.view = { c: [Math.round(c.lat * 1000) / 1000, Math.round(c.lng * 1000) / 1000], z: map.getZoom() }; }, { viewOnly: true });
  }, 600));

  return {
    map, entries, imageBounds,
    get transform() { return transform; },
    get transformError() { return transformError; },
    world2ll, ll2world,
    ll2pixel: (ll) => { const p = map.project(ll, NZ); return [p.x, p.y]; },
    pixel2ll: px2ll,
    focusMarker, nextNearest, fitLayers, fitWorld,
    closePopup: () => map.closePopup(),
    hasOpenPopup: () => !!openEntry,
    cycleStyle() {
      const i = baseStyles.findIndex((s) => s.id === currentBase);
      const next = baseStyles[(i + 1) % baseStyles.length];
      if (next) store.setSettings((st) => { st.mapStyle = next.id; });
      return next?.name;
    },
    setRouteMode, routeActive: () => route.active,
    invalidate: () => map.invalidateSize({ animate: false }),
  };
}
