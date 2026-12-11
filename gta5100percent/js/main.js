// Boot, wiring, keyboard shortcuts, backup dialogs.
import { createStore, detectStorage, defaultState, exportPayload, exportFileName, parseImport, diffStates, mergeStates, STORAGE_KEY } from './state.js';
import { loadData } from './data.js';
import { createMap } from './map.js';
import { initLayersTab } from './sidebar.js';
import { initAchievementsTab, initCompletionTab } from './achievements.js';
import { initCalibration } from './calibrate.js';
import { initSearch } from './search.js';
import { achievementTotals, completionStatus, isTickable } from './progress.js';
import { h, toast, openDialog, downloadText, fmtPct } from './ui.js';
import { uiIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const TABS = ['layers', 'achievements', 'completion'];
const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

const SHORTCUTS = [
  ['/', 'Search'], ['1  2  3', 'Map layers, Achievements, 100%'], ['H', 'Hide or show collected markers'],
  ['M', 'Next map style'], ['Esc', 'Close popup, search or route'], ['Ctrl+Z', 'Undo the last change (up to 10)'], ['?', 'This list'],
];

function fatal(message, detail) {
  const boot = $('boot');
  boot.hidden = false;
  boot.classList.add('boot-error');
  boot.replaceChildren(h('h2', null, 'The tracker could not start'), h('p', null, message), detail ? h('pre', null, detail) : null);
}

async function boot() {
  const store = createStore({ storage: detectStorage() });
  const root = document.documentElement;
  const app = $('app');

  let data;
  try {
    data = await loadData();
  } catch (err) {
    fatal(location.protocol === 'file:'
      ? 'Browsers block local files from loading each other. Start the little server instead: run "npm run dev" (or "python -m http.server") in this folder and open the address it prints.'
      : 'data/config.json or data/layers.json could not be loaded.', String(err.message || err));
    return;
  }

  const ctx = { data, store, actions: {}, map: null, calibrating: () => false };

  // ---- static button faces ------------------------------------------------
  $('btn-collapse').innerHTML = uiIcon('panel');
  $('btn-expand').innerHTML = uiIcon('panel', 22);
  $('search-ico').innerHTML = uiIcon('search', 18);
  $('btn-export').innerHTML = `${uiIcon('download', 16)}<span>Export</span>`;
  $('btn-settings').innerHTML = `${uiIcon('gear', 16)}<span>Settings</span>`;

  // ---- layout: sidebar width, collapse, drawer ----------------------------
  function applyChrome() {
    const st = store.get().settings;
    root.classList.toggle('big-text', !!st.bigText);
    $('btn-bigtext').setAttribute('aria-pressed', String(!!st.bigText));
    app.style.setProperty('--sbw', `${Math.max(300, Math.min(680, st.sidebarWidth))}px`);
    app.classList.toggle('is-collapsed', !!st.sidebarCollapsed);
    $('btn-expand').hidden = !st.sidebarCollapsed;
  }
  applyChrome();

  // ---- map ----------------------------------------------------------------
  try {
    ctx.map = createMap(ctx, $('map'), $('maptools'));
  } catch (err) {
    console.error(err);
    ctx.map = null;
  }
  if (ctx.map) $('boot').hidden = true;
  else fatal('The map library did not load (vendor/leaflet is missing or broken). The checklists on the left still work.');

  // ---- tabs ---------------------------------------------------------------
  const tabs = {
    layers: initLayersTab(ctx, $('tab-layers')),
    achievements: initAchievementsTab(ctx, $('tab-achievements')),
    completion: initCompletionTab(ctx, $('tab-completion')),
  };
  let currentTab = TABS.includes(store.get().settings.tab) ? store.get().settings.tab : 'layers';

  function showTab(name, { focus = false } = {}) {
    currentTab = name;
    for (const t of TABS) {
      $(`tab-${t}`).hidden = t !== name;
      const b = $(`tabbtn-${t}`);
      b.setAttribute('aria-selected', String(t === name));
      b.tabIndex = t === name ? 0 : -1;
    }
    tabs[name].render();
    if (store.get().settings.tab !== name) store.setSettings((st) => { st.tab = name; }, { viewOnly: true });
    if (focus) $(`tabbtn-${name}`).focus();
  }

  function openSidebar() {
    if (isMobile()) { if (app.dataset.drawer === 'peek') setDrawer('half'); }
    else if (store.get().settings.sidebarCollapsed) store.setSettings((st) => { st.sidebarCollapsed = false; });
  }

  for (const t of TABS) $(`tabbtn-${t}`).addEventListener('click', () => { showTab(t); openSidebar(); });
  document.querySelector('.tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = TABS.indexOf(currentTab) + (e.key === 'ArrowRight' ? 1 : -1);
    showTab(TABS[(i + TABS.length) % TABS.length], { focus: true });
  });
  document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => { showTab(b.dataset.goto); openSidebar(); }));

  // ---- HUD ----------------------------------------------------------------
  function renderHud() {
    const state = store.get();
    const a = achievementTotals(data, state);
    $('hud-ach').textContent = a.total ? a.done : '-';
    $('hud-ach-total').textContent = `/${a.total || 77}`;
    $('hud-ach-bar').style.width = `${a.total ? a.done / a.total * 100 : 0}%`;
    const c = data.completion ? completionStatus(data, state) : null;
    $('hud-pct').textContent = c ? (Math.round(c.percent * 10) / 10).toFixed(1) : '-';
    $('hud-pct-bar').style.width = `${c ? c.percent : 0}%`;
    const n = store.undoCount;
    const undo = $('btn-undo');
    undo.disabled = n === 0;
    undo.innerHTML = `${uiIcon('undo', 16)}<span>Undo${n ? ` (${n})` : ''}</span>`;
  }

  // ---- drawer (phones) ----------------------------------------------------
  function setDrawer(mode) {
    app.dataset.drawer = mode;
    $('sidebar').style.height = '';
  }
  {
    const handle = $('drawer-handle');
    const sidebar = $('sidebar');
    let drag = null;
    handle.addEventListener('pointerdown', (e) => {
      if (!isMobile()) return;
      drag = { y: e.clientY, h: sidebar.getBoundingClientRect().height, moved: false };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dy = drag.y - e.clientY;
      if (Math.abs(dy) > 6) drag.moved = true;
      if (drag.moved) { sidebar.classList.add('dragging'); sidebar.style.height = `${Math.max(72, Math.min(window.innerHeight * 0.94, drag.h + dy))}px`; }
    });
    const end = () => {
      if (!drag) return;
      sidebar.classList.remove('dragging');
      if (!drag.moved) setDrawer(app.dataset.drawer === 'peek' ? 'half' : 'peek');
      else {
        const frac = sidebar.getBoundingClientRect().height / window.innerHeight;
        setDrawer(frac < 0.28 ? 'peek' : frac < 0.72 ? 'half' : 'full');
      }
      drag = null;
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDrawer(app.dataset.drawer === 'peek' ? 'half' : 'peek'); } });
  }

  // ---- resizer + collapse (desktop) ---------------------------------------
  {
    const rz = $('resizer');
    let startX = null, startW = 0;
    rz.addEventListener('pointerdown', (e) => { startX = e.clientX; startW = $('sidebar').getBoundingClientRect().width; rz.setPointerCapture(e.pointerId); document.body.classList.add('resizing'); });
    rz.addEventListener('pointermove', (e) => {
      if (startX === null) return;
      app.style.setProperty('--sbw', `${Math.max(300, Math.min(680, startW + e.clientX - startX))}px`);
    });
    const done = () => {
      if (startX === null) return;
      startX = null;
      document.body.classList.remove('resizing');
      const w = Math.round($('sidebar').getBoundingClientRect().width);
      store.setSettings((st) => { st.sidebarWidth = w; });
      ctx.map?.invalidate();
    };
    rz.addEventListener('pointerup', done);
    rz.addEventListener('pointercancel', done);
    rz.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      store.setSettings((st) => { st.sidebarWidth = Math.max(300, Math.min(680, st.sidebarWidth + (e.key === 'ArrowRight' ? 24 : -24))); });
      ctx.map?.invalidate();
    });
    $('btn-collapse').addEventListener('click', () => store.setSettings((st) => { st.sidebarCollapsed = true; }));
    $('btn-expand').addEventListener('click', () => store.setSettings((st) => { st.sidebarCollapsed = false; }));
  }

  // ---- actions shared across modules --------------------------------------
  const undo = () => {
    const label = store.undo();
    if (label) toast(`Undone: ${label}`, { timeout: 3500, slot: 'undo', actionLabel: store.undoCount ? 'Undo more' : null, onAction: undo });
    else toast('Nothing to undo.', { timeout: 2000, slot: 'undo' });
  };

  Object.assign(ctx.actions, {
    setCollected(id, on, detail = {}) {
      const m = data.markerById[id];
      if (!m || !isTickable(m)) return;
      store.commit(`${on ? 'Ticked' : 'Unticked'} ${m.name || id}`, (s) => { if (on) s.collected[id] = true; else delete s.collected[id]; }, { markerIds: [id], ...detail });
    },
    setCompletion(id, on) {
      const text = data.completionItemById[id]?.item.text || id;
      store.commit(`${on ? 'Ticked' : 'Unticked'} ${text}`, (s) => { if (on) s.completion[id] = true; else delete s.completion[id]; });
    },
    toggleHideCollected() {
      store.setSettings((st) => { st.hideCollected = !st.hideCollected; });
      toast(store.get().settings.hideCollected ? 'Collected markers hidden.' : 'Collected markers shown.', { timeout: 1800, slot: 'hide' });
    },
    revealMap() { if (isMobile()) setDrawer('peek'); },
    focusMarker(id) {
      if (!ctx.map) { toast('The map is not available.', { slot: 'map' }); return; }
      ctx.actions.revealMap();
      ctx.map.focusMarker(id);
    },
    openAchievement(id) {
      showTab('achievements');
      openSidebar();
      if (!tabs.achievements.open(id)) toast('That achievement is not in the data yet.', { timeout: 3000 });
    },
    openCompletionItem(groupId, itemId) {
      showTab('completion');
      openSidebar();
      tabs.completion.open(groupId, itemId);
    },
    /** Turn on only these layers, fit the map to what is left in them. */
    showOnly(ids, { label = '', hideCollected, fit = true } = {}) {
      const st0 = store.get().settings;
      const before = { layersOn: { ...st0.layersOn }, hideCollected: st0.hideCollected };
      store.setSettings((st) => {
        for (const l of data.layers) st.layersOn[l.id] = ids.includes(l.id);
        if (typeof hideCollected === 'boolean') st.hideCollected = hideCollected;
      });
      ctx.actions.revealMap();
      if (fit && ctx.map) ctx.map.fitLayers(ids);
      const missing = ids.filter((id) => !data.markersByLayer[id]?.length).length;
      toast(`Showing only: ${label || 'selected layers'}${missing ? ` (${missing} layer${missing === 1 ? ' has' : 's have'} no data yet)` : ''}`, {
        slot: 'layers', timeout: 9000, actionLabel: 'Restore layers',
        onAction: () => store.setSettings((st) => { st.layersOn = before.layersOn; st.hideCollected = before.hideCollected; }),
      });
    },
    searchFocused() { if (isMobile()) setDrawer('full'); },
  });

  const calibration = initCalibration(ctx, $('calpanel'), $('cal-chip'));
  ctx.calibrating = () => calibration.active();
  const search = initSearch(ctx, $('search'), $('search-results'));

  // ---- backup: export / import / reset ------------------------------------
  function doExport() {
    downloadText(exportFileName(), JSON.stringify(exportPayload(store.get()), null, 2));
    toast('Backup downloaded.', { timeout: 2500, slot: 'io' });
  }

  function nameOf(id) { return data.markerById[id]?.name || id; }
  function sample(ids, n = 6) {
    if (!ids.length) return null;
    return h('span', { class: 'diff-sample' }, ids.slice(0, n).map(nameOf).join(', '), ids.length > n ? ` and ${ids.length - n} more` : '');
  }

  function previewImport(incoming, exportedAt, fileName) {
    const current = store.get();
    const d = diffStates(current, incoming);
    const unknown = Object.keys(incoming.collected).filter((id) => !data.markerById[id]).length;
    const line = (label, plus, minus, extra) => h('tr', null, h('th', { scope: 'row' }, label),
      h('td', { class: plus ? 'plus' : '' }, plus ? `+${plus}` : '0'), h('td', { class: minus ? 'minus' : '' }, minus ? `-${minus}` : '0'), h('td', null, extra));
    const nothing = !d.collected.added.length && !d.collected.removed.length && !d.completion.added.length && !d.completion.removed.length
      && !d.notes.added.length && !d.notes.removed.length && !d.notes.changed.length && !d.achievements.changed.length && !d.ending && !d.calibrationChanged && !d.settingsChanged;
    const content = h('div', { class: 'import-preview' },
      h('p', null, h('b', null, fileName), exportedAt ? ` · exported ${new Date(exportedAt).toLocaleString()}` : ''),
      nothing ? h('p', { class: 'note' }, 'This backup is identical to what you have now.') : h('table', { class: 'diff' },
        h('thead', null, h('tr', null, h('th', null, 'If you replace'), h('th', null, 'Gained'), h('th', null, 'Lost'), h('th', null, ''))),
        h('tbody', null,
          line('Markers ticked', d.collected.added.length, d.collected.removed.length, sample(d.collected.removed.length ? d.collected.removed : d.collected.added)),
          line('100% items', d.completion.added.length, d.completion.removed.length, null),
          line('Notes', d.notes.added.length, d.notes.removed.length, d.notes.changed.length ? `${d.notes.changed.length} rewritten` : null),
          h('tr', null, h('th', { scope: 'row' }, 'Achievements'), h('td', { colspan: 3 }, d.achievements.changed.length ? `${d.achievements.changed.length} differ: ${d.achievements.changed.slice(0, 5).map((id) => data.achById[id]?.name || id).join(', ')}${d.achievements.changed.length > 5 ? '...' : ''}` : 'no change')),
          d.ending ? h('tr', null, h('th', { scope: 'row' }, 'Ending'), h('td', { colspan: 3 }, `${d.ending.from} becomes ${d.ending.to}`)) : null,
          d.calibrationChanged ? h('tr', null, h('th', { scope: 'row' }, 'Calibration'), h('td', { colspan: 3 }, incoming.calibration ? 'replaced by the one in the file' : 'your saved calibration would be removed')) : null,
          d.settingsChanged ? h('tr', null, h('th', { scope: 'row' }, 'View settings'), h('td', { colspan: 3 }, 'replaced by the ones in the file')) : null)),
      unknown ? h('p', { class: 'facts' }, `${unknown} ticked id${unknown === 1 ? ' is' : 's are'} not in the current data. They are kept anyway, in case the data comes back.`) : null,
      h('p', { class: 'facts' }, h('b', null, 'Replace'), ' makes this device match the file exactly. ', h('b', null, 'Merge'), ' only adds: anything ticked here or in the file stays ticked, and your settings stay. Either can be undone.'));
    openDialog({ title: 'Import progress', content, wide: true, actions: [
      { label: 'Cancel' },
      { label: 'Merge', disabled: nothing, onClick: () => { store.replace('Import (merge)', mergeStates(current, incoming)); toast('Backup merged in.', { actionLabel: 'Undo', onAction: undo, slot: 'undo' }); } },
      { label: 'Replace', kind: 'primary', disabled: nothing, onClick: () => { store.replace('Import (replace)', incoming); toast('Progress replaced from the backup.', { actionLabel: 'Undo', onAction: undo, slot: 'undo' }); } },
    ] });
  }

  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { state, exportedAt } = parseImport(await file.text());
      previewImport(state, exportedAt, file.name);
    } catch (err) {
      openDialog({ title: 'Could not import', content: h('p', null, err.message), actions: [{ label: 'OK', kind: 'primary' }] });
    }
  });

  function confirmReset() {
    const input = h('input', { type: 'text', class: 'confirm-input', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Type RESET to confirm', placeholder: 'RESET' });
    const n = Object.keys(store.get().collected).length;
    const dlg = openDialog({ title: 'Reset all progress', content: h('div', null,
      h('p', null, `This clears every tick (${n} marker${n === 1 ? '' : 's'}), every note, every achievement and 100% tick, and the ending. View settings and calibration stay.`),
      h('p', { class: 'facts' }, 'You can undo it right after, but an export is the real safety net.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', html: `${uiIcon('download', 16)}<span>Export a backup first</span>`, onclick: doExport })),
      h('label', { class: 'confirm-label' }, 'Type RESET to confirm', input)),
    actions: [
      { label: 'Cancel' },
      { label: 'Reset everything', kind: 'danger', disabled: true, onClick: () => {
        const cur = store.get();
        store.replace('Reset all progress', { ...defaultState(), settings: cur.settings, calibration: cur.calibration });
        toast('All progress cleared.', { actionLabel: 'Undo', onAction: undo, slot: 'undo', timeout: 12000 });
      } },
    ] });
    input.addEventListener('input', () => { dlg.buttons[1].disabled = input.value.trim() !== 'RESET'; });
    input.focus();
  }

  function openShortcuts() {
    openDialog({ title: 'Keyboard shortcuts', content: h('dl', { class: 'keys' }, SHORTCUTS.map(([k, v]) => [h('dt', null, h('kbd', null, k)), h('dd', null, v)])), actions: [{ label: 'Close', kind: 'primary' }] });
  }

  function openSettings() {
    const st = store.get().settings;
    const sw = (label, checked, onChange, hint) => h('label', { class: 'switch switch-block' },
      h('input', { type: 'checkbox', checked, onchange: (e) => onChange(e.target.checked) }), h('span', { class: 'switch-track' }),
      h('span', null, label, hint ? h('span', { class: 'switch-hint' }, hint) : null));
    const baseStyles = (data.config.tiles?.styles || []).filter((s) => !s.overlay);
    const styleSel = h('select', { 'aria-label': 'Map style', onchange: (e) => store.setSettings((s) => { s.mapStyle = e.target.value; }) },
      baseStyles.map((s) => h('option', { value: s.id, selected: (st.mapStyle || data.config.tiles.defaultStyle) === s.id }, s.name || s.id)));
    let dlg;
    const content = h('div', { class: 'settings' },
      h('section', null, h('h3', null, 'Display'),
        sw('Big text', st.bigText, (v) => store.setSettings((s) => { s.bigText = v; }), 'for reading from across the desk'),
        sw('Group nearby markers', st.cluster, (v) => store.setSettings((s) => { s.cluster = v; }), 'clusters when zoomed out'),
        sw('Hide collected markers', st.hideCollected, (v) => store.setSettings((s) => { s.hideCollected = v; })),
        h('label', { class: 'field' }, h('span', null, 'Map style'), styleSel)),
      h('section', null, h('h3', null, 'Backup'),
        h('p', { class: 'facts' }, store.persistent ? `Progress saves itself in this browser (localStorage key "${STORAGE_KEY}"). It is per device and per address, so export now and then.` : 'This browser is not letting the page save. Progress only lives in this tab: export before you close it.'),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn', type: 'button', html: `${uiIcon('download', 16)}<span>Export</span>`, onclick: doExport }),
          h('button', { class: 'btn', type: 'button', html: `${uiIcon('upload', 16)}<span>Import</span>`, onclick: () => { dlg.close(); $('import-file').click(); } }),
          h('button', { class: 'btn btn-danger', type: 'button', onclick: () => { dlg.close(); confirmReset(); } }, 'Reset'))),
      h('section', null, h('h3', null, 'Map alignment'),
        h('p', { class: 'facts' }, 'If markers sit a little off their real spots, recalibrate: pick three places on the map and type their in-game coordinates.'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', html: `${uiIcon('target', 16)}<span>Calibration mode</span>`, onclick: () => { dlg.close(); calibration.toggle(true); } }))),
      h('section', null, h('h3', null, 'Shortcuts'),
        h('dl', { class: 'keys' }, SHORTCUTS.map(([k, v]) => [h('dt', null, h('kbd', null, k)), h('dd', null, v)]))),
      h('p', { class: 'facts' }, 'No account, no network. Everything on this page is served from your own machine.'));
    dlg = openDialog({ title: 'Settings', content, wide: true, actions: [{ label: 'Done', kind: 'primary' }] });
  }

  $('btn-undo').addEventListener('click', undo);
  $('btn-export').addEventListener('click', doExport);
  $('btn-settings').addEventListener('click', openSettings);
  $('btn-bigtext').addEventListener('click', () => store.setSettings((st) => { st.bigText = !st.bigText; }));

  // ---- storage warnings ---------------------------------------------------
  function syncStorageBanner() {
    const b = $('storage-banner');
    b.hidden = store.persistent;
    if (!store.persistent) {
      b.replaceChildren(h('span', null, 'This browser will not let the page save. Progress lives only in this tab: export before you close it.'),
        h('button', { class: 'btn btn-small', type: 'button', onclick: doExport }, 'Export now'));
    }
  }
  syncStorageBanner();
  if (store.loadError && store.persistent) {
    toast(`Your saved progress could not be read, so this is a fresh start. The unreadable copy is kept under "${STORAGE_KEY}.corrupt".`, { timeout: 0, kind: 'warn' });
  }

  // ---- re-render on change ------------------------------------------------
  let queued = false;
  store.subscribe((_, change) => {
    if (change.kind === 'storage') { syncStorageBanner(); return; }
    if (change.viewOnly || change.kind === 'quiet') return;
    if (change.kind === 'progress' && !change.undo) {
      toast(change.label, { actionLabel: 'Undo', onAction: undo, slot: 'undo', timeout: 7000 });
    }
    applyChrome();
    calibration.syncChip();
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      renderHud();
      tabs[currentTab].render();
      ctx.map?.invalidate();
    });
  });

  // ---- keyboard -----------------------------------------------------------
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    const typing = t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) && !(t instanceof HTMLInputElement && /^(checkbox|radio|button)$/.test(t.type));
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      if (typing) { t.blur(); return; }
      if (ctx.map?.hasOpenPopup()) ctx.map.closePopup();
      else if (calibration.active()) calibration.toggle(false);
      else if (ctx.map?.routeActive()) ctx.map.setRouteMode(false);
      else if (isMobile()) setDrawer('peek');
      return;
    }
    if (typing) return;
    const k = e.key.toLowerCase();
    if (e.key === '/') { e.preventDefault(); openSidebar(); search.focus(); }
    else if (e.key === '1' || e.key === '2' || e.key === '3') { showTab(TABS[Number(e.key) - 1]); openSidebar(); }
    else if (k === 'h') ctx.actions.toggleHideCollected();
    else if (k === 'm' && ctx.map) { const name = ctx.map.cycleStyle(); if (name) toast(`Map style: ${name}`, { timeout: 1500, slot: 'style' }); }
    else if (e.key === '?') openShortcuts();
  });

  window.addEventListener('resize', () => ctx.map?.invalidate());

  showTab(currentTab);
  renderHud();
  // Handy when poking at it from the console. Not used by the app itself.
  window.gta5tracker = ctx;
}

boot().catch((err) => {
  console.error(err);
  fatal('Something went wrong while starting.', String(err?.stack || err));
});
