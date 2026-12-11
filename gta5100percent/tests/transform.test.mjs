import test from 'node:test';
import assert from 'node:assert/strict';
import { solveAffine, invertAffine, makeTransform, residuals, validatePoints } from '../js/transform.js';

// Build three calibration pairs from a known world -> pixel matrix.
function pairsFrom(m, worlds) {
  return worlds.map(([x, y], i) => ({
    name: `p${i}`,
    world: { x, y },
    pixel: { x: m.a * x + m.b * y + m.c, y: m.d * x + m.e * y + m.f },
  }));
}

const WORLD_SAMPLES = [
  [0, 0], [-3000, 6500], [3400, -5200], [-1336.2, -3044.1], [501.9, 5604.3],
  [-275.5, 6635.8], [8000, 9500], [-7000, -5500], [123.456, -987.654],
];
const TRIANGLE = [[-1336, -3044], [502, 5604], [-276, 6636]];

function assertRoundTrip(t, tolerance = 0.5) {
  for (const [x, y] of WORLD_SAMPLES) {
    const [px, py] = t.toPixel(x, y);
    const [wx, wy] = t.toWorld(px, py);
    assert.ok(Math.hypot(wx - x, wy - y) < tolerance, `round trip drifted for ${x},${y}: got ${wx},${wy}`);
  }
}

test('plain GTA-style map: x right, y up, uniform scale', () => {
  // 0.66 px per unit, y flipped, origin offset.
  const m = { a: 0.66, b: 0, c: 3756, d: 0, e: -0.66, f: 5528 };
  const t = makeTransform(pairsFrom(m, TRIANGLE));
  for (const k of 'abcdef') assert.ok(Math.abs(t.matrix[k] - m[k]) < 1e-6, `matrix.${k}`);
  assertRoundTrip(t);
  const [px, py] = t.toPixel(0, 0);
  assert.ok(Math.abs(px - 3756) < 1e-6 && Math.abs(py - 5528) < 1e-6);
});

test('rotated map (30 degrees) round trips', () => {
  const r = Math.PI / 6, s = 0.7;
  const m = { a: s * Math.cos(r), b: -s * Math.sin(r), c: 4000, d: -s * Math.sin(r), e: -s * Math.cos(r), f: 6000 };
  assertRoundTrip(makeTransform(pairsFrom(m, TRIANGLE)));
});

test('90 degree rotation with non-uniform scale and shear round trips', () => {
  const m = { a: 0.02, b: 1.31, c: -250, d: 0.48, e: 0.11, f: 9000 };
  assertRoundTrip(makeTransform(pairsFrom(m, TRIANGLE)));
});

test('tiny and huge scales stay within 0.5 world units', () => {
  for (const s of [0.004, 0.66, 37.5]) {
    const m = { a: s, b: 0, c: 10, d: 0, e: -s, f: 20 };
    assertRoundTrip(makeTransform(pairsFrom(m, TRIANGLE)));
  }
});

test('the calibration points themselves map exactly', () => {
  const pts = [
    { world: { x: -7000, y: 9500 }, pixel: { x: 0, y: 0 } },
    { world: { x: 8000, y: 9500 }, pixel: { x: 11008, y: 0 } },
    { world: { x: -7000, y: -5500 }, pixel: { x: 0, y: 11008 } },
  ];
  const t = makeTransform(pts);
  for (const p of pts) {
    const [px, py] = t.toPixel(p.world.x, p.world.y);
    assert.ok(Math.hypot(px - p.pixel.x, py - p.pixel.y) < 1e-6);
    const [wx, wy] = t.toWorld(p.pixel.x, p.pixel.y);
    assert.ok(Math.hypot(wx - p.world.x, wy - p.world.y) < 1e-6);
  }
});

test('the order of the three points does not matter', () => {
  const m = { a: 0.66, b: 0.05, c: 3756, d: -0.03, e: -0.66, f: 5528 };
  const pts = pairsFrom(m, TRIANGLE);
  const t1 = makeTransform(pts);
  const t2 = makeTransform([pts[2], pts[0], pts[1]]);
  for (const k of 'abcdef') assert.ok(Math.abs(t1.matrix[k] - t2.matrix[k]) < 1e-9);
});

test('invertAffine is the inverse of solveAffine', () => {
  const m = solveAffine(pairsFrom({ a: 0.5, b: 0.2, c: 1, d: -0.1, e: -0.6, f: 2 }, TRIANGLE));
  const back = invertAffine(invertAffine(m));
  for (const k of 'abcdef') assert.ok(Math.abs(back[k] - m[k]) < 1e-9);
});

test('collinear or malformed points are rejected with a clear error', () => {
  const m = { a: 1, b: 0, c: 0, d: 0, e: -1, f: 0 };
  assert.throws(() => makeTransform(pairsFrom(m, [[0, 0], [10, 10], [20, 20]])), /collinear/i);
  assert.throws(() => makeTransform(pairsFrom(m, [[5, 5], [5, 5], [20, 0]])), /collinear/i);
  assert.throws(() => makeTransform(pairsFrom(m, TRIANGLE).slice(0, 2)), /3 calibration points/);
  assert.equal(typeof validatePoints([{ world: { x: 'a', y: 0 }, pixel: { x: 0, y: 0 } }, {}, {}]), 'string');
  // Distinct world points squashed onto one pixel line cannot be inverted.
  assert.throws(() => makeTransform([
    { world: { x: 0, y: 0 }, pixel: { x: 0, y: 0 } },
    { world: { x: 10, y: 0 }, pixel: { x: 10, y: 10 } },
    { world: { x: 0, y: 10 }, pixel: { x: 20, y: 20 } },
  ]), /collinear|invert/i);
});

test('residuals report the error at extra landmarks', () => {
  const m = { a: 0.66, b: 0, c: 3756, d: 0, e: -0.66, f: 5528 };
  const t = makeTransform(pairsFrom(m, TRIANGLE));
  const [good] = pairsFrom(m, [[1000, 1000]]);
  const bad = { name: 'off', world: { x: 1000, y: 1000 }, pixel: { x: good.pixel.x + 6.6, y: good.pixel.y } };
  const r = residuals(t, [good, bad]);
  assert.ok(r[0].pixelError < 1e-6);
  assert.ok(Math.abs(r[1].pixelError - 6.6) < 1e-6);
  assert.ok(Math.abs(r[1].worldError - 10) < 1e-6);
});
