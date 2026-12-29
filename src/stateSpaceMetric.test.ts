import { expect, it } from "vitest";
import { fitPathDistances, samplePathDistances, STEP_LENGTH } from "./stateSpaceMetric";
import { SpaceAtlas, SOLVED_KEY, SPACE_MOVES } from "./stateSpace";

it("compares distance fitting methods on solved and scrambled neighborhoods", () => {
  for (const history of [[], [0,8,4,7,2,10].map((index) => SPACE_MOVES[index])]) {
    const atlas = new SpaceAtlas(), current = atlas.observeHistory(history), graph = atlas.neighborhood(current, 2);
    const pairs = graph.nodes.flatMap((node, a) => graph.nodes.slice(a + 1).map((other, offset) => ({a, b: a + offset + 1, steps: atlas.route(node.key, other.key).length - 1})));
    const result = fitPathDistances(graph.nodes.map((node) => node.position), pairs, graph.nodes.findIndex((node) => node.key === SOLVED_KEY));
    expect(result.positions[graph.nodes.findIndex((node) => node.key === SOLVED_KEY)]).toEqual([0, 0, 0]);
    expect(result.positions.flat().every(Number.isFinite)).toBe(true);
    if (history.length) {
      expect(result.error).toBeLessThan(.32);
      const three = result.groups.find((group) => group.steps === 3)!;
      expect(Math.abs(three.mean - 3)).toBeLessThan(.5);
    }
    expect(result.error).toBeLessThanOrEqual(result.errors[0].error);
  }
});

it("uses off-screen shortcuts and bounds landmark sampling", () => {
  const graph = new Map(Array.from({length: 500}, (_, i) => [String(i), {neighbors: new Set<string>()}]));
  for (let i = 0; i < 499; i++) { graph.get(String(i))!.neighbors.add(String(i + 1)); graph.get(String(i + 1))!.neighbors.add(String(i)); }
  const small = samplePathDistances(["0", "2"], graph);
  expect(small).toEqual([{a: 0, b: 1, steps: 2}]);
  const pairs = samplePathDistances([...graph.keys()], graph);
  expect(pairs.length).toBeLessThanOrEqual(24 * 500 + 499);
  expect(pairs.find((pair) => pair.a === 0 && pair.b === 499)?.steps).toBe(499);
});
it("preserves solved origin and cached coordinates when only visibility changes", () => {
  const atlas = new SpaceAtlas(); atlas.setLayout("metric");
  const broad = atlas.neighborhood(SOLVED_KEY, 3);
  const narrow = atlas.neighborhood(SOLVED_KEY, 1);
  expect(narrow.metric).toEqual(broad.metric);
  for (const node of narrow.nodes) expect(node.position).toEqual(broad.nodes.find((other) => other.key === node.key)!.position);
  expect(narrow.nodes.find((node) => node.key === SOLVED_KEY)!.position).toEqual([0, 0, 0]);
  atlas.setLayout("branch");
  const branch = atlas.neighborhood(SOLVED_KEY, 1);
  expect(branch.metric).toBeUndefined();
  expect(branch.nodes.find((node) => node.depth === 1)!.position[0]).toBe(STEP_LENGTH);
});
it("fits a realizable straight path in model centimetres deterministically", () => {
  const initial: [number, number, number][] = [[0,0,0], [32,0,0], [64,0,0]];
  const pairs = [{a:0,b:1,steps:1},{a:1,b:2,steps:1},{a:0,b:2,steps:2}];
  const result = fitPathDistances(initial, pairs, 0);
  expect(result.error).toBeLessThan(1e-8);
  expect(result.positions[2][0]).toBeCloseTo(2 * STEP_LENGTH);
  expect(fitPathDistances(initial, pairs, 0)).toEqual(result);
});

it("keeps three-turn distances close to the target after a large expansion", () => {
  const atlas = new SpaceAtlas(); atlas.setLayout("metric");
  const root = atlas.neighborhood(SOLVED_KEY, 3);
  const graph = atlas.neighborhood(root.nodes.find((node) => node.depth === 3)!.key, 3);
  const report = graph.metric!, three = report.groups.find((group) => group.steps === 3)!;
  expect(report.nodeCount).toBeLessThanOrEqual(2400);
  expect(report.pairCount).toBeLessThanOrEqual(2400 * 24 + 2400 * 6);
  expect(Math.abs(three.mean - 3)).toBeLessThan(.5);
  expect(three.deviation).toBeLessThan(.8);
  expect(report.error).toBeLessThan(.25);
});

it("retains a complete solved-to-current path outside a one-layer view", () => {
  const atlas = new SpaceAtlas();
  const current = atlas.observeHistory([0,8,4,7,2,10,3,6].map((i) => SPACE_MOVES[i]));
  const graph = atlas.neighborhood(current, 1), path = graph.originPath!;
  expect(path[0]).toBe(SOLVED_KEY); expect(path.at(-1)).toBe(current);
  expect(path.length).toBeGreaterThan(2);
  expect(new Set(path).size).toBe(path.length);
  for (let i = 0; i < path.length; i++) {
    const a = graph.nodes.findIndex((node) => node.key === path[i]); expect(a).toBeGreaterThanOrEqual(0);
    if (!i) continue;
    const b = graph.nodes.findIndex((node) => node.key === path[i-1]);
    expect(graph.edges.some((edge) => edge.a === a && edge.b === b || edge.a === b && edge.b === a)).toBe(true);
  }
  const repeated = atlas.neighborhood(current, 1);
  expect(repeated.originPath).toEqual(path);
  expect(repeated.nodes.map((node) => node.position)).toEqual(graph.nodes.map((node) => node.position));
});
