// Affine transform between in-game world coordinates and z7 map pixels.
// Pure module: no DOM, runs in the browser and under node --test.
//
//   px = a*wx + b*wy + c
//   py = d*wx + e*wy + f
//
// Three non-collinear point pairs determine it exactly, including any
// rotation, flip, shear or non-uniform scale.

function solve3(p, key) {
  const [p1, p2, p3] = p;
  const x1 = p1.world.x, y1 = p1.world.y, u1 = p1.pixel[key];
  const x2 = p2.world.x, y2 = p2.world.y, u2 = p2.pixel[key];
  const x3 = p3.world.x, y3 = p3.world.y, u3 = p3.pixel[key];
  const det = x1 * (y2 - y3) - y1 * (x2 - x3) + (x2 * y3 - x3 * y2);
  const scale = Math.max(1, Math.abs(x1), Math.abs(x2), Math.abs(x3), Math.abs(y1), Math.abs(y2), Math.abs(y3));
  if (!Number.isFinite(det) || Math.abs(det) < 1e-9 * scale * scale) {
    throw new Error('Calibration points are collinear (or duplicated): pick three points that form a triangle.');
  }
  return [
    (u1 * (y2 - y3) - y1 * (u2 - u3) + (u2 * y3 - u3 * y2)) / det,
    (x1 * (u2 - u3) - u1 * (x2 - x3) + (x2 * u3 - x3 * u2)) / det,
    (x1 * (y2 * u3 - y3 * u2) - y1 * (x2 * u3 - x3 * u2) + u1 * (x2 * y3 - x3 * y2)) / det,
  ];
}

export function validatePoints(points) {
  if (!Array.isArray(points) || points.length !== 3) return 'Exactly 3 calibration points are needed.';
  for (const p of points) {
    const nums = [p?.world?.x, p?.world?.y, p?.pixel?.x, p?.pixel?.y];
    if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) return 'Every calibration point needs numeric world and pixel x/y.';
  }
  return null;
}

/** Solve world -> pixel from exactly three { world:{x,y}, pixel:{x,y} } pairs. */
export function solveAffine(points) {
  const problem = validatePoints(points);
  if (problem) throw new Error(problem);
  const [a, b, c] = solve3(points, 'x');
  const [d, e, f] = solve3(points, 'y');
  const det = a * e - b * d;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
    throw new Error('Calibration pixels are collinear: the transform cannot be inverted.');
  }
  return { a, b, c, d, e, f };
}

/** Invert a world -> pixel matrix into pixel -> world (same field layout). */
export function invertAffine(m) {
  const det = m.a * m.e - m.b * m.d;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) throw new Error('Transform is not invertible.');
  const a = m.e / det, b = -m.b / det, d = -m.d / det, e = m.a / det;
  return { a, b, c: -(a * m.c + b * m.f), d, e, f: -(d * m.c + e * m.f) };
}

export function applyAffine(m, x, y) {
  return [m.a * x + m.b * y + m.c, m.d * x + m.e * y + m.f];
}

/** Build both directions from three calibration pairs. */
export function makeTransform(points) {
  const matrix = solveAffine(points);
  const inverse = invertAffine(matrix);
  return {
    matrix,
    inverse,
    toPixel: (x, y) => applyAffine(matrix, x, y),
    toWorld: (px, py) => applyAffine(inverse, px, py),
    /** Map pixels per world unit (geometric mean of both axes). */
    scale: Math.sqrt(Math.abs(matrix.a * matrix.e - matrix.b * matrix.d)),
  };
}

/** Residual error in pixels and world units for extra landmarks. */
export function residuals(transform, checkPoints = []) {
  return checkPoints
    .filter((p) => validatePoints([p, p, p]) === null)
    .map((p) => {
      const [px, py] = transform.toPixel(p.world.x, p.world.y);
      const [wx, wy] = transform.toWorld(p.pixel.x, p.pixel.y);
      return {
        name: p.name || '',
        pixelError: Math.hypot(px - p.pixel.x, py - p.pixel.y),
        worldError: Math.hypot(wx - p.world.x, wy - p.world.y),
      };
    });
}
