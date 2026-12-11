import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION, STORAGE_KEY, UNDO_LIMIT, defaultState, migrate, createStore, memoryStorage,
  diffStates, mergeStates, parseImport, exportPayload, exportFileName,
} from '../js/state.js';
import { layerStats, achievementStatus, completionStatus, characterMatches } from '../js/progress.js';

test('fresh state defaults to ending C, and a saved ending is never overwritten', () => {
  assert.equal(defaultState().ending, 'C');
  assert.equal(migrate({ schemaVersion: 1 }).ending, 'C');
  for (const e of ['unknown', 'A', 'B', 'C']) assert.equal(migrate({ schemaVersion: 1, ending: e }).ending, e);
});

test('migrate: junk input gives a clean default state', () => {
  for (const junk of [null, undefined, 42, 'x', []]) assert.deepEqual(migrate(junk), defaultState());
});

test('migrate: v0 save (arrays, bare booleans, loose settings) upgrades without losing anything', () => {
  const v0 = {
    collected: ['spaceship-001', 'spaceship-017'],
    completion: ['msn-001'],
    notes: { 'spaceship-017': 'behind the barn' },
    achievements: { 'show-off': true, 'close-shave': false, 'career-criminal': { manual: null, steps: { s2: true } } },
    ending: 'B',
    hideCollected: true,
    mapStyle: 'satellite',
  };
  const s = migrate(v0);
  assert.equal(s.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(s.collected, { 'spaceship-001': true, 'spaceship-017': true });
  assert.deepEqual(s.completion, { 'msn-001': true });
  assert.equal(s.notes['spaceship-017'], 'behind the barn');
  assert.deepEqual(s.achievements['show-off'], { manual: true, steps: {} });
  assert.deepEqual(s.achievements['close-shave'], { manual: false, steps: {} });
  assert.deepEqual(s.achievements['career-criminal'], { manual: null, steps: { s2: true } });
  assert.equal(s.ending, 'B');
  assert.equal(s.settings.hideCollected, true);
  assert.equal(s.settings.mapStyle, 'satellite');
  assert.equal('hideCollected' in s, false);
});

test('migrate: current-version state survives unchanged, unknown ids and keys are preserved', () => {
  const saved = {
    ...defaultState(),
    collected: { 'retired-layer-004': true, 'spaceship-001': true },
    notes: { 'retired-layer-004': 'old note' },
    achievements: { 'gone-achievement': { manual: true, steps: { zz: true } } },
    completion: { 'old-item': true },
    futureField: { keep: 'me' },
  };
  saved.settings.someNewSetting = 7;
  const s = migrate(saved);
  assert.deepEqual(s, saved);
  assert.deepEqual(migrate(s), s, 'migrate is idempotent');
});

test('migrate: bad field types are repaired, not fatal', () => {
  const s = migrate({ schemaVersion: 1, collected: 'nope', notes: [1], achievements: { a: 5, b: { manual: 'yes', steps: null } }, ending: 'Z', settings: { cluster: 'x', layersOn: null }, calibration: { points: [1, 2] } });
  assert.deepEqual(s.collected, {});
  assert.deepEqual(s.notes, {});
  assert.deepEqual(s.achievements, { b: { manual: null, steps: {} } });
  assert.equal(s.ending, 'C', 'invalid ending falls back to the default');
  assert.equal(s.settings.cluster, true);
  assert.deepEqual(s.settings.layersOn, {});
  assert.equal(s.calibration, null);
});

test('migrate: a save from a newer build keeps its version number', () => {
  const s = migrate({ schemaVersion: SCHEMA_VERSION + 3, collected: { a: true } });
  assert.equal(s.schemaVersion, SCHEMA_VERSION + 3);
  assert.deepEqual(s.collected, { a: true });
});

test('store: autosaves every change under one key and reloads it', () => {
  const storage = memoryStorage();
  const a = createStore({ storage });
  a.commit('tick', (s) => { s.collected['spaceship-001'] = true; });
  a.setSettings((st) => { st.bigText = true; });
  const raw = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.equal(raw.schemaVersion, SCHEMA_VERSION);
  assert.equal(raw.collected['spaceship-001'], true);
  const b = createStore({ storage });
  assert.equal(b.get().collected['spaceship-001'], true);
  assert.equal(b.get().settings.bigText, true);
});

test('store: undo restores progress, keeps settings, and only remembers the last 10', () => {
  const store = createStore({ storage: memoryStorage() });
  for (let i = 0; i < UNDO_LIMIT + 5; i++) store.commit(`tick ${i}`, (s) => { s.collected[`m-${i}`] = true; });
  assert.equal(store.undoCount, UNDO_LIMIT);
  store.setSettings((st) => { st.hideCollected = true; });
  assert.equal(store.undo(), `tick ${UNDO_LIMIT + 4}`);
  assert.equal(store.get().collected[`m-${UNDO_LIMIT + 4}`], undefined);
  assert.equal(store.get().settings.hideCollected, true, 'settings are not rolled back by a progress undo');
  while (store.undo()) { /* drain */ }
  assert.equal(Object.keys(store.get().collected).length, 5, 'changes older than the undo window stay');
  assert.equal(store.undo(), null);
});

test('store: corrupt JSON is set aside, not thrown and not silently overwritten', () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, '{not json');
  const store = createStore({ storage });
  assert.deepEqual(store.get(), defaultState());
  assert.ok(store.loadError);
  assert.equal(storage.getItem(`${STORAGE_KEY}.corrupt`), '{not json');
});

test('store: falls back to memory when storage is missing or throws', () => {
  const none = createStore({ storage: null });
  assert.equal(none.persistent, false);
  none.commit('tick', (s) => { s.collected.a = true; });
  assert.equal(none.get().collected.a, true);

  let events = 0;
  const full = createStore({ storage: { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem() {} } });
  full.subscribe((_, change) => { if (change.kind === 'storage') events += 1; });
  full.commit('tick', (s) => { s.collected.a = true; });
  assert.equal(full.persistent, false);
  assert.equal(events, 1);
  assert.equal(full.get().collected.a, true);
});

test('export then import round-trips, and replace is undoable', () => {
  const store = createStore({ storage: memoryStorage() });
  store.commit('a', (s) => { s.collected.x = true; s.notes.x = 'hi'; s.ending = 'C'; s.achievements.foo = { manual: true, steps: { s1: true } }; });
  const text = JSON.stringify(exportPayload(store.get()));
  const { state: incoming, exportedAt } = parseImport(text);
  assert.ok(exportedAt);
  assert.deepEqual(incoming, store.get());
  const fresh = createStore({ storage: memoryStorage() });
  fresh.replace('import', incoming);
  assert.deepEqual(fresh.get(), store.get());
  fresh.undo();
  assert.deepEqual(fresh.get(), defaultState());
  assert.match(exportFileName(new Date(2026, 0, 5)), /^gta-progress-2026-01-05\.json$/);
  assert.throws(() => parseImport('nope'), /JSON/);
  assert.throws(() => parseImport('{"hello":1}'), /progress export/);
});

test('diffStates and mergeStates describe and combine two saves', () => {
  const cur = migrate({ schemaVersion: 1, ending: 'unknown', collected: { a: true, b: true }, notes: { a: 'one', b: 'keep' }, achievements: { q: { manual: null, steps: { s1: true } } } });
  const inc = migrate({ schemaVersion: 1, collected: { b: true, c: true }, notes: { a: 'two', c: 'new' }, achievements: { q: { manual: true, steps: { s2: true } } }, ending: 'B' });
  const d = diffStates(cur, inc);
  assert.deepEqual(d.collected, { added: ['c'], removed: ['a'] });
  assert.deepEqual(d.notes.changed, ['a']);
  assert.deepEqual(d.achievements.changed, ['q']);
  assert.deepEqual(d.ending, { from: 'unknown', to: 'B' });
  const m = mergeStates(cur, inc);
  assert.deepEqual(Object.keys(m.collected).sort(), ['a', 'b', 'c']);
  assert.equal(m.notes.a, 'one');
  assert.equal(m.notes.c, 'new');
  assert.deepEqual(m.achievements.q, { manual: true, steps: { s1: true, s2: true } });
  assert.equal(m.ending, 'B');
});

// ---- progress maths -------------------------------------------------------
const data = (() => {
  const layers = [
    { id: 'spaceship', total: 3, need: 3 },
    { id: 'sf', total: null, need: 2 },
    { id: 'empty', total: 5, need: 5 },
  ];
  const markersByLayer = {
    spaceship: [{ id: 'spaceship-001' }, { id: 'spaceship-002' }, { id: 'spaceship-003', unverified: true }, { id: 'spaceship-900', info: true }],
    sf: [{ id: 'sf-001', required: true }, { id: 'sf-002', required: true }, { id: 'sf-003' }],
  };
  const achievements = [
    { id: 'owned-one', owned: true, steps: [] },
    { id: 'space', steps: [{ id: 's1', type: 'layer', layer: 'spaceship', need: 3 }, { id: 's2', type: 'manual' }], lockedByEnding: ['A'] },
    { id: 'nodata', steps: [{ id: 's1', type: 'layer', layer: 'empty', need: 5 }] },
  ];
  const completion = { groups: [
    { id: 'g1', need: 2, weight: 3, items: [{ id: 'i1' }, { id: 'i2' }] },
    { id: 'g2', weight: 1, layerLinks: [{ layer: 'spaceship', need: 2 }, { layer: 'sf', need: 2 }] },
  ] };
  return { layers, layerById: Object.fromEntries(layers.map((l) => [l.id, l])), markersByLayer, achievements, completion };
})();

test('layerStats: info markers are not counted, required markers drive `need`', () => {
  const s = layerStats(data.layerById.spaceship, data.markersByLayer.spaceship, { 'spaceship-001': true, 'spaceship-900': true });
  assert.deepEqual([s.total, s.done, s.need, s.unverified, s.infoCount, s.mismatch], [3, 1, 3, 1, 1, false]);
  const sf = layerStats(data.layerById.sf, data.markersByLayer.sf, { 'sf-003': true, 'sf-001': true });
  assert.deepEqual([sf.total, sf.done, sf.need, sf.needDone], [3, 2, 2, 1]);
  assert.equal(layerStats(data.layerById.empty, undefined, {}).hasData, false);
});

test('achievementStatus: owned default, auto-tick from steps, manual override both ways', () => {
  const st = defaultState();
  assert.equal(achievementStatus(data.achievements[0], data, st).done, true, 'owned starts ticked');
  st.achievements['owned-one'] = { manual: false, steps: {} };
  assert.equal(achievementStatus(data.achievements[0], data, st).done, false, 'and can be unticked');

  const space = data.achievements[1];
  st.collected = { 'spaceship-001': true, 'spaceship-002': true, 'spaceship-003': true };
  let r = achievementStatus(space, data, st);
  assert.deepEqual([r.steps[0].done, r.steps[0].need, r.steps[0].complete, r.done], [3, 3, true, false]);
  st.achievements.space = { manual: null, steps: { s2: true } };
  r = achievementStatus(space, data, st);
  assert.equal(r.done, true, 'auto-ticks when every step is done');
  st.achievements.space.manual = false;
  assert.equal(achievementStatus(space, data, st).done, false, 'manual override wins');
  st.ending = 'A';
  assert.equal(achievementStatus(space, data, st).locked, true);

  const nd = achievementStatus(data.achievements[2], data, st);
  assert.equal(nd.steps[0].noData, true, 'layer step with no marker data becomes a hand tick');
});

test('completionStatus: weighted estimate from items and layer links', () => {
  const st = defaultState();
  st.completion = { i1: true };
  st.collected = { 'spaceship-001': true, 'spaceship-002': true, 'spaceship-003': true, 'sf-001': true, 'sf-003': true };
  const c = completionStatus(data, st);
  assert.deepEqual([c.groups[0].done, c.groups[0].need], [1, 2]);
  assert.deepEqual([c.groups[1].done, c.groups[1].need], [3, 4], 'spaceship capped at 2, sf counts required only');
  assert.ok(Math.abs(c.percent - (0.5 * 3 + 0.75 * 1) / 4 * 100) < 1e-9);
});

test('completionStatus: when items + links make up the lines, a link is one line, done only at its target', () => {
  const d = { ...data, completion: { groups: [{ id: 'misc', need: 3, weight: 20, items: [{ id: 'm1' }], layerLinks: [{ layer: 'spaceship', need: 3 }, { layer: 'sf', need: 2 }] }] } };
  const st = defaultState();
  st.collected = { 'spaceship-001': true, 'spaceship-002': true, 'sf-001': true, 'sf-002': true };
  let g = completionStatus(d, st).groups[0];
  assert.deepEqual([g.lineMode, g.done, g.need], [true, 1, 3], 'spaceship 2/3 is not a finished line, sf 2/2 is');
  st.collected['spaceship-003'] = true;
  st.completion.m1 = true;
  g = completionStatus(d, st).groups[0];
  assert.deepEqual([g.done, g.need], [3, 3]);
});

test('layer steps count only required markers when the layer flags some', () => {
  const ach = { id: 'x', steps: [{ id: 's1', type: 'layer', layer: 'sf', need: 2 }] };
  const st = defaultState();
  st.collected = { 'sf-003': true, 'sf-001': true };
  const r = achievementStatus(ach, data, st);
  assert.deepEqual([r.steps[0].done, r.steps[0].need, r.done], [1, 2, false], 'the optional sf-003 does not count');
  st.collected['sf-002'] = true;
  assert.equal(achievementStatus(ach, data, st).done, true);
});

test('characterMatches handles names, lists and "any"', () => {
  assert.equal(characterMatches({ character: 'Franklin' }, 'Franklin'), true);
  assert.equal(characterMatches({ character: 'Franklin' }, 'Trevor'), false);
  assert.equal(characterMatches({ character: ['Michael', 'Trevor'] }, 'Trevor'), true);
  assert.equal(characterMatches({ character: 'any' }, 'Trevor'), true);
  assert.equal(characterMatches({}, 'Trevor'), true);
  assert.equal(characterMatches({ character: 'Franklin' }, 'any'), true);
  assert.equal(characterMatches({ owner: 'Michael' }, 'Franklin'), false);
});
