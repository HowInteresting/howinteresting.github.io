/**
 * Closed racing-line path: Chaikin smoothing, arc-length resampling, projection,
 * curvature and minimap helpers.
 *
 * Coordinate convention matches the host game:
 *   - Y up, X/Z ground plane, units are metres.
 *   - forward = [sin(yaw), 0, cos(yaw)]
 *   - right   = [-tz, 0, tx] for a tangent (tx, tz) (i.e. forward x up).
 */

const TWO_PI = Math.PI * 2;

function wrapAngle(rad) {
  if (!Number.isFinite(rad)) return 0;
  return ((((rad + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function finiteOr(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** One step of closed Chaikin corner cutting. */
function chaikinClosed(points) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const p = points[i];
    const q = points[(i + 1) % n];
    out.push(
      { x: p.x * 0.75 + q.x * 0.25, z: p.z * 0.75 + q.z * 0.25 },
      { x: p.x * 0.25 + q.x * 0.75, z: p.z * 0.25 + q.z * 0.75 },
    );
  }
  return out;
}

/**
 * Builds a closed, arc-length sampled track path.
 *
 * @param {Array<[number, number]>} controlPoints
 * @param {{ step?: number, smoothIterations?: number }} [options]
 */
export function createTrackPath(controlPoints, options = {}) {
  const raw = Array.isArray(controlPoints) ? controlPoints : [];
  let points = raw
    .map((p) => (Array.isArray(p) ? { x: finiteOr(p[0]), z: finiteOr(p[2] ?? p[1]) } : null))
    .filter(Boolean);

  if (points.length < 3) {
    throw new Error('createTrackPath needs at least 3 control points');
  }

  // Remove duplicate neighbours so Chaikin never degenerates.
  const cleaned = [];
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 0.5) cleaned.push(p);
  }
  points = cleaned;

  const iterations = clamp(Math.floor(finiteOr(options.smoothIterations, 3)), 0, 6);
  for (let i = 0; i < iterations; i += 1) {
    points = chaikinClosed(points);
  }

  // Closed polyline lengths.
  const n = points.length;
  const segLen = new Float64Array(n);
  const cumulative = new Float64Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    const p = points[i];
    const q = points[(i + 1) % n];
    segLen[i] = Math.hypot(q.x - p.x, q.z - p.z);
    cumulative[i + 1] = cumulative[i] + segLen[i];
  }
  const totalLength = cumulative[n];
  if (!(totalLength > 1)) {
    throw new Error('createTrackPath produced a zero-length track');
  }

  const targetStep = clamp(finiteOr(options.step, 4), 1.5, 12);
  const count = Math.max(16, Math.round(totalLength / targetStep));
  const step = totalLength / count;
  const samples = new Array(count);

  let segIndex = 0;
  for (let k = 0; k < count; k += 1) {
    const s = k * step;
    while (segIndex < n - 1 && cumulative[segIndex + 1] < s) segIndex += 1;
    while (segIndex > 0 && cumulative[segIndex] > s) segIndex -= 1;
    const p = points[segIndex];
    const q = points[(segIndex + 1) % n];
    const seg = Math.max(1e-6, segLen[segIndex]);
    const t = clamp((s - cumulative[segIndex]) / seg, 0, 1);
    samples[k] = {
      x: p.x + (q.x - p.x) * t,
      z: p.z + (q.z - p.z) * t,
      s,
      tx: (q.x - p.x) / seg,
      tz: (q.z - p.z) / seg,
      heading: Math.atan2(q.x - p.x, q.z - p.z),
      curv: 0,
      index: k,
    };
  }

  // Tangent from neighbours for a stable heading at every sample.
  for (let k = 0; k < count; k += 1) {
    const a = samples[(k - 1 + count) % count];
    const b = samples[(k + 1) % count];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.max(1e-6, Math.hypot(dx, dz));
    const tx = dx / len;
    const tz = dz / len;
    const sample = samples[k];
    sample.tx = tx;
    sample.tz = tz;
    sample.heading = Math.atan2(tx, tz);
    sample.rx = -tz;
    sample.rz = tx;
  }

  // Signed curvature (rad/m), then a small box blur.
  const rawCurv = new Float64Array(count);
  for (let k = 0; k < count; k += 1) {
    const prev = samples[(k - 1 + count) % count];
    const next = samples[(k + 1) % count];
    let delta = wrapAngle(next.heading - prev.heading);
    const arc = 2 * step;
    rawCurv[k] = delta / Math.max(1e-3, arc);
  }
  for (let k = 0; k < count; k += 1) {
    let acc = 0;
    let weight = 0;
    for (let o = -3; o <= 3; o += 1) {
      const w = 4 - Math.abs(o);
      acc += rawCurv[(k + o + count) % count] * w;
      weight += w;
    }
    const sample = samples[k];
    sample.curv = acc / weight;
    sample.rx = -sample.tz;
    sample.rz = sample.tx;
  }

  // Optionally rotate the loop so s = 0 starts at a cleaner straight.
  const startFraction = clamp(finiteOr(options.startFraction, 0), 0, 1);
  if (startFraction > 0.0001) {
    const shift = Math.round(startFraction * count) % count;
    if (shift > 0) {
      const rotated = new Array(count);
      for (let i = 0; i < count; i += 1) {
        const sample = samples[(shift + i) % count];
        sample.s = i * step;
        sample.index = i;
        rotated[i] = sample;
      }
      for (let i = 0; i < count; i += 1) samples[i] = rotated[i];
    }
  }

  // Bounding box for the minimap.
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const p = samples[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  const getSample = (s) => {
    const wrapped = ((s % totalLength) + totalLength) % totalLength;
    const f = wrapped / step;
    const i0 = Math.floor(f) % count;
    const i1 = (i0 + 1) % count;
    const t = f - Math.floor(f);
    const a = samples[i0];
    const b = samples[i1];
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      tx: a.tx + (b.tx - a.tx) * t,
      tz: a.tz + (b.tz - a.tz) * t,
      rx: a.rx + (b.rx - a.rx) * t,
      rz: a.rz + (b.rz - a.rz) * t,
      heading: a.heading + wrapAngle(b.heading - a.heading) * t,
      curv: a.curv + (b.curv - a.curv) * t,
      s: wrapped,
    };
  };

  /**
   * Projects a world position onto the track centreline.
   * Returns the nearest segment point, signed lateral side (+ = right), and
   * how far outside the road the point is.
   */
  const project = (x, z) => {
    const px = finiteOr(x);
    const pz = finiteOr(z);
    let bestDist2 = Infinity;
    let bestIndex = 0;
    let bestT = 0;
    let bestX = 0;
    let bestZ = 0;

    for (let i = 0; i < count; i += 1) {
      const a = samples[i];
      const b = samples[(i + 1) % count];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const len2 = abx * abx + abz * abz;
      const t = len2 > 1e-9 ? clamp(((px - a.x) * abx + (pz - a.z) * abz) / len2, 0, 1) : 0;
      const qx = a.x + abx * t;
      const qz = a.z + abz * t;
      const dx = px - qx;
      const dz = pz - qz;
      const dist2 = dx * dx + dz * dz;
      if (dist2 < bestDist2) {
        bestDist2 = dist2;
        bestIndex = i;
        bestT = t;
        bestX = qx;
        bestZ = qz;
      }
    }

    const a = samples[bestIndex];
    const b = samples[(bestIndex + 1) % count];
    // b.s wraps to 0 on the closing segment; use the true segment length there.
    const segS = b.s > a.s ? b.s - a.s : totalLength - a.s;
    let s = a.s + segS * bestT;
    if (s >= totalLength) s -= totalLength;
    const tx = a.tx + (b.tx - a.tx) * bestT;
    const tz = a.tz + (b.tz - a.tz) * bestT;
    const rx = -tz;
    const rz = tx;
    const dx = px - bestX;
    const dz = pz - bestZ;
    return {
      x: bestX,
      z: bestZ,
      s,
      index: bestIndex,
      dist: Math.sqrt(bestDist2),
      side: dx * rx + dz * rz,
      tx,
      tz,
      rx,
      rz,
      heading: Math.atan2(tx, tz),
      curv: a.curv + (b.curv - a.curv) * bestT,
    };
  };

  const getRaceLineOffset = (s, maxOffset) => {
    const sample = getSample(s);
    // Positive curvature = turning left; hug the inside (left => negative offset
    // on our right-positive side convention).
    return clamp(-sample.curv * 180, -maxOffset, maxOffset);
  };

  const minimapPoints = (targetWidth = 180, targetHeight = 180, padding = 10) => {
    const w = Math.max(20, targetWidth);
    const h = Math.max(20, targetHeight);
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = Math.min((w - padding * 2) / spanX, (h - padding * 2) / spanZ);
    const offsetX = (w - spanX * scale) * 0.5;
    const offsetZ = (h - spanZ * scale) * 0.5;
    return samples.map((p) => ({
      x: offsetX + (p.x - minX) * scale,
      y: offsetZ + (p.z - minZ) * scale,
    }));
  };

  const worldToMinimap = (x, z, targetWidth = 180, targetHeight = 180, padding = 10) => {
    const w = Math.max(20, targetWidth);
    const h = Math.max(20, targetHeight);
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = Math.min((w - padding * 2) / spanX, (h - padding * 2) / spanZ);
    const offsetX = (w - spanX * scale) * 0.5;
    const offsetZ = (h - spanZ * scale) * 0.5;
    return {
      x: offsetX + (x - minX) * scale,
      y: offsetZ + (z - minZ) * scale,
      scale,
    };
  };

  return {
    length: totalLength,
    step,
    samples,
    getSample,
    project,
    getRaceLineOffset,
    minimapPoints,
    worldToMinimap,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

/**
 * Deterministic pseudo-random generator used by the track scenery builder.
 * @param {number} seed
 */
export function createRng(seed = 1) {
  let state = (Math.floor(finiteOr(seed, 1)) || 1) >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
