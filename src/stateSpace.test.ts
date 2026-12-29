import { describe, expect, it } from "vitest";
import { applyMove, createSolvedCube, invertMove, makeMove } from "./cube";
import { canonicalState, cubeColors, liftRoute, MAX_SPACE_NODES, normalizeColors, permuteState, SOLVED_KEY, SOLVED_STATE, BRANCH_WIDTH, BRANCH_HEIGHT, MAX_FORCE_NODES, SpaceAtlas, SPACE_MOVES, stepColor, SYMMETRIES } from "./stateSpace";

describe("fixed-origin cube atlas", () => {
  const history = [0, 8, 4, 7, 2, 10, 0, 8].map((index) => SPACE_MOVES[index]);
  const cube = history.reduce(applyMove, createSolvedCube());
  const colors = cubeColors(cube), root = normalizeColors(colors);

  it("matches all outer-face sticker transitions and inverse turns", () => {
    expect(SPACE_MOVES).toHaveLength(12);
    SPACE_MOVES.forEach((move, index) => {
      expect(move.layer).not.toBe(0);
      expect(permuteState(root.key, index).split("").map((digit) => root.palette[Number(digit)]))
        .toEqual(cubeColors(applyMove(cube, move)));
      expect(cubeColors(applyMove(applyMove(cube, move), invertMove(move)))).toEqual(colors);
    });
  });
  it("keeps a unique immutable representative per class, including all solved one-turn states", () => {
    const atlas = new SpaceAtlas();
    const view = atlas.neighborhood(SOLVED_KEY, 1);
    expect(view.nodes).toHaveLength(2);
    expect(view.edges).toHaveLength(1);
    const neighbor = view.nodes.find((node) => node.key !== SOLVED_KEY)!;
    for (const move of SPACE_MOVES) {
      const key = atlas.observeHistory([move]);
      expect(key).toBe(neighbor.key);
      expect(atlas.snapshot(key).state).toBe(neighbor.state);
      expect(atlas.snapshot(key).position).toEqual(neighbor.position);
    }
  });
  it("all 48 spatial symmetries and color renaming preserve state and neighbor identities", () => {
    const neighbors = (state: string) => [...new Set(SPACE_MOVES.map((_, move) => canonicalState(permuteState(state, move))))].sort();
    const expected = neighbors(root.key);
    expect(SYMMETRIES).toHaveLength(48);
    for (const permutation of SYMMETRIES) {
      expect(new Set(permutation).size).toBe(54);
      const transformed = permutation.map((index) => String(5 - Number(root.key[index]))).join("");
      expect(canonicalState(transformed)).toBe(canonicalState(root.key));
      expect(neighbors(transformed)).toEqual(expected);
    }
  });
  it("keeps the structural layout fixed when attraction is disabled", () => {
    const atlas = new SpaceAtlas(0);
    const small = atlas.neighborhood(SOLVED_KEY, 2);
    const large = atlas.neighborhood(SOLVED_KEY, 3);
    const again = atlas.neighborhood(SOLVED_KEY, 1);
    for (const node of small.nodes) {
      const found = large.nodes.find((item) => item.key === node.key)!;
      expect(found.state).toBe(node.state);
      expect(found.position).toEqual(node.position);
    }
    const current = atlas.observeHistory(history);
    const distant = atlas.neighborhood(current, 1);
    expect(distant.nodes.find((node) => node.key === SOLVED_KEY)!.position).toEqual([0, 0, 0]);
    expect(atlas.snapshot(current).depth).toBeGreaterThan(0);
    expect(atlas.snapshot(current).position[0]).toBe(atlas.snapshot(current).depth * 16);
    expect(again.nodes).toHaveLength(2);
    expect(atlas.nodes.size).toBeGreaterThan(distant.nodes.length);
  });
  it("relaxes a discovered detour when another route is shorter, including its descendants", () => {
    const atlas = new SpaceAtlas();
    const u = SPACE_MOVES[8], d = SPACE_MOVES[2];
    const cycle = [...history, u, d, invertMove(u), invertMove(d)];
    const anchor = atlas.observeHistory(history);
    atlas.observeHistory(cycle.slice(0, -1));
    const before = new Map([...atlas.nodes].map(([key, node]) => [key, { depth: node.depth, state: atlas.snapshot(key).state }]));
    expect(atlas.observeHistory(cycle)).toBe(anchor);
    let shortened = 0;
    for (const [key, old] of before) {
      const node = atlas.snapshot(key);
      if (node.depth < old.depth) shortened++;
      expect(node.depth).toBeLessThanOrEqual(old.depth);
      expect(node.state).toBe(old.state);
      expect(node.position[0]).toBe(node.depth * 16);
    }
    expect(shortened).toBeGreaterThan(0);
    for (const node of atlas.nodes.values()) for (const neighbor of node.neighbors)
      expect(Math.abs(node.depth - atlas.nodes.get(neighbor)!.depth)).toBeLessThanOrEqual(1);
    expect(atlas.snapshot(SOLVED_KEY).depth).toBe(0);
  });
  it("lifts routes from different actual orientations and keeps jump/walk endpoints equal", () => {
    const atlas = new SpaceAtlas();
    atlas.neighborhood(SOLVED_KEY, 3);
    const start = atlas.observeHistory(history);
    const view = atlas.neighborhood(start, 2);
    for (const target of view.nodes.slice(0, 24)) {
      const route = atlas.route(start, target.key);
      const moves = liftRoute(root.key, route.slice(1));
      let actual = cube;
      moves.forEach((move, index) => {
        actual = applyMove(actual, SPACE_MOVES[move]);
        expect(canonicalState(normalizeColors(cubeColors(actual)).key)).toBe(route[index + 1]);
      });
      const jumped = moves.reduce((state, move) => applyMove(state, SPACE_MOVES[move]), cube);
      expect(cubeColors(jumped)).toEqual(cubeColors(actual));
      expect(canonicalState(normalizeColors(cubeColors(actual)).key)).toBe(target.key);
    }
  });
  it("includes exactly the requested local layers when within budget", () => {
    const atlas = new SpaceAtlas();
    const current = atlas.observeHistory(history);
    for (const radius of [1, 2]) {
      const view = atlas.neighborhood(current, radius);
      expect(view.truncated).toBe(false);
      for (const node of view.nodes) {
        if (node.key !== SOLVED_KEY && !view.originPath?.includes(node.key)) expect(atlas.route(current, node.key).length - 1).toBeLessThanOrEqual(radius);
      }
      expect(new Set(view.nodes.map((node) => node.key)).size).toBe(view.nodes.length);
    }
  });
  it("bounds rendered neighborhoods without losing fixed identities in distant regions", () => {
    const atlas = new SpaceAtlas();
    const current = atlas.observeHistory(history);
    const saved = atlas.snapshot(current);
    const view = atlas.neighborhood(current, 4);
    expect(view.nodes.length).toBeLessThanOrEqual(MAX_SPACE_NODES);
    expect(view.truncated).toBe(true);
    const elsewhere = atlas.observeHistory([...history, ...SPACE_MOVES.slice(0, 6)]);
    atlas.neighborhood(elsewhere, 2);
    const returned = atlas.neighborhood(current, 1).nodes.find((node) => node.key === current)!;
    expect(returned.state).toBe(saved.state);
    expect(returned.position.every(Number.isFinite)).toBe(true);
    expect(view.relaxedNodes).toBeLessThanOrEqual(MAX_FORCE_NODES);
    expect(returned.depth).toBeLessThanOrEqual(saved.depth);
    expect(stepColor(0)).not.toBe(stepColor(1));
    expect(stepColor(1)).not.toBe(stepColor(2));
  });
  it("reserves disjoint regions for different parents and keeps sibling ordering stable", () => {
    const atlas = new SpaceAtlas();
    const view = atlas.neighborhood(SOLVED_KEY, 4);
    const groups = new Map<string, typeof view.nodes>();
    for (const node of view.nodes) {
      if (!node.parentKey) continue;
      if (!groups.has(node.parentKey)) groups.set(node.parentKey, []);
      groups.get(node.parentKey)!.push(node);
    }
    expect(groups.size).toBeGreaterThan(5);
    for (const siblings of groups.values()) {
      const keys = siblings.map((node) => node.key).sort();
      const ordered = [...siblings].sort((a, b) => atlas.nodes.get(a.key)!.anchor![2] - atlas.nodes.get(b.key)!.anchor![2] || atlas.nodes.get(a.key)!.anchor![1] - atlas.nodes.get(b.key)!.anchor![1]);
      expect(ordered.map((node) => node.key)).toEqual(keys);
      for (let i = 0; i < siblings.length; i++) for (let j = i + 1; j < siblings.length; j++)
        expect(Math.hypot(siblings[i].position[1] - siblings[j].position[1], siblings[i].position[2] - siblings[j].position[2])).toBeGreaterThan(1.5);
      const center = siblings[0].branchCenter!;
      for (const node of siblings) {
        expect(node.branchCenter).toEqual(center);
        expect(Math.abs(node.position[1] - center[1])).toBeLessThan(BRANCH_WIDTH / 2);
        expect(Math.abs(node.position[2] - center[2])).toBeLessThan(BRANCH_HEIGHT / 2);
      }
    }
    const entries = [...groups.values()];
    for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i][0], b = entries[j][0];
      if (a.depth !== b.depth) continue;
      const ac = a.branchCenter!, bc = b.branchCenter!;
      expect(Math.abs(ac[1] - bc[1]) >= BRANCH_WIDTH || Math.abs(ac[2] - bc[2]) >= BRANCH_HEIGHT).toBe(true);
    }
    const snapshot = new Map(view.nodes.map((node) => [node.key, node.position]));
    const clipped = atlas.neighborhood(SOLVED_KEY, 2);
    for (const node of clipped.nodes) expect(node.position).toEqual(snapshot.get(node.key));
  });
  it("completes all visible adjacencies, including boundary nodes, and reuses existing classes", () => {
    const atlas = new SpaceAtlas();
    const view = atlas.neighborhood(SOLVED_KEY, 3);
    const ids = new Map(view.nodes.map((node) => [node.key, node.id]));
    expect(view.haloCount).toBeGreaterThan(0);
    for (const node of view.nodes) {
      const expected = [...new Set(SPACE_MOVES.map((_, index) => canonicalState(permuteState(node.state, index))))].filter((key) => key !== node.key).sort();
      expect(node.expanded).toBe(true);
      expect([...atlas.nodes.get(node.key)!.neighbors].sort()).toEqual(expected);
      expect(node.neighborCount).toBe(expected.length);
      for (const key of expected) {
        expect(atlas.nodes.has(key)).toBe(true);
        expect(atlas.nodes.get(key)!.neighbors.has(node.key)).toBe(true);
        const other = ids.get(key);
        if (other !== undefined) expect(view.edges.some((edge) => edge.a === node.id && edge.b === other || edge.b === node.id && edge.a === other)).toBe(true);
      }
    }
    expect(new Set(atlas.nodes.keys()).size).toBe(atlas.nodes.size);
    // The extra ring is indexed, not recursively expanded without a depth bound.
    expect([...atlas.nodes.values()].some((node) => !node.expanded)).toBe(true);
  });
  it("uses cross-links for real attraction while pinning origin, layers and sibling regions", () => {
    const baseline = new SpaceAtlas(0);
    const structural = baseline.neighborhood(SOLVED_KEY, 3);
    const atlas = new SpaceAtlas(.5);
    const pulled = atlas.neighborhood(SOLVED_KEY, 3);
    const linkEnergy = (graph: SpaceAtlas) => [...graph.nodes.values()].reduce((sum, node) => sum + [...node.neighbors].filter((key) => key > node.key).reduce((subtotal, key) => {
      const point = graph.nodes.get(key)!.position;
      return subtotal + (node.position[1] - point[1]) ** 2 + (node.position[2] - point[2]) ** 2;
    }, 0), 0);
    expect(pulled.edges.some((edge) => edge.shared)).toBe(true);
    // Other springs can resist a particular link. The complete adjacency
    // network, including the halo, must settle to a lower total link energy.
    expect(linkEnergy(atlas)).toBeLessThan(linkEnergy(baseline));
    expect(pulled.nodes.some((node, index) => JSON.stringify(node.position) !== JSON.stringify(structural.nodes[index].position))).toBe(true);
    for (const node of pulled.nodes) expect(node.position[0]).toBe(node.depth * 16);
    expect(pulled.nodes.find((node) => node.key === SOLVED_KEY)!.position).toEqual([0, 0, 0]);
    const settled = atlas.neighborhood(SOLVED_KEY, 3);
    expect(settled.nodes.map((node) => node.position)).toEqual(pulled.nodes.map((node) => node.position));
    atlas.setAttraction(0);
    const reset = atlas.neighborhood(SOLVED_KEY, 3);
    expect(reset.nodes.map((node) => node.position)).toEqual(structural.nodes.map((node) => node.position));
  });
  it("anchors histories containing middle-slice turns via their two-outer-turn equivalents", () => {
    const atlas = new SpaceAtlas();
    for (const axis of ["x", "y", "z"] as const) {
      for (const direction of [-1, 1]) {
        const path = [...history, makeMove(axis, 0, direction), SPACE_MOVES[3]];
        const actual = path.reduce(applyMove, createSolvedCube());
        const current = atlas.observeHistory(path);
        expect(current).toBe(canonicalState(normalizeColors(cubeColors(actual)).key));
        expect(atlas.route(SOLVED_KEY, current).length).toBeGreaterThan(1);
        const back = liftRoute(normalizeColors(cubeColors(actual)).key, atlas.route(current, SOLVED_KEY).slice(1));
        expect(canonicalState(back.reduce(permuteState, normalizeColors(cubeColors(actual)).key))).toBe(canonicalState(SOLVED_STATE));
      }
    }
  });
});
