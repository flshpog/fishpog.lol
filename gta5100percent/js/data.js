// Loads every JSON file and builds the lookup tables the app uses.
// Anything may be missing while data is still being written: a missing file
// becomes an empty layer plus a quiet warning, never a crash.

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

export const GROUPS = [
  { id: 'story-collectibles', name: 'Story collectibles' },
  { id: 'story-checklist', name: 'Story checklist' },
  { id: 'director', name: 'Director Mode' },
  { id: 'online', name: 'Online' },
  { id: 'extras', name: 'Extras (not needed)' },
];

export function normaliseMarkers(layerId, raw, warnings = []) {
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.markers) ? raw.markers : null);
  if (!list) { warnings.push(`${layerId}: file has no "markers" array`); return []; }
  const out = [];
  const seen = new Set();
  for (const m of list) {
    if (!m || typeof m.id !== 'string') { warnings.push(`${layerId}: marker without an id skipped`); continue; }
    if (seen.has(m.id)) { warnings.push(`${layerId}: duplicate id ${m.id} skipped`); continue; }
    if (!isNum(m.x) || !isNum(m.y)) { warnings.push(`${m.id}: no numeric x/y, skipped`); continue; }
    seen.add(m.id);
    const marker = { ...m, layer: layerId };
    if (marker.shape === 'polygon') {
      const pts = Array.isArray(m.points) ? m.points.filter((p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1])) : [];
      if (pts.length >= 3) marker.points = pts; else { delete marker.shape; warnings.push(`${m.id}: polygon without 3 valid points, drawn as a point`); }
    }
    out.push(marker);
  }
  return out;
}

export async function loadData() {
  const warnings = [];
  const [config, layersRaw] = await Promise.all([getJson('data/config.json'), getJson('data/layers.json')]);
  const layers = (Array.isArray(layersRaw) ? layersRaw : []).filter((l) => l && typeof l.id === 'string');

  const [markerResults, achievementsRaw, completion] = await Promise.all([
    Promise.allSettled(layers.map((l) => getJson(`data/markers/${l.id}.json`))),
    getJson('data/achievements.json').catch(() => { warnings.push('achievements.json is not there yet'); return []; }),
    getJson('data/completion.json').catch(() => { warnings.push('completion.json is not there yet'); return null; }),
  ]);

  const markersByLayer = {};
  const markerById = {};
  layers.forEach((layer, i) => {
    const r = markerResults[i];
    if (r.status !== 'fulfilled') return;
    const list = normaliseMarkers(layer.id, r.value, warnings);
    markersByLayer[layer.id] = list;
    for (const m of list) {
      if (markerById[m.id]) { warnings.push(`duplicate id across layers: ${m.id}`); continue; }
      markerById[m.id] = m;
    }
  });

  const achievements = (Array.isArray(achievementsRaw) ? achievementsRaw : (achievementsRaw?.achievements || []))
    .filter((a) => a && typeof a.id === 'string')
    .map((a) => ({ ...a, steps: Array.isArray(a.steps) ? a.steps.map((s, i) => ({ ...s, id: s.id ?? `s${i + 1}` })) : [], tags: a.tags || [], layers: a.layers || [] }));

  const layerById = Object.fromEntries(layers.map((l) => [l.id, l]));
  const achById = Object.fromEntries(achievements.map((a) => [a.id, a]));

  const completionItemById = {};
  for (const g of (completion && Array.isArray(completion.groups) ? completion.groups : [])) for (const item of g.items || []) completionItemById[item.id] = { item, group: g };

  return {
    completionItemById,
    config, layers, layerById, markersByLayer, markerById, achievements, achById,
    completion: completion && Array.isArray(completion.groups) ? completion : null,
    warnings,
    /** Achievement ids a marker counts toward: its own list, else the layer's. */
    achievementsFor(marker) {
      const ids = Array.isArray(marker.achievements) ? marker.achievements : (layerById[marker.layer]?.achievements || []);
      return ids.map((id) => achById[id] || { id, name: id, missing: true });
    },
    /** Layers an achievement touches: its `layers` plus any named in steps. */
    layersFor(ach) {
      const ids = new Set(ach.layers || []);
      for (const s of ach.steps || []) for (const id of (s.layers || (s.layer ? [s.layer] : []))) ids.add(id);
      return [...ids].filter((id) => layerById[id]);
    },
  };
}
