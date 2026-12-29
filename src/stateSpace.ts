import { fitPathDistances, samplePathDistances, type DistanceFit } from "./stateSpaceMetric";
import { applyMove, createSolvedCube, FACE_NORMALS, getFaceCubies, getStickerColor, makeMove, multiplyMatVec, transposeMat } from "./cube";
import type { Axis, CubeColor, CubieState, FaceKey, Move, Vec3 } from "./types";

export const SPACE_FACES: FaceKey[] = ["up", "left", "front", "right", "back", "down"];
export const SPACE_MOVES = ([-1, 1] as const).flatMap((layer) =>
  (["x", "y", "z"] as Axis[]).flatMap((axis) => [-1, 1].map((direction) => makeMove(axis, layer, direction))));
export const MAX_SPACE_NODES = 1200;
export const MAX_FORCE_NODES = 6000;
const FORCE_ITERATIONS = 36;
const solved = createSolvedCube();
const faceletIds = (cube: CubieState[]) => SPACE_FACES.flatMap((face) => getFaceCubies(cube, face).map((cubie) =>
  `${cubie.id}/${multiplyMatVec(transposeMat(cubie.orientation), FACE_NORMALS[face]).join(",")}`));
const ids = faceletIds(solved);
const permutations = SPACE_MOVES.map((move) => faceletIds(applyMove(solved, move)).map((id) => ids.indexOf(id)));
const slots = SPACE_FACES.flatMap((face) => getFaceCubies(solved, face).map((cubie) => ({ position: cubie.position, normal: FACE_NORMALS[face] })));
const slotKey = (p: number[], n: number[]) => `${p.join(",")}/${n.join(",")}`;
const slotIds = slots.map(({ position, normal }) => slotKey(position, normal));
// All 48 signed coordinate permutations: rotations and reflections. These
// conjugate any outer quarter turn to another allowed outer quarter turn.
export const SYMMETRIES = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].flatMap((axes) =>
  Array.from({ length: 8 }, (_, mask) => slots.map(({ position, normal }) => {
    const transform = (v: Vec3) => axes.map((axis, i) => v[axis] * (mask & (1 << i) ? -1 : 1));
    return slotIds.indexOf(slotKey(transform(position), transform(normal)));
  })));

export function cubeColors(cube: CubieState[]): CubeColor[] {
  return SPACE_FACES.flatMap((face) => getFaceCubies(cube, face).map((cubie) => getStickerColor(cubie, face)));
}
export function normalizeColors(colors: CubeColor[]) {
  const palette: CubeColor[] = [];
  const key = colors.map((color) => {
    let index = palette.indexOf(color);
    if (index < 0) { index = palette.length; palette.push(color); }
    return String(index);
  }).join("");
  return { key, palette };
}
function normalizeSymbols(state: string): string {
  const palette = new Map<string, number>();
  let result = "";
  for (const value of state) {
    if (!palette.has(value)) palette.set(value, palette.size);
    result += palette.get(value);
  }
  return result;
}
const canonicalCache = new Map<string, string>();
export function canonicalState(state: string): string {
  const cached = canonicalCache.get(state);
  if (cached) return cached;
  let key = state;
  for (const permutation of SYMMETRIES) {
    const candidate = normalizeSymbols(permutation.map((index) => state[index]).join(""));
    if (candidate < key) key = candidate;
  }
  if (canonicalCache.size >= 4096) canonicalCache.clear();
  canonicalCache.set(state, key);
  return key;
}
export function permuteState(state: string, moveIndex: number): string {
  return permutations[moveIndex].map((source) => state[source]).join("");
}
export function permuteMoveState(state: string, move: Move): string {
  const index = SPACE_MOVES.findIndex((item) => item.axis === move.axis && item.layer === move.layer && item.direction === move.direction);
  if (index >= 0) return permuteState(state, index);
  const permutation = faceletIds(applyMove(solved, move)).map((id) => ids.indexOf(id));
  return permutation.map((source) => state[source]).join("");
}
export const SOLVED_COLORS = cubeColors(solved);
export const SOLVED_STATE = normalizeColors(SOLVED_COLORS).key;
export const SOLVED_KEY = canonicalState(SOLVED_STATE);
export interface SpaceNode { id: number; state: string; key: string; depth: number; position: Vec3; expanded: boolean; parentKey: string | null; branchCenter: Vec3 | null; neighborCount: number }
export interface SpaceEdge { a: number; b: number; shared: boolean }
export interface LocalSpace { nodes: SpaceNode[]; edges: SpaceEdge[] }
export interface SpaceView extends LocalSpace { radius: number; truncated: boolean; totalKnown: number; haloCount: number; relaxedNodes: number; originPath?: string[]; metric?: Omit<DistanceFit, "positions"> }
interface AtlasNode { anchor: Vec3 | null; key: string; depth: number; neighbors: Set<string>; expanded: boolean; parentKey: string | null; position: Vec3; branchCenter: Vec3 | null }
export const BRANCH_WIDTH = 24;
export const BRANCH_HEIGHT = 20;
const SIBLING_GAP = 4;
interface BranchBlock { depth: number; row: number; column: number; slots: string[] }

// Curves share the parent's departure tangent, then fan into its reserved
// child region. Reversing an edge reverses this exact curve for playback.
export function edgeControlPoints(from: SpaceNode, to: SpaceNode): [Vec3, Vec3, Vec3, Vec3] {
  if (from.parentKey === to.key) return edgeControlPoints(to, from).reverse() as [Vec3, Vec3, Vec3, Vec3];
  if (to.parentKey === from.key && to.branchCenter) return [
    from.position, [from.position[0] + 5, from.position[1], from.position[2]], to.branchCenter, to.position,
  ];
  return [from.position, from.position, to.position, to.position];
}
export function stepColor(depth: number): string {
  return depth === 0 ? "#edf7ff" : `hsl(${230 - Math.min(depth - 1, 11) * 25}, 76%, 66%)`;
}
export function createSpace(): SpaceView {
  return { nodes: [{ id: 0, key: SOLVED_KEY, state: SOLVED_KEY, depth: 0, position: [0, 0, 0], expanded: false, parentKey: null, branchCenter: null, neighborCount: 0 }], edges: [], radius: 2, truncated: false, totalKnown: 1, haloCount: 0, relaxedNodes: 0 };
}

/** Session atlas: compact topology is retained; only the selected neighborhood
 * is sent to the renderer. Bounded relaxation runs in the worker only when
 * topology or attraction changes; no simulation runs in the render loop. */
export class SpaceAtlas {
  readonly nodes = new Map<string, AtlasNode>();
  private layoutDirty = true;
  private metricDirty = true;
  private metricMode = false;
  private metricPositions = new Map<string, Vec3>();
  private metricReport?: Omit<DistanceFit, "positions">;
  setLayout(mode: "branch" | "metric"): void { this.metricMode = mode === "metric"; }
  private fitMetric(visible: string[]): void {
    this.layout();
    if (!this.metricMode || (!this.metricDirty && visible.every((key) => this.metricPositions.has(key)))) return;
    // Retain a global scaffold; changing only the display radius never refits it.
    const keys = [...new Set([SOLVED_KEY, ...visible, ...this.metricPositions.keys(), ...this.nodes.keys()])].slice(0, 2400);
    const initial = keys.map((key) => this.metricPositions.get(key) ?? this.nodes.get(key)!.position);
    const pairs = samplePathDistances(keys, this.nodes);
    const indices = new Map(keys.map((key, index) => [key, index]));
    const parents = keys.map((key) => indices.get(this.nodes.get(key)!.parentKey ?? "") ?? -1);
    const { positions, ...report } = fitPathDistances(initial, pairs, 0, parents);
    keys.forEach((key, index) => this.metricPositions.set(key, positions[index]));
    this.metricReport = report; this.metricDirty = false;
  }
  private readonly blocks = new Map<string, BranchBlock>();
  private readonly occupied = new Map<number, Map<string, string>>();
  private attraction = .18;
  private readonly touched = new Set<string>();
  private forcePriority: string[] = [];
  private relaxedNodes = 0;
  constructor(attraction = .18) { this.attraction = Math.max(0, Math.min(1, attraction)); this.ensure(SOLVED_KEY, 0); }
  setAttraction(value: number): void {
    const next = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : .18;
    if (next !== this.attraction) { this.attraction = next; this.layoutDirty = true; this.metricDirty = true; }
  }
  private childBlock(parent: AtlasNode): BranchBlock {
    const depth = parent.depth + 1;
    const existing = this.blocks.get(parent.key);
    if (existing?.depth === depth) return existing;
    if (existing) this.occupied.get(existing.depth)?.delete(`${existing.row},${existing.column}`);
    if (!this.occupied.has(depth)) this.occupied.set(depth, new Map());
    const occupied = this.occupied.get(depth)!;
    const parentPosition = parent.anchor ?? parent.position;
    const row = Math.round(parentPosition[1] / BRANCH_WIDTH), column = Math.round(parentPosition[2] / BRANCH_HEIGHT);
    let chosen: [number, number] = [row, column];
    // Search the nearest free block, in deterministic distance/row/column order.
    // The full block is reserved even while most of its children are invisible.
    search: for (let radius = 0; ; radius++) {
      const candidates: [number, number][] = [];
      for (let y = -radius; y <= radius; y++) for (let z = -radius; z <= radius; z++)
        if (Math.max(Math.abs(y), Math.abs(z)) === radius) candidates.push([row + y, column + z]);
      candidates.sort((a, b) => ((a[0] * BRANCH_WIDTH - parentPosition[1]) ** 2 + (a[1] * BRANCH_HEIGHT - parentPosition[2]) ** 2)
        - ((b[0] * BRANCH_WIDTH - parentPosition[1]) ** 2 + (b[1] * BRANCH_HEIGHT - parentPosition[2]) ** 2) || a[0] - b[0] || a[1] - b[1]);
      for (const candidate of candidates) if (!occupied.has(candidate.join(","))) { chosen = candidate; break search; }
    }
    const slots = parent.expanded ? [...parent.neighbors].sort() : [...new Set(SPACE_MOVES.map((_, index) => canonicalState(permuteState(parent.key, index))))].filter((key) => key !== parent.key).sort();
    const block = { depth, row: chosen[0], column: chosen[1], slots };
    occupied.set(chosen.join(","), parent.key); this.blocks.set(parent.key, block);
    return block;
  }
  private layout(): void {
    if (!this.layoutDirty) return;
    const ordered = [...this.nodes.values()].sort((a, b) => a.depth - b.depth || a.key.localeCompare(b.key));
    for (const node of ordered) {
      if (node.key === SOLVED_KEY) continue;
      const previous = node.parentKey ? this.nodes.get(node.parentKey) : undefined;
      const parentKey = previous?.depth === node.depth - 1 ? previous.key
        : [...node.neighbors].filter((key) => this.nodes.get(key)!.depth === node.depth - 1).sort()[0];
      if (!parentKey) throw new Error("State has no route to the solved origin");
      const parent = this.nodes.get(parentKey)!, block = this.childBlock(parent);
      const changedParent = node.parentKey !== parentKey;
      node.parentKey = parentKey;
      const index = block.slots.indexOf(node.key), columns = Math.ceil(Math.sqrt(block.slots.length)), rows = Math.ceil(block.slots.length / columns);
      const y = block.row * BRANCH_WIDTH, z = block.column * BRANCH_HEIGHT;
      const anchor: Vec3 = [node.depth * 16, y + (index % columns - (columns - 1) / 2) * SIBLING_GAP, z + (Math.floor(index / columns) - (rows - 1) / 2) * SIBLING_GAP];
      if (!node.anchor || node.anchor[0] !== anchor[0] || changedParent) { node.position = [...anchor]; this.touched.add(node.key); }
      node.anchor = anchor;
      node.branchCenter = [node.depth * 16 - 5, y, z];
    }
    this.relaxConnections(ordered);
    this.touched.clear();
    this.layoutDirty = false;
  }
  private relaxConnections(ordered: AtlasNode[]): void {
    const groups = new Map<string, AtlasNode[]>();
    for (const node of ordered) if (node.parentKey) {
      if (!groups.has(node.parentKey)) groups.set(node.parentKey, []);
      groups.get(node.parentKey)!.push(node);
    }
    const selected = new Set<string>();
    const moving: AtlasNode[][] = [];
    let count = 0;
    // Every visible node is prioritised. Whole sibling groups are selected so
    // a partially movable group cannot cross or collide with its frozen peers.
    for (const key of [...this.forcePriority, ...this.touched]) {
      const parent = this.nodes.get(key)?.parentKey;
      if (!parent || selected.has(parent)) continue;
      const siblings = groups.get(parent)!;
      if (count + siblings.length > MAX_FORCE_NODES) continue;
      selected.add(parent); moving.push(siblings); count += siblings.length;
    }
    this.relaxedNodes = count;
    if (!this.attraction) {
      for (const group of moving) for (const node of group) node.position = [...node.anchor!];
      return;
    }
    const strength = this.attraction * 3;
    const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
    for (let iteration = 0; iteration < FORCE_ITERATIONS; iteration++) {
      const updates: { node: AtlasNode; position: Vec3 }[] = [];
      let maximum = 0;
      for (const siblings of moving) {
        const targets = siblings.map((node) => {
          let y = node.anchor![1], z = node.anchor![2];
          // Every adjacency contributes, including off-screen halo nodes and
          // links to frozen nodes beyond this pass's movement budget.
          for (const neighbor of node.neighbors) {
            const point = this.nodes.get(neighbor)!.position;
            y += strength * point[1]; z += strength * point[2];
          }
          const divisor = 1 + strength * node.neighbors.size;
          return [y / divisor - node.anchor![1], z / divisor - node.anchor![2]];
        });
        const meanY = targets.reduce((sum, value) => sum + value[0], 0) / targets.length;
        const meanZ = targets.reduce((sum, value) => sum + value[1], 0) / targets.length;
        siblings.forEach((node, index) => {
          // A group may lean toward connected branches, while each slot has a
          // small independent displacement. Reserved regions remain disjoint.
          const y = node.anchor![1] + clamp(meanY, 3.5) + clamp(targets[index][0] - meanY, 1.2);
          const z = node.anchor![2] + clamp(meanZ, 3.5) + clamp(targets[index][1] - meanZ, 1.2);
          const position: Vec3 = [node.anchor![0], node.position[1] + .65 * (y - node.position[1]), node.position[2] + .65 * (z - node.position[2])];
          maximum = Math.max(maximum, Math.abs(position[1] - node.position[1]), Math.abs(position[2] - node.position[2]));
          updates.push({ node, position });
        });
      }
      for (const { node, position } of updates) node.position = position;
      if (maximum < .0005) break;
    }
  }
  private ensure(key: string, depth: number): AtlasNode {
    let node = this.nodes.get(key);
    if (!node) { node = { anchor: key === SOLVED_KEY ? [0, 0, 0] : null, key, depth, neighbors: new Set(), expanded: false, parentKey: null, position: [depth * 16, 0, 0], branchCenter: null }; this.nodes.set(key, node); this.layoutDirty = true; this.metricDirty = true; this.touched.add(key); }
    else if (depth < node.depth) this.relax(key, depth);
    return node;
  }
  private relax(key: string, depth: number): void {
    const start = this.nodes.get(key)!;
    if (depth >= start.depth) return;
    start.depth = depth; this.layoutDirty = true; this.metricDirty = true;
    const queue = [start];
    for (let index = 0; index < queue.length; index++) {
      const parent = queue[index];
      for (const neighbor of parent.neighbors) {
        const child = this.nodes.get(neighbor)!;
        if (child.depth > parent.depth + 1) { child.depth = parent.depth + 1; queue.push(child); }
      }
    }
  }
  private link(a: string, b: string): void {
    if (a === b) return;
    const source = this.nodes.get(a)!;
    const target = this.ensure(b, source.depth + 1);
    if (!source.neighbors.has(b)) { this.layoutDirty = true; this.metricDirty = true; this.touched.add(a); this.touched.add(b); }
    source.neighbors.add(b); target.neighbors.add(a);
    this.relax(b, source.depth + 1);
    this.relax(a, target.depth + 1);
  }
  expand(key: string): void {
    const parent = this.nodes.get(key)!;
    if (parent.expanded) return;
    for (let index = 0; index < SPACE_MOVES.length; index++) this.link(key, canonicalState(permuteState(key, index)));
    parent.expanded = true;
  }
  observeHistory(history: Move[]): string {
    let actual = SOLVED_STATE;
    for (const move of history) {
      const previous = canonicalState(actual);
      if (move.layer === 0) {
        // A middle turn is represented by two opposite outer turns modulo
        // whole-cube orientation, but preserve the actual facelet frame below.
        let virtual = actual;
        for (const layer of [-1, 1] as const) {
          const index = SPACE_MOVES.findIndex((item) => item.axis === move.axis && item.layer === layer && item.direction === -move.direction);
          const next = permuteState(virtual, index);
          this.link(canonicalState(virtual), canonicalState(next)); virtual = next;
        }
        actual = permuteMoveState(actual, move);
      } else {
        const index = SPACE_MOVES.findIndex((item) => item.axis === move.axis && item.layer === move.layer && item.direction === move.direction);
        actual = permuteState(actual, index);
        this.link(previous, canonicalState(actual));
      }
    }
    this.forcePriority = [canonicalState(actual), ...this.forcePriority].slice(0, MAX_FORCE_NODES);
    return canonicalState(actual);
  }
  snapshot(key: string, id = 0): SpaceNode {
    this.layout();
    const node = this.nodes.get(key)!;
    // Canonical representative is immutable and independent of arrival route.
    return { id, state: key, key, depth: node.depth, position: this.metricMode ? (this.metricPositions.get(key) ?? node.position) : node.position, expanded: node.expanded, parentKey: node.parentKey, branchCenter: this.metricMode ? null : node.branchCenter, neighborCount: node.neighbors.size };
  }
  neighborhood(current: string, requestedRadius: number): SpaceView {
    const radius = Math.max(1, Math.min(4, Math.floor(requestedRadius)));
    const distances = new Map<string, number>([[current, 0]]), queue = [current];
    let truncated = false;
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const key = queue[cursor], distance = distances.get(key)!;
      if (distance >= radius) continue;
      if (queue.length + SPACE_MOVES.length > MAX_SPACE_NODES - 1) { truncated = true; break; }
      this.expand(key);
      for (const neighbor of this.nodes.get(key)!.neighbors) {
        if (!distances.has(neighbor)) { distances.set(neighbor, distance + 1); queue.push(neighbor); }
      }
    }
    // Keep one complete solved-to-current route, even outside the visible ball.
    const originPath = this.route(SOLVED_KEY, current), required = new Set(originPath);
    for (const key of originPath) if (!queue.includes(key)) queue.push(key);
    for (let i = queue.length - 1; queue.length > MAX_SPACE_NODES && i >= 0; i--) {
      if (!required.has(queue[i])) { queue.splice(i, 1); truncated = true; }
    }
    // The immutable origin remains a landmark, even outside the visible radius.
    // originPath already includes the origin exactly once.
    // Complete all immediate adjacencies of displayed nodes, including the
    // boundary. New halo nodes are indexed, but never recursively expanded here.
    for (const key of queue) this.expand(key);
    this.forcePriority = queue;
    const visible = new Set(queue), halo = new Set<string>();
    for (const key of queue) for (const neighbor of this.nodes.get(key)!.neighbors) if (!visible.has(neighbor)) halo.add(neighbor);
    const indices = new Map(queue.map((key, index) => [key, index]));
    this.fitMetric(queue);
    const nodes = queue.map((key, index) => this.snapshot(key, index));
    const edges: SpaceEdge[] = [];
    for (const node of nodes) for (const neighbor of this.nodes.get(node.key)!.neighbors) {
      const target = indices.get(neighbor);
      if (target === undefined || target <= node.id) continue;
      // Show one parent per node by default; alternative paths are optional.
      const child = nodes[target].depth > node.depth ? nodes[target] : node;
      const parent = child === node ? nodes[target] : node;
      edges.push({ a: node.id, b: target, shared: child.parentKey !== parent.key });
    }
    return { nodes, edges, originPath, radius, truncated, totalKnown: this.nodes.size, haloCount: halo.size, relaxedNodes: this.relaxedNodes, metric: this.metricMode ? this.metricReport : undefined };
  }
  route(from: string, to: string): string[] {
    const parents = new Map<string, string | null>([[from, null]]), queue = [from];
    for (let cursor = 0; cursor < queue.length && !parents.has(to); cursor++) {
      for (const neighbor of this.nodes.get(queue[cursor])!.neighbors) {
        if (!parents.has(neighbor)) { parents.set(neighbor, queue[cursor]); queue.push(neighbor); }
      }
    }
    if (!parents.has(to)) throw new Error("Target has not been explored");
    const path = [to];
    while (path[0] !== from) path.unshift(parents.get(path[0])!);
    return path;
  }
}
// Lift quotient edges onto the ACTUAL sticker arrangement. Canonical
// representatives are display identities, never assigned to the physical cube.
export function liftRoute(state: string, keys: string[]): number[] {
  const moves: number[] = [];
  for (const key of keys) {
    const index = SPACE_MOVES.findIndex((_, move) => canonicalState(permuteState(state, move)) === key);
    if (index < 0) throw new Error("No legal turn for quotient edge");
    moves.push(index); state = permuteState(state, index);
  }
  return moves;
}
export type SpaceRequest = { kind: "view" | "route" | "restore"; state: string; history: Move[]; radius?: number; layout?: "branch" | "metric"; attraction?: number; target?: string };
export type SpaceReply = { id: number; graph?: SpaceView; keys?: string[]; moves?: number[]; restoreMoves?: Move[]; routeNodes?: SpaceNode[]; error?: string };
export function stateFingerprint(colors: readonly string[]): string {
  let hash = 2166136261;
  for (const color of colors) { hash ^= color.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, "0").toUpperCase();
}
