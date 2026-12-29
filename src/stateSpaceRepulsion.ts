import type { Vec3 } from "./types";

export interface RepulsionResult { positions: Vec3[]; checks: number }
const NODE_GAP = .18;
const CELL_SIZE = 2.6;
const MAX_NEIGHBORS = 64;
/** Deterministic local broad phase. Each body gets a bounded number of nearby
 * partners; no quadratic all-pairs force table or frame-loop simulation. */
function nearby(points: Vec3[], visit: (a: number, b: number) => void): number {
  const cells = new Map<string, number[]>();
  const coords = points.map((p) => p.map((v) => Math.floor(v / CELL_SIZE)));
  coords.forEach((cell, i) => { const key = cell.join(","); if (!cells.has(key)) cells.set(key, []); cells.get(key)!.push(i); });
  let checks = 0;
  coords.forEach(([x,y,z], a) => {
    let count = 0;
    search: for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const bucket = cells.get(`${x+dx},${y+dy},${z+dz}`) ?? [];
      let lo = 0, hi = bucket.length;
      while (lo < hi) { const mid = (lo + hi) >>> 1; if (bucket[mid] <= a) lo = mid + 1; else hi = mid; }
      for (let i = lo; i < bucket.length; i++) {
        visit(a,bucket[i]); checks++; if (++count >= MAX_NEIGHBORS) break search;
      }
    }
  });
  return checks;
}
function separation(a: Vec3, b: Vec3, ai: number, bi: number): { direction: Vec3; distance: number } {
  const delta = a.map((v, axis) => v - b[axis]) as Vec3;
  const distance = Math.hypot(...delta);
  if (distance > 1e-9) return {direction: delta.map((v) => v / distance) as Vec3, distance};
  // Only exact coincidences need a tie-break; no random initial placement.
  const axis = (ai + bi) % 3, direction: Vec3 = [0,0,0]; direction[axis] = ai < bi ? -1 : 1;
  return {direction, distance: 0};
}
/** Coordinates and gaps use model cm. Parent families translate together,
 * keeping their internal arrangement instead of pushing children independently.
 * Soft family envelopes reduce interleaving; they cannot eliminate every
 * projected crossing in a multiply-connected 3D graph. */
export function repelStatePositions(initial: Vec3[], parents: number[], pinned: number, iterations = 40): RepulsionResult {
  const points = initial.map((p) => [...p] as Vec3);
  const families = new Map<number, number[]>();
  parents.forEach((parent, child) => { if (parent < 0 || parent === child) return; if (!families.has(parent)) families.set(parent, [parent]); families.get(parent)!.push(child); });
  const groups = [...families].sort(([a],[b]) => a-b).map(([parent, members]) => ({parent, members}));
  let checks = 0;
  for (let iteration = 0; iteration < Math.min(48, Math.max(0, iterations)); iteration++) {
    const shifts = points.map((): Vec3 => [0,0,0]);
    const centers = groups.map(({members}) => [0,1,2].map((axis) => members.reduce((sum, i) => sum + points[i][axis], 0) / members.length) as Vec3);
    const radii = groups.map(({members}, i) => Math.min(1.2, Math.sqrt(members.reduce((sum, j) => sum + Math.hypot(...points[j].map((v, axis) => v - centers[i][axis])) ** 2, 0) / members.length) + .12));
    checks += nearby(centers, (a,b) => {
      // Ancestor/descendant families intentionally share a joint.
      if (groups[a].members.includes(groups[b].parent) || groups[b].members.includes(groups[a].parent)) return;
      const {direction, distance} = separation(centers[a], centers[b], groups[a].parent, groups[b].parent);
      const overlap = radii[a] + radii[b] - distance;
      if (overlap <= 0) return;
      const amount = Math.min(.055, overlap * .06);
      for (const [group, sign] of [[a,1],[b,-1]]) for (const member of groups[group].members) {
        for (let axis = 0; axis < 3; axis++) shifts[member][axis] += sign * direction[axis] * amount;
      }
    });
    checks += nearby(points, (a,b) => {
      const {direction, distance} = separation(points[a], points[b], a,b);
      if (distance >= NODE_GAP) return;
      const amount = (NODE_GAP - distance) * .35;
      for (let axis = 0; axis < 3; axis++) { shifts[a][axis] += direction[axis] * amount; shifts[b][axis] -= direction[axis] * amount; }
    });
    let maximum = 0;
    points.forEach((point, i) => {
      if (i === pinned) return;
      const delta = shifts[i].map((v, axis) => v + .025 * (initial[i][axis] - point[axis])) as Vec3;
      const scale = Math.min(1, .075 / Math.max(1e-9, Math.hypot(...delta)));
      const target = point.map((v, axis) => v + delta[axis] * scale) as Vec3;
      const offset = target.map((v, axis) => v - initial[i][axis]) as Vec3;
      const limit = Math.min(1, .45 / Math.max(1e-9, Math.hypot(...offset)));
      for (let axis = 0; axis < 3; axis++) { const next = initial[i][axis] + offset[axis] * limit; maximum = Math.max(maximum, Math.abs(next-point[axis])); point[axis] = next; }
    });
    if (maximum < .0001) break;
  }
  return {positions: points, checks};
}
