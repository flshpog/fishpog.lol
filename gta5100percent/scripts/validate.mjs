#!/usr/bin/env node
// Data validator: npm run validate
// Errors make it exit non-zero. Missing files are warnings, so it can run
// while data is still being written.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTransform, residuals } from '../js/transform.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const EXPECTED_ACHIEVEMENTS = 77;
const EXPECTED_OWNED = 27;
const SHAPES = ['circle', 'square', 'diamond', 'triangle', 'triangle-down', 'hexagon', 'pentagon', 'star', 'cross', 'plus', 'drop', 'shield', 'flag', 'ring', 'bolt', 'leaf'];
const GROUPS = ['story-collectibles', 'story-checklist', 'director', 'online', 'extras'];
const MODES = ['story', 'director', 'online', 'heists', 'doomsday'];

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

function readJson(rel, { required = false } = {}) {
  const file = path.join(DATA, rel);
  if (!fs.existsSync(file)) {
    (required ? err : warn)(`data/${rel} is missing`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    err(`data/${rel} is not valid JSON: ${e.message}`);
    return null;
  }
}

const config = readJson('config.json', { required: true });
const layers = readJson('layers.json', { required: true }) || [];
const achievements = readJson('achievements.json');
const completion = readJson('completion.json');

// ---- config -----------------------------------------------------------------
const bounds = config?.worldBounds;
let transform = null;
const offImage = [];
if (config) {
  if (!bounds || ![bounds.minX, bounds.maxX, bounds.minY, bounds.maxY].every(isNum) || bounds.minX >= bounds.maxX || bounds.minY >= bounds.maxY) err('config.worldBounds must have numeric minX < maxX and minY < maxY');
  const styles = config.tiles?.styles || [];
  if (!styles.some((s) => !s.overlay)) err('config.tiles.styles needs at least one base (non-overlay) style');
  if (config.tiles?.defaultStyle && !styles.some((s) => s.id === config.tiles.defaultStyle && !s.overlay)) err(`config.tiles.defaultStyle "${config.tiles.defaultStyle}" is not a base style`);
  for (const s of styles) if (!fs.existsSync(path.join(ROOT, s.path))) warn(`tiles for style "${s.id}" are missing (${s.path})`);
  try {
    const t = makeTransform(config.calibration?.points);
    for (const r of residuals(t, config.calibration?.checkPoints || [])) {
      if (r.worldError > 25) warn(`calibration check point "${r.name}" is off by ${r.worldError.toFixed(1)} world units`);
    }
    transform = t;
  } catch (e) {
    err(`config.calibration: ${e.message}`);
  }
  if (config.calibration?.provisional) warn('config.calibration.provisional is true: the app shows a warning chip until real points are in');
}

// ---- layers -----------------------------------------------------------------
const layerIds = new Set();
for (const l of layers) {
  if (!l.id) { err('a layer has no id'); continue; }
  if (layerIds.has(l.id)) err(`duplicate layer id "${l.id}"`);
  layerIds.add(l.id);
  if (!SHAPES.includes(l.shape)) err(`layer ${l.id}: unknown shape "${l.shape}"`);
  if (!GROUPS.includes(l.group)) err(`layer ${l.id}: unknown group "${l.group}"`);
  if (!/^#[0-9a-f]{6}$/i.test(l.colour || '')) err(`layer ${l.id}: colour must be #rrggbb`);
}
// Shape AND colour must tell layers apart: flag exact twins.
const looks = new Map();
for (const l of layers) {
  const key = `${l.shape}|${String(l.colour).toLowerCase()}`;
  if (looks.has(key)) warn(`layers "${looks.get(key)}" and "${l.id}" share the same shape and colour`);
  looks.set(key, l.id);
}

const achIds = new Set((achievements || []).map((a) => a.id));
const checkAchRefs = (ids, where) => {
  if (!achievements) return;
  for (const id of ids || []) if (!achIds.has(id)) err(`${where}: achievement "${id}" does not exist`);
};
for (const l of layers) checkAchRefs(l.achievements, `layer ${l.id}`);

const completionItemIds = new Set((completion?.groups || []).flatMap((g) => (g.items || []).map((it) => it.id)));

// ---- markers ----------------------------------------------------------------
const allIds = new Map();
const report = [];
for (const layer of layers) {
  const rel = `markers/${layer.id}.json`;
  const raw = readJson(rel);
  const row = { layer: layer.id, expected: layer.total, found: null, tickable: null, info: 0, unverified: 0, unverifiedIds: [] };
  report.push(row);
  if (!raw) continue;
  const list = Array.isArray(raw) ? raw : raw.markers;
  if (!Array.isArray(list)) { err(`${rel}: no "markers" array`); continue; }
  if (!Array.isArray(raw) && raw.layer !== layer.id) err(`${rel}: "layer" is "${raw.layer}", expected "${layer.id}"`);

  let tickable = 0;
  for (const m of list) {
    const where = `${rel} ${m?.id ?? '(no id)'}`;
    if (!m || typeof m.id !== 'string' || !m.id) { err(`${rel}: a marker has no id`); continue; }
    if (allIds.has(m.id)) err(`duplicate marker id "${m.id}" (${allIds.get(m.id)} and ${layer.id})`);
    allIds.set(m.id, layer.id);
    if (!m.id.startsWith(`${layer.id}-`)) err(`${where}: id must start with "${layer.id}-"`);
    else if (!/^\d{3,}$/.test(m.id.slice(layer.id.length + 1))) warn(`${where}: id suffix should be a zero padded number (NNN)`);
    if (m.layer !== undefined && m.layer !== layer.id) err(`${where}: "layer" is "${m.layer}"`);
    if (typeof m.name !== 'string' || !m.name.trim()) err(`${where}: empty name`);
    if (typeof m.tip !== 'string' || !m.tip.trim()) err(`${where}: empty tip`);
    if (!isNum(m.x) || !isNum(m.y)) err(`${where}: x and y must be numbers`);
    else if (bounds && (m.x < bounds.minX || m.x > bounds.maxX || m.y < bounds.minY || m.y > bounds.maxY)) err(`${where}: (${m.x}, ${m.y}) is outside config.worldBounds`);
    if (transform && isNum(m.x) && isNum(m.y)) {
      const [px, py] = transform.toPixel(m.x, m.y);
      if (px < 0 || py < 0 || px > (config.tiles?.width ?? Infinity) || py > (config.tiles?.height ?? Infinity)) offImage.push(m.id);
    }
    if (m.z !== undefined && m.z !== null && !isNum(m.z)) err(`${where}: z must be a number`);
    if (m.shape === 'polygon') {
      if (!Array.isArray(m.points) || m.points.length < 3 || !m.points.every((p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1]))) err(`${where}: polygon needs "points" with at least 3 [x, y] pairs`);
      else if (bounds && m.points.some(([x, y]) => x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY)) err(`${where}: a polygon point is outside config.worldBounds`);
    }
    if (m.achievements !== undefined) {
      if (!Array.isArray(m.achievements)) err(`${where}: "achievements" must be an array`);
      else checkAchRefs(m.achievements, where);
    }
    for (const id of Array.isArray(m.checklist) ? m.checklist : []) if (completion && !completionItemIds.has(id)) err(`${where}: checklist item "${id}" is not in completion.json`);
    if (m.info) row.info += 1; else tickable += 1;
    if (m.unverified) {
      row.unverified += 1;
      row.unverifiedIds.push(m.id);
      if (typeof m.sourceNote !== 'string' || !m.sourceNote.trim()) warn(`${where}: unverified but has no sourceNote`);
    }
  }
  row.found = list.length;
  row.tickable = tickable;
  if (isNum(layer.total) && tickable !== layer.total) err(`layer ${layer.id}: layers.json says total ${layer.total}, found ${tickable} tickable marker${tickable === 1 ? '' : 's'}`);
  if (isNum(layer.need) && layer.need > tickable) err(`layer ${layer.id}: need ${layer.need} is more than the ${tickable} tickable markers`);
  const required = list.filter((m) => m && m.required && !m.info).length;
  if (required && isNum(layer.need) && required !== layer.need) warn(`layer ${layer.id}: ${required} markers are flagged required but need is ${layer.need}`);
}

if (offImage.length) warn(`${offImage.length} marker${offImage.length === 1 ? ' lands' : 's land'} outside the map image with the current calibration: ${offImage.slice(0, 8).join(', ')}${offImage.length > 8 ? '...' : ''}`);

// Marker files with no layer definition.
const markerDir = path.join(DATA, 'markers');
if (fs.existsSync(markerDir)) {
  for (const f of fs.readdirSync(markerDir)) {
    if (f.endsWith('.json') && !layerIds.has(f.slice(0, -5))) err(`data/markers/${f} has no layer in layers.json`);
  }
}

// ---- achievements -----------------------------------------------------------
const checkLayerRef = (id, where) => { if (!layerIds.has(id)) err(`${where}: layer "${id}" does not exist`); };
if (achievements) {
  if (!Array.isArray(achievements)) err('achievements.json must be an array');
  else {
    if (achievements.length !== EXPECTED_ACHIEVEMENTS) err(`expected ${EXPECTED_ACHIEVEMENTS} achievements, found ${achievements.length}`);
    const owned = achievements.filter((a) => a.owned === true).length;
    if (owned !== EXPECTED_OWNED) err(`expected ${EXPECTED_OWNED} achievements with owned: true, found ${owned}`);
    const seen = new Set();
    for (const a of achievements) {
      const where = `achievement ${a.id ?? '(no id)'}`;
      if (!a.id) { err('an achievement has no id'); continue; }
      if (seen.has(a.id)) err(`duplicate achievement id "${a.id}"`);
      seen.add(a.id);
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.id)) err(`${where}: id must be kebab-case`);
      if (!a.name?.trim()) err(`${where}: empty name`);
      if (!a.description?.trim()) err(`${where}: empty description`);
      if (!MODES.includes(a.mode)) err(`${where}: unknown mode "${a.mode}"`);
      for (const e of a.lockedByEnding || []) if (!['A', 'B', 'C'].includes(e)) err(`${where}: lockedByEnding has "${e}"`);
      for (const id of a.layers || []) checkLayerRef(id, where);
      const stepIds = new Set();
      for (const s of a.steps || []) {
        if (!s.id) err(`${where}: a step has no id`);
        else if (stepIds.has(s.id)) err(`${where}: duplicate step id "${s.id}"`);
        stepIds.add(s.id);
        if (!s.text?.trim()) err(`${where}: step ${s.id} has no text`);
        if (s.type !== 'layer' && s.type !== 'manual') err(`${where}: step ${s.id} has unknown type "${s.type}"`);
        if (s.type === 'layer') {
          const ids = s.layers || (s.layer ? [s.layer] : []);
          if (!ids.length) err(`${where}: layer step ${s.id} names no layer`);
          for (const id of ids) checkLayerRef(id, `${where} step ${s.id}`);
        }
      }
    }
  }
}

// ---- completion -------------------------------------------------------------
if (completion) {
  if (!Array.isArray(completion.groups)) err('completion.json needs a "groups" array');
  else {
    const itemIds = new Set();
    const groupIds = new Set();
    const weightSum = completion.groups.reduce((n, g) => n + (isNum(g.weight) ? g.weight : 0), 0);
    if (weightSum !== 0 && Math.abs(weightSum - 100) > 0.01) warn(`completion group weights add up to ${weightSum}, not 100`);
    for (const g of completion.groups) {
      const where = `completion group ${g.id ?? '(no id)'}`;
      if (!g.id) err('a completion group has no id');
      if (groupIds.has(g.id)) err(`duplicate completion group "${g.id}"`);
      groupIds.add(g.id);
      for (const it of g.items || []) {
        if (!it.id) { err(`${where}: an item has no id`); continue; }
        if (itemIds.has(it.id)) err(`${where}: duplicate item id "${it.id}"`);
        itemIds.add(it.id);
        if (!(it.text || it.name || '').trim()) err(`${where}: item ${it.id} has no text`);
      }
      for (const l of g.layerLinks || []) checkLayerRef(l.layer, where);
      for (const it of g.items || []) if (it.layerHint) checkLayerRef(it.layerHint, `${where} item ${it.id}`);
      const cap = (g.items || []).length + (g.layerLinks || []).reduce((n, l) => n + (isNum(l.need) ? l.need : 0), 0);
      if (isNum(g.need) && cap > 0 && g.need > cap && !(g.layerLinks || []).some((l) => !isNum(l.need))) warn(`${where}: need ${g.need} can never be reached (only ${cap} tickable)`);
    }
  }
}

// ---- report -----------------------------------------------------------------
const pad = (s, n) => String(s).padEnd(n);
console.log('\nLayer                  expected  found  info  unverified');
console.log('---------------------  --------  -----  ----  ----------');
for (const r of report) {
  console.log(`${pad(r.layer, 21)}  ${pad(r.expected ?? 'n/a', 8)}  ${pad(r.tickable ?? 'no file', 5)}  ${pad(r.info || '', 4)}  ${r.unverified || (r.found === null ? '' : 0)}`);
}
const totalMarkers = report.reduce((n, r) => n + (r.found || 0), 0);
const totalUnverified = report.reduce((n, r) => n + r.unverified, 0);
console.log(`\n${totalMarkers} markers in ${report.filter((r) => r.found !== null).length} of ${layers.length} layers, ${totalUnverified} unverified.`);
if (achievements) console.log(`${achievements.length} achievements, ${achievements.filter((a) => a.owned === true).length} owned.`);

if (process.argv.includes('--unverified')) {
  for (const r of report) if (r.unverifiedIds.length) console.log(`\n${r.layer} unverified:\n  ${r.unverifiedIds.join(', ')}`);
} else if (totalUnverified) {
  console.log('Run "npm run validate -- --unverified" to list every unverified marker id.');
}

if (warnings.length) {
  console.log(`\n${warnings.length} warning${warnings.length === 1 ? '' : 's'}:`);
  for (const w of warnings) console.log(`  warn  ${w}`);
}
if (errors.length) {
  console.log(`\n${errors.length} error${errors.length === 1 ? '' : 's'}:`);
  for (const e of errors) console.log(`  ERROR ${e}`);
  console.log('');
  process.exit(1);
}
console.log('\nNo errors.\n');
