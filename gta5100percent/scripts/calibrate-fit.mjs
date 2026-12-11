#!/usr/bin/env node
// Least-squares affine fit between GTA V world coordinates and z7 map pixels.
//
//   node scripts/calibrate-fit.mjs                     fit the built-in landmark list, print residuals
//   node scripts/calibrate-fit.mjs --landmarks f.json  use your own list (same shape as LANDMARKS below)
//   node scripts/calibrate-fit.mjs --config            also print the "worldBounds" + "calibration" JSON for data/config.json
//   node scripts/calibrate-fit.mjs --check             compare data/config.json (its 3 points) against the landmark list
//   options: --width N --height N (image size in z7 px, default 11000), --anchors a,b,c (landmark ids for the 3 config points)
//
// Model (same layout as js/transform.js):
//   px = a*wx + b*wy + c
//   py = d*wx + e*wy + f
// Pixels are z7 pixels of the tile set, origin top-left, y down. World is in-game x (east), y (north).
//
// Landmark fields:
//   id, name, world {x,y}, pixel {x,y}
//   use: "fit"   -> well-defined point, goes into the least-squares fit
//        "check" -> loosely defined (a spot somewhere on a pier, a summit...), only reported
//   note, sources
// Pixel positions were read off the *satellite* style. See data/sources/calibration.md.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PASTEBIN = 'https://pastebin.com/eEQj7Rcf';
const MENYOO = 'https://github.com/MAFINS/MenyooSP/blob/master/Solution/source/Submenus/Teleport/Locations.cpp';

export const LANDMARKS = [
  // ---- well-defined points (used for the fit) ----
  { id: 'maze-bank', name: 'Maze Bank Tower, roof helipad (centre)', use: 'fit',
    world: { x: -74.98, y: -818.42 }, pixel: { x: 4977, y: 8146 },
    note: 'World = mean of two sources (-74.94,-818.63 and -75.02,-818.22).', sources: [PASTEBIN, MENYOO] },
  { id: 'zancudo-tower', name: 'Fort Zancudo control tower (top)', use: 'fit',
    world: { x: -2357.11, y: 3249.2 }, pixel: { x: 2957.6, y: 4546.5 },
    note: 'World = mean of two sources (-2356.09,3248.65 and -2358.13,3249.75).', sources: [PASTEBIN, MENYOO] },
  { id: 'lighthouse', name: 'El Gordo lighthouse (red lantern roof)', use: 'fit',
    world: { x: 3433.66, y: 5175.41 }, pixel: { x: 8077.5, y: 2846 },
    note: 'One source ("On top of Light house").', sources: [PASTEBIN] },
  { id: 'observatory', name: 'Galileo Observatory, main dome (centre)', use: 'fit',
    world: { x: -438.8, y: 1076.1 }, pixel: { x: 4655.5, y: 6471.5 },
    note: 'One source ("Galileo Observatory Roof").', sources: [MENYOO] },
  { id: 'prison-tower', name: 'Bolingbroke Penitentiary, guard tower at the west wall corner', use: 'fit',
    world: { x: 1541.63, y: 2470.14 }, pixel: { x: 6404.5, y: 5237.5 },
    note: 'One source ("Prison Tower").', sources: [PASTEBIN] },
  { id: 'ferris-wheel', name: 'Del Perro Pier Ferris wheel (hub)', use: 'fit',
    world: { x: -1664.17, y: -1126.53 }, pixel: { x: 3570.4, y: 8418 },
    note: '"Middle of Ferris Wheel". A second source gives the boarding spot at ground level, 6.7 units away (-1670.7,-1125.0).', sources: [PASTEBIN, MENYOO] },
  { id: 'sandy-crane', name: 'Sandy Shores building-site crane (mast top)', use: 'fit',
    world: { x: 1051.21, y: 2280.45 }, pixel: { x: 5972, y: 5405.5 },
    note: 'One source ("Sandy Shores Building Site Crane").', sources: [MENYOO] },
  { id: 'windmill', name: 'RON Alternates wind farm, turbine the trainer teleports onto', use: 'fit',
    world: { x: 2026.68, y: 1842.68 }, pixel: { x: 6836.4, y: 5793.9 },
    note: 'One source ("Windmill Top"). Pixel = tower base in the satellite image.', sources: [MENYOO] },

  // ---- loosely defined points (reported only) ----
  { id: 'satellite-dish', name: 'Grand Senora radio telescope dish (on the dish)', use: 'check',
    world: { x: 2034.99, y: 2953.11 }, pixel: { x: 6846, y: 4812 },
    note: 'Source point is somewhere on a tilted dish about 20 px across; pixel = dish centre.', sources: [MENYOO] },
  { id: 'chiliad', name: 'Mount Chiliad summit platform', use: 'check',
    world: { x: 450.03, y: 5567.58 }, pixel: { x: 5442, y: 2498 },
    note: 'World = mean of two sources (450.72,5566.61 and 449.35,5568.54). Summit is a soft shape in the image, +-5 px.', sources: [PASTEBIN, MENYOO] },
  { id: 'paleto-pier', name: 'Paleto Bay pier, end platform', use: 'check',
    world: { x: -275.52, y: 6635.84 }, pixel: { x: 4800, y: 1555 },
    note: 'Source point is somewhere on the end platform; pixel = platform centre.', sources: [MENYOO] },
  { id: 'chumash-pier', name: 'Chumash pier, end platform', use: 'check',
    world: { x: -3426.68, y: 967.74 }, pixel: { x: 2019, y: 6567 },
    note: 'Source point is somewhere on the end platform (20 x 30 px); pixel = platform centre.', sources: [MENYOO] },
  { id: 'elysian-tank', name: 'Elysian Island, large round storage tank (roof centre)', use: 'check',
    world: { x: 338.2, y: -2715.9 }, pixel: { x: 5343, y: 9830 },
    note: 'Source point ("Elysian Island", z 38.5) is on the tank roof, not necessarily its centre; tank is about 55 px across.', sources: [MENYOO] },
  { id: 'lsia-taxiway', name: 'LSIA, taxiway crossing between the two parallel runways', use: 'check',
    world: { x: -1336, y: -3044 }, pixel: { x: 3862, y: 10114 },
    note: 'Source point ("Airport Runway") is rounded to whole units and assumed to be this crossing.', sources: [MENYOO] },
  { id: 'far-north-islet', name: 'Northernmost islet off Paleto/Procopio', use: 'check',
    world: { x: 24.78, y: 7644.1 }, pixel: { x: 5062, y: 668 },
    note: 'Source point ("Far North San Andreas") is somewhere on an islet about 50 x 90 px; pixel = islet centre.', sources: [MENYOO] },
];

// ---------- maths ----------
function solve3x3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let j = i + 1; j < 3; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-12) throw new Error('Landmarks are collinear: cannot fit.');
    for (let j = 0; j < 3; j++) {
      if (j === i) continue;
      const f = M[j][i] / M[i][i];
      for (let k = i; k < 4; k++) M[j][k] -= f * M[i][k];
    }
  }
  return M.map((r, i) => r[3] / r[i]);
}

/** Least-squares world -> pixel affine from N >= 3 pairs. */
export function fitAffine(points) {
  if (points.length < 3) throw new Error('Need at least 3 landmarks.');
  // centre the world coordinates for numerical stability, then undo
  const mx = points.reduce((s, p) => s + p.world.x, 0) / points.length;
  const my = points.reduce((s, p) => s + p.world.y, 0) / points.length;
  const N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
  for (const p of points) {
    const v = [p.world.x - mx, p.world.y - my, 1];
    for (let i = 0; i < 3; i++) {
      bx[i] += v[i] * p.pixel.x; by[i] += v[i] * p.pixel.y;
      for (let j = 0; j < 3; j++) N[i][j] += v[i] * v[j];
    }
  }
  const [a, b, c0] = solve3x3(N, bx);
  const [d, e, f0] = solve3x3(N, by);
  return { a, b, c: c0 - a * mx - b * my, d, e, f: f0 - d * mx - e * my };
}

export function invert(m) {
  const det = m.a * m.e - m.b * m.d;
  const a = m.e / det, b = -m.b / det, d = -m.d / det, e = m.a / det;
  return { a, b, c: -(a * m.c + b * m.f), d, e, f: -(d * m.c + e * m.f) };
}
export const apply = (m, x, y) => [m.a * x + m.b * y + m.c, m.d * x + m.e * y + m.f];

export function residual(m, inv, p) {
  const [px, py] = apply(m, p.world.x, p.world.y);
  const [wx, wy] = apply(inv, p.pixel.x, p.pixel.y);
  return {
    dpx: p.pixel.x - px, dpy: p.pixel.y - py, px: Math.hypot(p.pixel.x - px, p.pixel.y - py),
    dwx: wx - p.world.x, dwy: wy - p.world.y, world: Math.hypot(wx - p.world.x, wy - p.world.y),
  };
}

function solveExact3(pts) { return fitAffine(pts); }

// ---------- cli ----------
function args() {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) continue;
    const k = a[i].slice(2);
    if (i + 1 < a.length && !a[i + 1].startsWith('--')) o[k] = a[++i]; else o[k] = true;
  }
  return o;
}
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const pad = (s, n) => String(s).padEnd(n);
const num = (n, w = 7, d = 1) => n.toFixed(d).padStart(w);

function table(title, pts, m, inv) {
  console.log(`\n${title}`);
  console.log(`${pad('landmark', 58)}  dpx    dpy   |px|    dwx    dwy  |world|`);
  let ss = 0, mx = 0;
  for (const p of pts) {
    const r = residual(m, inv, p);
    ss += r.world ** 2; mx = Math.max(mx, r.world);
    console.log(`${pad(p.name.slice(0, 58), 58)}${num(r.dpx, 5)} ${num(r.dpy, 6)} ${num(r.px, 6)} ${num(r.dwx, 6)} ${num(r.dwy, 6)} ${num(r.world, 7)}`);
  }
  if (pts.length) console.log(`${pad(`  (${pts.length} points)`, 58)} RMS ${num(Math.sqrt(ss / pts.length), 5)} world units, max ${num(mx, 5)}`);
}

function main() {
  const o = args();
  const W = Number(o.width || 11000), H = Number(o.height || 11000);
  const landmarks = o.landmarks ? JSON.parse(fs.readFileSync(o.landmarks, 'utf8')) : LANDMARKS;
  const fitPts = landmarks.filter((p) => (p.use || 'fit') === 'fit');
  const chkPts = landmarks.filter((p) => p.use === 'check');

  if (o.check) {
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/config.json'), 'utf8'));
    const m = solveExact3(cfg.calibration.points), inv = invert(m);
    console.log('Transform from the 3 points in data/config.json:');
    console.log(`  px = ${m.a.toFixed(6)}*x + ${m.b.toFixed(6)}*y + ${m.c.toFixed(2)}`);
    console.log(`  py = ${m.d.toFixed(6)}*x + ${m.e.toFixed(6)}*y + ${m.f.toFixed(2)}`);
    table('Residuals of the built-in landmarks against data/config.json', landmarks, m, inv);
    return;
  }

  const m = fitAffine(fitPts), inv = invert(m);
  const sx = Math.hypot(m.a, m.d), sy = Math.hypot(m.b, m.e);
  console.log(`Least-squares affine fit over ${fitPts.length} landmarks (world -> z7 pixel):`);
  console.log(`  px = ${m.a.toFixed(6)} * x + ${m.b.toFixed(6)} * y + ${m.c.toFixed(3)}`);
  console.log(`  py = ${m.d.toFixed(6)} * x + ${m.e.toFixed(6)} * y + ${m.f.toFixed(3)}`);
  console.log('Inverse (z7 pixel -> world):');
  console.log(`  x  = ${inv.a.toFixed(6)} * px + ${inv.b.toFixed(6)} * py + ${inv.c.toFixed(3)}`);
  console.log(`  y  = ${inv.d.toFixed(6)} * px + ${inv.e.toFixed(6)} * py + ${inv.f.toFixed(3)}`);
  console.log(`Scale: ${sx.toFixed(5)} px per world unit along x, ${sy.toFixed(5)} along y  (${(1 / sx).toFixed(4)} / ${(1 / sy).toFixed(4)} world units per z7 px)`);
  console.log(`Rotation of the world x axis: ${(Math.atan2(m.d, m.a) * 180 / Math.PI).toFixed(3)} deg; world origin (0,0) is at pixel (${m.c.toFixed(1)}, ${m.f.toFixed(1)})`);

  table('Fit landmarks (pixel measured minus pixel predicted; world = where the measured pixel lands minus source)', fitPts, m, inv);
  table('Check landmarks (not in the fit, loosely defined)', chkPts, m, inv);

  // leave-one-out: how far does each fit landmark land when it is left out of the fit
  console.log('\nLeave-one-out (each fit landmark predicted from the others):');
  for (const p of fitPts) {
    const mm = fitAffine(fitPts.filter((q) => q !== p));
    const r = residual(mm, invert(mm), p);
    console.log(`  ${pad(p.name.slice(0, 56), 56)} ${num(r.world, 6)} world units (${num(r.px, 5)} px)`);
  }

  const corners = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => apply(inv, x, y));
  const worldBounds = {
    minX: r1(Math.min(...corners.map((c) => c[0]))), maxX: r1(Math.max(...corners.map((c) => c[0]))),
    minY: r1(Math.min(...corners.map((c) => c[1]))), maxY: r1(Math.max(...corners.map((c) => c[1]))),
  };
  console.log(`\nWorld rectangle covered by the ${W} x ${H} image:`, JSON.stringify(worldBounds));

  if (o.config) {
    const ids = String(o.anchors || 'maze-bank,zancudo-tower,lighthouse').split(',');
    const anchors = ids.map((id) => {
      const p = landmarks.find((q) => q.id === id);
      if (!p) throw new Error(`Unknown landmark id for --anchors: ${id}`);
      return p;
    });
    // The 3 config points sit exactly on the least-squares fit: the landmark's world position
    // paired with the pixel the fit predicts for it. The app's 3-point solve then reproduces the
    // full fit instead of inheriting the individual reading error of three landmarks.
    const points = anchors.map((p) => {
      const [px, py] = apply(m, p.world.x, p.world.y);
      const r = residual(m, inv, p);
      return {
        name: p.name, world: { x: p.world.x, y: p.world.y }, pixel: { x: r2(px), y: r2(py) },
        measuredPixel: p.pixel,
        note: `Pixel is the least-squares position from ${fitPts.length} landmarks; the position read off the satellite tiles is ${r.px.toFixed(1)} px (${r.world.toFixed(1)} world units) away.`,
      };
    });
    const m3 = solveExact3(points), inv3 = invert(m3);
    const rest = landmarks.filter((p) => !ids.includes(p.id));
    const checkPoints = rest.map((p) => {
      const r = residual(m3, inv3, p);
      return {
        name: p.name, world: p.world, pixel: p.pixel,
        residual: { world: r1(r.world), px: r1(r.px) },
        usedInFit: (p.use || 'fit') === 'fit', note: p.note,
      };
    });
    console.log('\n--- paste into data/config.json ---');
    console.log(JSON.stringify({ worldBounds, calibration: { provisional: false, points, checkPoints } }, null, 2));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
