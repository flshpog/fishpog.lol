// "Map layers" tab: view controls, presets, character filter, grouped layers.
import { h, keepFocus } from './ui.js';
import { shapeSvg, uiIcon } from './icons.js';
import { GROUPS } from './data.js';
import { layerStats, isLayerOn, ownersOf, isTickable } from './progress.js';

export const PRESETS = [
  { id: 'sweep', name: 'Collectible sweep', layers: ['spaceship', 'letter-scraps', 'under-the-bridge', 'knife-flights', 'stunt-jumps', 'peyote-land', 'peyote-air', 'peyote-sea', 'nuclear-waste', 'sonar-dock'] },
  { id: 'close-shave', name: 'Close Shave run', layers: ['under-the-bridge', 'knife-flights'] },
  { id: 'crypto', name: 'Cryptozoologist hunt', layers: ['peyote-land', 'peyote-air'] },
  { id: 'humans', name: 'Humans of Los Santos', layers: ['special-characters'] },
  { id: 'leftovers', name: '100% leftovers', layers: null },
];

const CHARACTERS = ['any', 'Michael', 'Franklin', 'Trevor'];

/** Layers that still matter for the in-game 100% checklist and are not finished. */
export function leftoverLayers(data, state) {
  const ids = new Set();
  for (const g of data.completion?.groups || []) for (const l of g.layerLinks || []) ids.add(l.layer);
  for (const l of data.layers) if (l.group === 'story-checklist' && l.counts !== false) ids.add(l.id);
  if (!data.completion) for (const l of data.layers) if (l.group === 'story-collectibles' && l.counts !== false) ids.add(l.id);
  return [...ids].filter((id) => {
    const layer = data.layerById[id];
    if (!layer) return false;
    const st = layerStats(layer, data.markersByLayer[id], state.collected);
    return st.hasData && !st.complete;
  });
}

export function initLayersTab(ctx, el) {
  const { data, store } = ctx;
  const expanded = new Set();

  const setLayers = (fn, label) => {
    const before = { ...store.get().settings.layersOn };
    const beforeHide = store.get().settings.hideCollected;
    store.setSettings((st) => { for (const l of data.layers) st.layersOn[l.id] = !!fn(l); });
    return { before, beforeHide, label };
  };

  function applyPreset(p) {
    const state = store.get();
    const ids = p.layers || leftoverLayers(data, state);
    const have = ids.filter((id) => data.markersByLayer[id]?.length);
    ctx.actions.showOnly(ids, { label: p.name, hideCollected: p.id === 'leftovers' ? true : undefined, fit: have.length > 0 });
  }

  function filterControls(layer, markers, filter) {
    const out = [];
    const set = (patch) => store.setSettings((st) => {
      const next = { ...(st.layerFilters[layer.id] || {}), ...patch };
      for (const k of Object.keys(next)) if (!next[k]) delete next[k];
      if (Object.keys(next).length) st.layerFilters[layer.id] = next; else delete st.layerFilters[layer.id];
    });
    if (markers.some((m) => m.required)) {
      out.push(h('label', { class: 'switch' },
        h('input', { type: 'checkbox', checked: !!filter.requiredOnly, dataset: { fk: `req:${layer.id}` }, onchange: (e) => set({ requiredOnly: e.target.checked }) }),
        h('span', { class: 'switch-track' }), h('span', null, 'Required for 100% only')));
    }
    const pick = (label, key, values, fmt = (v) => v) => {
      if (values.length < 2) return;
      out.push(h('div', { class: 'pick' }, h('span', { class: 'pick-label' }, label),
        h('div', { class: 'chips-row' },
          h('button', { class: 'chip-btn', type: 'button', 'aria-pressed': String(!filter[key]), dataset: { fk: `${key}:${layer.id}:all` }, onclick: () => set({ [key]: null }) }, 'All'),
          values.map((v) => h('button', { class: 'chip-btn', type: 'button', 'aria-pressed': String(filter[key] === v), dataset: { fk: `${key}:${layer.id}:${v}` }, onclick: () => set({ [key]: filter[key] === v ? null : v }) }, fmt(v))))));
    };
    pick('Buyer', 'owner', [...new Set(markers.flatMap(ownersOf))].sort());
    pick('Type', 'subtype', [...new Set(markers.map((m) => m.subtype).filter(Boolean))].sort(), (v) => String(v).replace(/-/g, ' '));
    return out;
  }

  function layerRow(layer, state) {
    const markers = data.markersByLayer[layer.id] || [];
    const st = layerStats(layer, markers, state.collected);
    const on = isLayerOn(layer, state.settings);
    const filter = state.settings.layerFilters[layer.id] || {};
    const open = expanded.has(layer.id);
    const hasTickable = markers.some(isTickable);
    const partial = st.need < st.total;      // e.g. any 14 of 57

    let counter;
    if (!st.hasData) counter = h('span', { class: 'count count-none' }, 'no data yet');
    else if (!hasTickable) counter = h('span', { class: 'count count-info' }, `${markers.length} info`);
    else counter = h('span', { class: `count${st.complete ? ' count-done' : ''}` }, h('b', null, st.done), `/${st.total}`);
    // "any 14 of 57" or "20 of these are required": show the figure that matters under the name.
    const sub = st.hasData && hasTickable && partial
      ? h('span', { class: `layer-sub${st.complete ? ' is-done' : ''}` }, st.requiredTotal ? `${st.needDone}/${st.need} required` : `${st.needDone}/${st.need} needed, any will do`)
      : null;

    const row = h('div', { class: `layer${on ? ' is-on' : ''}${st.hasData ? '' : ' is-empty'}${st.complete ? ' is-complete' : ''}`, style: { '--c': layer.colour } },
      h('label', { class: 'layer-main' },
        h('input', { type: 'checkbox', checked: on, disabled: !st.hasData, dataset: { fk: `layer:${layer.id}` },
          onchange: (e) => store.setSettings((s) => { s.layersOn[layer.id] = e.target.checked; }) }),
        h('span', { class: 'tickbox', html: uiIcon('check', 16) }),
        h('span', { class: 'glyph', html: shapeSvg(layer.shape, layer.colour, { size: 24 }) }),
        h('span', { class: 'layer-name' }, layer.name, sub),
        counter),
      h('button', { class: 'icon-btn layer-more', type: 'button', 'aria-expanded': String(open), 'aria-label': `Details for ${layer.name}`, dataset: { fk: `more:${layer.id}` }, html: uiIcon('chevron', 18),
        onclick: () => { if (open) expanded.delete(layer.id); else expanded.add(layer.id); render(); } }),
      hasTickable ? h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': st.need, 'aria-valuenow': st.needDone, 'aria-label': `${layer.name} progress` },
        h('span', { style: { width: `${st.need ? Math.min(100, st.needDone / st.need * 100) : 0}%` } })) : null,
    );

    if (open) {
      const facts = [];
      if (st.hasData && hasTickable) {
        if (partial) facts.push(st.requiredTotal ? `Only the ${st.requiredTotal} marked "counts for 100%" are needed. The rest are optional.` : `Any ${st.need} of the ${st.total} are enough.`);
        if (st.mismatch) facts.push(`Data has ${st.total} markers, expected ${st.declared}.`);
        if (st.unverified) facts.push(`${st.unverified} unverified (dashed ring).`);
      }
      if (layer.counts === false) facts.push('Does not count toward any total.');
      row.append(h('div', { class: 'layer-detail' },
        layer.note ? h('p', { class: 'note' }, layer.note) : null,
        facts.length ? h('p', { class: 'facts' }, facts.join(' ')) : null,
        !st.hasData ? h('p', { class: 'facts' }, 'The marker file for this layer has not been written yet.') : null,
        st.hasData ? filterControls(layer, markers, filter) : null,
        st.hasData ? h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-small', type: 'button', dataset: { fk: `only:${layer.id}` }, onclick: () => ctx.actions.showOnly([layer.id], { label: layer.name }) }, 'Only this layer'),
          h('button', { class: 'btn btn-small', type: 'button', dataset: { fk: `fit:${layer.id}` }, onclick: () => { if (!on) store.setSettings((s) => { s.layersOn[layer.id] = true; }); ctx.map?.fitLayers([layer.id]); ctx.actions.revealMap(); } }, 'Fit to what is left')) : null,
      ));
    }
    return row;
  }

  function render() {
    keepFocus(el, () => {
      const state = store.get();
      const { settings } = state;
      const kids = [];

      kids.push(h('div', { class: 'ctl' },
        h('div', { class: 'btn-row btn-row-3' },
          h('button', { class: 'btn', type: 'button', dataset: { fk: 'all' }, onclick: () => setLayers((l) => !!data.markersByLayer[l.id]?.length) }, 'Show all'),
          h('button', { class: 'btn', type: 'button', dataset: { fk: 'none' }, onclick: () => setLayers(() => false) }, 'Show none'),
          h('button', { class: 'btn', type: 'button', dataset: { fk: 'unc' }, title: 'Turn on every layer that still has something left, and hide what is collected',
            onclick: () => {
              store.setSettings((st) => {
                st.hideCollected = true;
                for (const l of data.layers) {
                  const s = layerStats(l, data.markersByLayer[l.id], state.collected);
                  st.layersOn[l.id] = s.hasData && s.done < s.total && l.group !== 'extras';
                }
              });
            } }, 'Only uncollected')),
        h('div', { class: 'switch-row' },
          h('label', { class: 'switch' },
            h('input', { type: 'checkbox', checked: settings.hideCollected, dataset: { fk: 'hide' }, onchange: () => ctx.actions.toggleHideCollected() }),
            h('span', { class: 'switch-track' }), h('span', null, 'Hide collected ', h('kbd', null, 'H'))),
          h('label', { class: 'switch' },
            h('input', { type: 'checkbox', checked: settings.cluster, dataset: { fk: 'cluster' }, onchange: (e) => store.setSettings((st) => { st.cluster = e.target.checked; }) }),
            h('span', { class: 'switch-track' }), h('span', null, 'Group nearby'))),
      ));

      kids.push(h('div', { class: 'ctl' },
        h('div', { class: 'ctl-label' }, 'Presets'),
        h('div', { class: 'chips-row' }, PRESETS.map((p) => h('button', { class: 'chip-btn chip-preset', type: 'button', dataset: { fk: `preset:${p.id}` }, onclick: () => applyPreset(p) }, p.name)))));

      kids.push(h('div', { class: 'ctl' },
        h('div', { class: 'ctl-label' }, 'Playing as', h('span', { class: 'ctl-hint' }, 'dims what they cannot do')),
        h('div', { class: 'segmented', role: 'group', 'aria-label': 'Character filter' },
          CHARACTERS.map((c) => h('button', { class: `seg seg-${c.toLowerCase()}`, type: 'button', 'aria-pressed': String(settings.character === c), dataset: { fk: `char:${c}` },
            onclick: () => store.setSettings((st) => { st.character = c; }) }, c === 'any' ? 'Anyone' : c)))));

      for (const g of GROUPS) {
        const layers = data.layers.filter((l) => l.group === g.id);
        if (!layers.length) continue;
        const collapsed = !!settings.groupsCollapsed[g.id];
        let done = 0, need = 0;
        for (const l of layers) {
          if (l.counts === false) continue;
          const s = layerStats(l, data.markersByLayer[l.id], state.collected);
          if (!s.hasData) continue;
          done += s.needDone; need += s.need;
        }
        const anyOn = layers.some((l) => isLayerOn(l, settings));
        kids.push(h('section', { class: `group${collapsed ? ' is-collapsed' : ''}` },
          h('header', { class: 'group-head' },
            h('button', { class: 'group-toggle', type: 'button', 'aria-expanded': String(!collapsed), dataset: { fk: `group:${g.id}` },
              onclick: () => store.setSettings((st) => { st.groupsCollapsed[g.id] = !collapsed; }) },
              h('span', { class: 'chev', html: uiIcon('chevron', 18) }), h('span', { class: 'group-name' }, g.name),
              need ? h('span', { class: 'group-count' }, h('b', null, done), `/${need}`) : null),
            h('button', { class: 'btn btn-small btn-ghost', type: 'button', dataset: { fk: `gall:${g.id}` },
              onclick: () => store.setSettings((st) => { for (const l of layers) st.layersOn[l.id] = !anyOn && !!data.markersByLayer[l.id]?.length; }) }, anyOn ? 'Hide' : 'Show')),
          collapsed ? null : h('div', { class: 'group-body' }, layers.map((l) => layerRow(l, state)))));
      }

      if (data.warnings.length) {
        kids.push(h('details', { class: 'warnings' }, h('summary', null, `${data.warnings.length} data note${data.warnings.length === 1 ? '' : 's'}`),
          h('ul', null, data.warnings.slice(0, 40).map((w) => h('li', null, w)))));
      }
      el.replaceChildren(...kids);
    });
  }

  return { render, expand(layerId) { expanded.add(layerId); } };
}
