// Progress state: one localStorage key, versioned, migrated, with undo.
// The core (defaults, migrate, diff, merge, createStore) is pure and takes its
// storage as an argument so it runs under node --test.

export const STORAGE_KEY = 'gta5tracker';
export const SCHEMA_VERSION = 1;
export const UNDO_LIMIT = 10;
export const ENDINGS = ['unknown', 'A', 'B', 'C'];
// The user confirmed ending C, so a fresh save starts there. A saved choice always wins.
export const DEFAULT_ENDING = 'C';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function defaultSettings() {
  return {
    layersOn: {},
    layerFilters: {},
    groupsCollapsed: {},
    overlays: {},
    hideCollected: false,
    cluster: true,
    bigText: false,
    character: 'any',
    mapStyle: null,
    sidebarWidth: 380,
    sidebarCollapsed: false,
    tab: 'layers',
    view: null,
  };
}

export function defaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    collected: {},
    notes: {},
    achievements: {},
    completion: {},
    ending: DEFAULT_ENDING,
    settings: defaultSettings(),
    calibration: null,
  };
}

// ---- migrations -----------------------------------------------------------
// MIGRATIONS[n] upgrades a state from version n to n + 1. Never edit an old
// one after release: add a new entry and bump SCHEMA_VERSION instead.
const MIGRATIONS = {
  // v0: early unversioned saves. `collected` and `completion` could be arrays
  // of ids, an achievement could be a bare boolean, and view options lived at
  // the top level.
  0(s) {
    const out = { ...s };
    for (const key of ['collected', 'completion']) {
      if (Array.isArray(out[key])) {
        out[key] = Object.fromEntries(out[key].filter((id) => typeof id === 'string').map((id) => [id, true]));
      }
    }
    if (isObj(out.achievements)) {
      const next = {};
      for (const [id, v] of Object.entries(out.achievements)) {
        next[id] = typeof v === 'boolean' ? { manual: v, steps: {} } : v;
      }
      out.achievements = next;
    }
    const settings = isObj(out.settings) ? { ...out.settings } : {};
    for (const key of ['hideCollected', 'cluster', 'bigText', 'character', 'mapStyle', 'layersOn']) {
      if (key in out && !(key in settings)) settings[key] = out[key];
      delete out[key];
    }
    out.settings = settings;
    out.schemaVersion = 1;
    return out;
  },
};

function truthyMap(v) {
  const out = {};
  if (isObj(v)) for (const [id, on] of Object.entries(v)) if (on) out[id] = true;
  return out;
}

function validCalibration(c) {
  if (!isObj(c) || !Array.isArray(c.points) || c.points.length !== 3) return null;
  const ok = c.points.every((p) => [p?.world?.x, p?.world?.y, p?.pixel?.x, p?.pixel?.y].every((n) => typeof n === 'number' && Number.isFinite(n)));
  return ok ? c : null;
}

/** Shape-check a state at the current version. Unknown ids and keys are kept. */
function normalise(s) {
  const out = { ...s };
  out.collected = truthyMap(out.collected);
  out.completion = truthyMap(out.completion);

  const notes = {};
  if (isObj(out.notes)) for (const [id, t] of Object.entries(out.notes)) if (typeof t === 'string' && t.trim() !== '') notes[id] = t;
  out.notes = notes;

  const ach = {};
  if (isObj(out.achievements)) {
    for (const [id, v] of Object.entries(out.achievements)) {
      if (!isObj(v)) continue;
      ach[id] = { ...v, manual: typeof v.manual === 'boolean' ? v.manual : null, steps: truthyMap(v.steps) };
    }
  }
  out.achievements = ach;

  out.ending = ENDINGS.includes(out.ending) ? out.ending : DEFAULT_ENDING;

  const d = defaultSettings();
  const given = isObj(out.settings) ? out.settings : {};
  const settings = { ...d, ...given };
  for (const key of ['layersOn', 'layerFilters', 'groupsCollapsed', 'overlays']) if (!isObj(settings[key])) settings[key] = {};
  for (const key of ['hideCollected', 'cluster', 'bigText', 'sidebarCollapsed']) settings[key] = typeof settings[key] === 'boolean' ? settings[key] : d[key];
  if (typeof settings.character !== 'string') settings.character = 'any';
  if (typeof settings.sidebarWidth !== 'number' || !Number.isFinite(settings.sidebarWidth)) settings.sidebarWidth = d.sidebarWidth;
  out.settings = settings;

  out.calibration = validCalibration(out.calibration);
  return out;
}

/**
 * Bring anything that was ever saved up to the current schema.
 * Never throws: unusable input yields a fresh default state.
 */
export function migrate(raw) {
  if (!isObj(raw)) return defaultState();
  let s = clone(raw);
  let v = Number.isInteger(s.schemaVersion) && s.schemaVersion >= 0 ? s.schemaVersion : 0;
  while (v < SCHEMA_VERSION) {
    s = MIGRATIONS[v](s);
    v += 1;
  }
  // A save from a newer build keeps its version number so that build can
  // still read it; we only touch the fields we understand.
  s.schemaVersion = Math.max(v, SCHEMA_VERSION);
  return normalise(s);
}

// ---- export / import ------------------------------------------------------
export function exportFileName(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `gta-progress-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.json`;
}

export function exportPayload(state, date = new Date()) {
  return { app: STORAGE_KEY, exportedAt: date.toISOString(), ...clone(state) };
}

/** Parse the text of an export file. Throws with a readable message. */
export function parseImport(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isObj(raw) || !(('collected' in raw) || ('achievements' in raw) || ('schemaVersion' in raw))) {
    throw new Error('That file does not look like a progress export from this tracker.');
  }
  const { app, exportedAt, ...rest } = raw;
  return { state: migrate(rest), exportedAt: typeof exportedAt === 'string' ? exportedAt : null };
}

function keyDiff(a, b) {
  const added = Object.keys(b).filter((k) => !(k in a));
  const removed = Object.keys(a).filter((k) => !(k in b));
  return { added, removed };
}

const achKey = (a) => JSON.stringify([a?.manual ?? null, Object.keys(a?.steps || {}).sort()]);

/** What would change if `incoming` replaced `current`. */
export function diffStates(current, incoming) {
  const notes = keyDiff(current.notes, incoming.notes);
  notes.changed = Object.keys(incoming.notes).filter((k) => k in current.notes && current.notes[k] !== incoming.notes[k]);
  const achIds = new Set([...Object.keys(current.achievements), ...Object.keys(incoming.achievements)]);
  const achChanged = [...achIds].filter((id) => achKey(current.achievements[id]) !== achKey(incoming.achievements[id]));
  return {
    collected: keyDiff(current.collected, incoming.collected),
    completion: keyDiff(current.completion, incoming.completion),
    notes,
    achievements: { changed: achChanged },
    ending: current.ending === incoming.ending ? null : { from: current.ending, to: incoming.ending },
    calibrationChanged: JSON.stringify(current.calibration) !== JSON.stringify(incoming.calibration),
    settingsChanged: JSON.stringify(current.settings) !== JSON.stringify(incoming.settings),
  };
}

/** Union of two saves: nothing ticked in either is lost. Settings stay as they are. */
export function mergeStates(current, incoming) {
  const out = clone(current);
  Object.assign(out.collected, incoming.collected);
  Object.assign(out.completion, incoming.completion);
  for (const [id, text] of Object.entries(incoming.notes)) if (!(id in out.notes)) out.notes[id] = text;
  for (const [id, a] of Object.entries(incoming.achievements)) {
    const mine = out.achievements[id];
    if (!mine) { out.achievements[id] = clone(a); continue; }
    if (mine.manual === null) mine.manual = a.manual;
    Object.assign(mine.steps, a.steps);
  }
  if (out.ending === 'unknown') out.ending = incoming.ending;
  if (!out.calibration) out.calibration = clone(incoming.calibration);
  return out;
}

// ---- storage --------------------------------------------------------------
export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

/** window.localStorage if it really works (private modes can throw), else null. */
export function detectStorage() {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return null;
    const probe = `${STORAGE_KEY}.probe`;
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return null;
  }
}

const PROGRESS_KEYS = ['collected', 'notes', 'achievements', 'completion', 'ending', 'calibration'];

/**
 * @param {{ storage?: Storage|null, key?: string }} opts  storage null = memory only
 */
export function createStore({ storage = null, key = STORAGE_KEY } = {}) {
  let persistent = !!storage;
  const backing = storage || memoryStorage();
  const listeners = new Set();
  const undoStack = [];
  let loadError = null;
  let state;

  try {
    const text = backing.getItem(key);
    if (text) {
      try {
        state = migrate(JSON.parse(text));
      } catch (err) {
        // Corrupt JSON: keep the raw text so nothing is lost, then start clean.
        loadError = err;
        try { backing.setItem(`${key}.corrupt`, text); } catch { /* ignore */ }
      }
    }
  } catch (err) {
    loadError = err;
    persistent = false;
  }
  if (!state) state = defaultState();

  function save() {
    try {
      backing.setItem(key, JSON.stringify(state));
      return true;
    } catch (err) {
      if (persistent) {
        persistent = false;
        emit({ kind: 'storage', error: err });
      }
      return false;
    }
  }

  function emit(change) {
    for (const fn of [...listeners]) fn(state, change);
  }

  function pushUndo(label, full) {
    const snap = { label, full, data: {} };
    for (const k of PROGRESS_KEYS) snap.data[k] = clone(state[k]);
    if (full) snap.data.settings = clone(state.settings);
    undoStack.push(snap);
    while (undoStack.length > UNDO_LIMIT) undoStack.shift();
  }

  return {
    get: () => state,
    get persistent() { return persistent; },
    get loadError() { return loadError; },
    get undoCount() { return undoStack.length; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    /** A progress change: saved, and undoable under `label`. */
    commit(label, mutate, detail = {}) {
      pushUndo(label, false);
      mutate(state);
      save();
      emit({ kind: 'progress', label, ...detail });
    },

    /** A view/settings change: saved, not put on the undo stack. */
    setSettings(mutate, detail = {}) {
      mutate(state.settings, state);
      save();
      emit({ kind: 'settings', ...detail });
    },

    /** Quiet progress write without an undo entry (used while typing a note). */
    patch(mutate, detail = {}) {
      mutate(state);
      save();
      emit({ kind: 'quiet', ...detail });
    },

    /** Snapshot for a coalesced edit (e.g. a note): call before the first patch(). */
    checkpoint(label) { pushUndo(label, false); },

    /** Swap in a whole state (import, reset). Undoable, settings included. */
    replace(label, next) {
      pushUndo(label, true);
      state = migrate(next);
      save();
      emit({ kind: 'replace', label });
    },

    undo() {
      const snap = undoStack.pop();
      if (!snap) return null;
      for (const k of PROGRESS_KEYS) state[k] = snap.data[k];
      if (snap.full) state.settings = snap.data.settings;
      save();
      emit({ kind: 'replace', label: snap.label, undo: true });
      return snap.label;
    },

    save,
  };
}
