import { repelStatePositions } from "./stateSpaceRepulsion";
import type { Vec3 } from "./types";

export const STEP_LENGTH = 16;
export interface DistancePair { a: number; b: number; steps: number; weight?: number }
export interface DistanceFit {
  positions: Vec3[];
  nodeCount: number;
  pairCount: number;
  method: "scaled" | "edges" | "stress";
  errors: { method: "scaled" | "edges" | "stress"; error: number }[];
  error: number;
  groups: { steps: number; count: number; mean: number; deviation: number }[];
}
const length = (p: Float64Array, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
function score(p: Float64Array, pairs: DistancePair[]): number {
  let energy = 0, weights = 0;
  for (const pair of pairs) { const weight = pair.weight ?? 1; energy += weight * ((length(p, pair.a, pair.b) - pair.steps) / pair.steps) ** 2; weights += weight; }
  return Math.sqrt(energy / Math.max(1e-12, weights));
}
function rescale(p: Float64Array, pairs: DistancePair[]): Float64Array {
  let numerator = 0, denominator = 0;
  for (const pair of pairs) {
    const distance = length(p, pair.a, pair.b), weight = (pair.weight ?? 1) / pair.steps ** 2;
    numerator += weight * distance * pair.steps; denominator += weight * distance ** 2;
  }
  const scale = denominator ? numerator / denominator : 1;
  return p.map((value) => value * scale);
}
function optimise(start: Float64Array, pairs: DistancePair[], pinned: number, iterations: number): Float64Array {
  let p = start.slice(), best = score(p, pairs), rate = .65;
  const degree = new Float64Array(p.length / 3);
  for (const pair of pairs) { const weight = (pair.weight ?? 1) / pair.steps ** 2; degree[pair.a] += weight; degree[pair.b] += weight; }
  for (let iteration = 0; iteration < iterations; iteration++) {
    const gradient = new Float64Array(p.length);
    for (const { a, b, steps, weight = 1 } of pairs) {
      let dx = p[a * 3] - p[b * 3], dy = p[a * 3 + 1] - p[b * 3 + 1], dz = p[a * 3 + 2] - p[b * 3 + 2];
      let distance = Math.hypot(dx, dy, dz);
      if (distance < 1e-8) { dx = .001; dy = a < b ? .001 : -.001; dz = .0005; distance = Math.hypot(dx, dy, dz); }
      const factor = weight * (1 - steps / distance) / steps ** 2;
      gradient[a * 3] += factor * dx; gradient[b * 3] -= factor * dx;
      gradient[a * 3 + 1] += factor * dy; gradient[b * 3 + 1] -= factor * dy;
      gradient[a * 3 + 2] += factor * dz; gradient[b * 3 + 2] -= factor * dz;
    }
    let accepted = false;
    for (let trial = 0; trial < 7; trial++) {
      const candidate = p.slice();
      for (let node = 0; node < degree.length; node++) {
        if (node === pinned || degree[node] === 0) continue;
        for (let axis = 0; axis < 3; axis++) candidate[node * 3 + axis] -= rate * gradient[node * 3 + axis] / degree[node];
      }
      const error = score(candidate, pairs);
      if (error <= best) { p = candidate; best = error; accepted = true; rate = Math.min(.85, rate * 1.04); break; }
      rate *= .5;
    }
    if (!accepted || rate < 1e-6 || best < .0001) break;
  }
  return p;
}
/** Compare three deterministic methods using the same shortest-path pairs.
 * Units are model centimetres, not physical CSS/screen centimetres. */
export function fitPathDistances(initial: Vec3[], pairs: DistancePair[], origin: number, parents?: number[]): DistanceFit {
  if (!initial.length) throw new Error("Cannot fit an empty graph");
  // Balance distance groups so numerous long-range samples cannot overwhelm
  // short paths (especially the requested three-turn pairs).
  const counts = new Map<number, number>();
  for (const pair of pairs) counts.set(pair.steps, (counts.get(pair.steps) ?? 0) + 1);
  pairs = pairs.map((pair) => ({ ...pair, weight: 1 / counts.get(pair.steps)! }));
  const start = new Float64Array(initial.flatMap((point) => point.map((value, axis) => (value - initial[origin][axis]) / STEP_LENGTH)));
  const scaled = rescale(start, pairs);
  const edgePairs = pairs.filter((pair) => pair.steps === 1);
  const edges = rescale(optimise(scaled, edgePairs.length ? edgePairs : pairs, origin, 80), pairs);
  const seed = score(edges, pairs) < score(scaled, pairs) ? edges : scaled;
  const stress = rescale(optimise(seed, pairs, origin, initial.length <= 160 ? 260 : 100), pairs);
  const candidates = [{ method: "scaled" as const, points: scaled }, { method: "edges" as const, points: edges }, { method: "stress" as const, points: stress }];
  const errors = candidates.map(({ method, points }) => ({ method, error: score(points, pairs) }));
  const best = errors.reduce((a, b) => a.error <= b.error ? a : b);
  let points = candidates.find((candidate) => candidate.method === best.method)!.points;
  if (parents) {
    const input = initial.map((_, i): Vec3 => [points[i*3], points[i*3+1], points[i*3+2]]);
    points = new Float64Array(repelStatePositions(input, parents, origin).positions.flat());
  }
  const grouped = new Map<number, number[]>();
  for (const pair of pairs) {
    if (!grouped.has(pair.steps)) grouped.set(pair.steps, []);
    grouped.get(pair.steps)!.push(length(points, pair.a, pair.b));
  }
  const groups = [...grouped].sort(([a], [b]) => a - b).map(([steps, distances]) => {
    const mean = distances.reduce((sum, value) => sum + value, 0) / distances.length;
    return { steps, count: distances.length, mean, deviation: Math.sqrt(distances.reduce((sum, value) => sum + (value - mean) ** 2, 0) / distances.length) };
  });
  return { positions: initial.map((_, index) => [points[index * 3] * STEP_LENGTH, points[index * 3 + 1] * STEP_LENGTH, points[index * 3 + 2] * STEP_LENGTH]), nodeCount: initial.length, pairCount: pairs.length, method: best.method, errors, error: score(points, pairs), groups };
}

/** BFS reads the complete discovered atlas, including off-screen shortcuts.
 * Small scaffolds use all pairs; large scaffolds use 24 deterministic landmarks
 * plus every direct edge. Neither sampling nor fitting expands cube states. */
export function samplePathDistances(keys: string[], atlas: ReadonlyMap<string, { neighbors: ReadonlySet<string> }>): DistancePair[] {
  const indices = new Map(keys.map((key, index) => [key, index]));
  const pairs = new Map<string, DistancePair>();
  const add = (a: number, b: number, steps: number) => {
    if (a === b || steps < 1) return;
    if (a > b) [a, b] = [b, a];
    pairs.set(`${a}/${b}`, { a, b, steps });
  };
  keys.forEach((key, a) => { for (const next of atlas.get(key)!.neighbors) { const b = indices.get(next); if (b !== undefined) add(a, b, 1); } });
  const sources = keys.length <= 160 ? keys.map((_, i) => i) : Array.from({ length: 24 }, (_, i) => Math.floor(i * (keys.length - 1) / 23));
  for (const a of sources) {
    const queue = [keys[a]], depths = new Map([[keys[a], 0]]);
    for (let cursor = 0; cursor < queue.length && cursor < 20000; cursor++) {
      const key = queue[cursor], depth = depths.get(key)!;
      const b = indices.get(key); if (b !== undefined) add(a, b, depth);
      // Finish each BFS level in FIFO order: recorded distances are shortest
      // in the known atlas even if the work budget stops the search early.
      for (const next of atlas.get(key)!.neighbors) if (!depths.has(next)) { depths.set(next, depth + 1); queue.push(next); }
    }
  }
  return [...pairs.values()];
}
