#!/usr/bin/env node
// Copy or convert the GTA V map tile pyramid into the project.
//
//   node scripts/make-tiles.mjs --src <dir> [--out tiles] [--format png|webp] [--quality 90]
//                               [--styles atlas,road,satellite,street,uv] [--lossless street]
//                               [--sharp-from <dir with node_modules/sharp>] [--force]
//
// <dir> holds one folder per style with files named {z}-{x}_{y}.png (256 px tiles, z 0..7).
// Output: <out>/<style>/{z}-{x}_{y}.<ext>
//
//   --format png   plain file copy, no dependencies (default)
//   --format webp  re-encode with sharp (alpha is kept). Styles listed in --lossless (default: street,
//                  a sparse transparent label overlay) are written as lossless WebP, the rest at --quality.
//
// sharp is only needed for webp. It is looked up from this project, then from the current
// directory, then from --sharp-from. Install it with `npm i -D sharp` if it is missing.
// After changing the format, set "ext" for each style in data/config.json to match.
//
// The source folder is treated as data only: nothing in it is executed, and only files whose
// names match the tile pattern are read.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TILE_RE = /^([0-9])-([0-9]{1,3})_([0-9]{1,3})\.png$/;
const DEFAULT_STYLES = ['atlas', 'road', 'satellite', 'street', 'uv'];

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) o[k] = argv[++i]; else o[k] = true;
  }
  return o;
}

function usage(msg) {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error('Usage: node scripts/make-tiles.mjs --src <dir> [--out tiles] [--format png|webp] [--quality 90]');
  console.error('       [--styles atlas,road,satellite,street,uv] [--lossless street] [--sharp-from <dir>] [--force]');
  process.exit(msg ? 1 : 0);
}

async function loadSharp(extraDir) {
  const bases = [path.join(ROOT, 'package.json'), path.join(process.cwd(), 'package.json')];
  if (extraDir) bases.push(path.join(path.resolve(extraDir), 'package.json'));
  for (const base of bases) {
    try {
      const mod = createRequire(base)('sharp');
      return mod.default || mod;
    } catch { /* try the next place */ }
  }
  throw new Error('The "sharp" package is needed for --format webp. Run `npm i -D sharp` in the project, or pass --sharp-from <dir> pointing at a folder that has node_modules/sharp.');
}

async function pool(items, size, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i], i); }
  });
  await Promise.all(workers);
}

const mb = (n) => (n / 1048576).toFixed(1);

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || o.h) usage();
  if (!o.src || o.src === true) usage('--src <dir> is required (the folder that holds atlas/, road/, satellite/, street/, uv/).');
  const src = path.resolve(String(o.src));
  const out = path.resolve(ROOT, String(o.out && o.out !== true ? o.out : 'tiles'));
  const format = String(o.format && o.format !== true ? o.format : 'png').toLowerCase();
  if (!['png', 'webp'].includes(format)) usage('--format must be png or webp.');
  const quality = Number(o.quality && o.quality !== true ? o.quality : 90);
  if (!(quality >= 1 && quality <= 100)) usage('--quality must be between 1 and 100.');
  const styles = String(o.styles && o.styles !== true ? o.styles : DEFAULT_STYLES.join(',')).split(',').map((s) => s.trim()).filter(Boolean);
  const lossless = new Set(String(o.lossless && o.lossless !== true ? o.lossless : 'street').split(',').map((s) => s.trim()));
  for (const s of styles) if (!/^[a-z0-9_-]+$/i.test(s)) usage(`Bad style name: ${s}`);
  if (!fs.existsSync(src)) usage(`Source folder not found: ${src}`);
  if (out === src || out.startsWith(src + path.sep)) usage('--out must not be inside --src.');

  const sharp = format === 'webp' ? await loadSharp(o['sharp-from'] && o['sharp-from'] !== true ? String(o['sharp-from']) : null) : null;
  if (sharp) sharp.cache(false);

  console.log(`Source: ${src}\nOutput: ${out}\nFormat: ${format}${format === 'webp' ? ` (quality ${quality}; lossless for: ${[...lossless].join(', ') || 'none'})` : ' (copy)'}\n`);
  let grandIn = 0, grandOut = 0;
  const summary = [];

  for (const style of styles) {
    const inDir = path.join(src, style);
    if (!fs.existsSync(inDir)) { console.warn(`  ${style}: not found in source, skipped`); continue; }
    const files = (await fsp.readdir(inDir)).filter((f) => TILE_RE.test(f));
    if (!files.length) { console.warn(`  ${style}: no tiles matching {z}-{x}_{y}.png, skipped`); continue; }
    const outDir = path.join(out, style);
    await fsp.mkdir(outDir, { recursive: true });

    // remove tiles left over from an earlier run in the other format
    const otherExt = format === 'webp' ? '.png' : '.webp';
    for (const f of await fsp.readdir(outDir)) {
      if (f.endsWith(otherExt) && TILE_RE.test(f.replace(/\.[a-z]+$/, '.png'))) await fsp.rm(path.join(outDir, f));
    }

    let bytesIn = 0, bytesOut = 0, done = 0, skipped = 0;
    const zooms = new Set();
    await pool(files, 8, async (f) => {
      zooms.add(Number(f[0]));
      const from = path.join(inDir, f);
      const to = path.join(outDir, format === 'webp' ? f.replace(/\.png$/, '.webp') : f);
      const st = await fsp.stat(from);
      bytesIn += st.size;
      if (!o.force && fs.existsSync(to) && (await fsp.stat(to)).mtimeMs >= st.mtimeMs) {
        bytesOut += (await fsp.stat(to)).size; skipped++; return;
      }
      if (format === 'png') {
        await fsp.copyFile(from, to);
        bytesOut += st.size;
      } else {
        const input = await fsp.readFile(from);
        const opts = lossless.has(style)
          ? { lossless: true, effort: 6 }
          : { quality, alphaQuality: 100, effort: 6, smartSubsample: true };
        const buf = await sharp(input).webp(opts).toBuffer();
        await fsp.writeFile(to, buf);
        bytesOut += buf.length;
      }
      if (++done % 500 === 0) process.stdout.write(`  ${style}: ${done + skipped}/${files.length}\r`);
    });
    const z = [...zooms].sort((a, b) => a - b);
    console.log(`  ${style.padEnd(10)} ${String(files.length).padStart(5)} tiles (z${z[0]}..z${z[z.length - 1]})  ${mb(bytesIn).padStart(6)} MB -> ${mb(bytesOut).padStart(6)} MB${skipped ? `  (${skipped} already up to date)` : ''}`);
    summary.push({ style, tiles: files.length, bytesIn, bytesOut });
    grandIn += bytesIn; grandOut += bytesOut;
  }
  console.log(`\n  total      ${mb(grandIn).padStart(18)} MB -> ${mb(grandOut).padStart(6)} MB`);
  console.log(`\nSet "ext": "${format}" for these styles in data/config.json if it is not already.`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
