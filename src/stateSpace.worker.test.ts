import { afterEach, expect, it, vi } from "vitest";
import { applyMove, createSolvedCube, makeMove } from "./cube";
import { canonicalState, cubeColors, normalizeColors, SOLVED_COLORS, SOLVED_KEY, type SpaceReply, type SpaceRequest } from "./stateSpace";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
it("restores the actual cube, including middle slices, and supplies every animation node", async () => {
  const postMessage = vi.fn();
  const scope: { onmessage: ((event: { data: SpaceRequest & { id: number } }) => void) | null; postMessage: typeof postMessage } = { onmessage: null, postMessage };
  vi.stubGlobal("self", scope);
  await import("./stateSpace.worker");
  const history = [makeMove("x", 1, 1), makeMove("y", 0, -1), makeMove("z", -1, 1), makeMove("x", 0, 1), makeMove("y", 1, -1)];
  let cube = history.reduce(applyMove, createSolvedCube());
  const state = normalizeColors(cubeColors(cube)).key;
  scope.onmessage!({ data: { id: 1, kind: "restore", state, history } });
  const reply = postMessage.mock.calls[0][0] as SpaceReply;
  expect(reply.error).toBeUndefined();
  expect(reply.restoreMoves!.length).toBeGreaterThan(0);
  expect(reply.keys![0]).toBe(canonicalState(state));
  expect(reply.keys!.at(-1)).toBe(SOLVED_KEY);
  reply.restoreMoves!.forEach((move, index) => {
    cube = applyMove(cube, move);
    const key = canonicalState(normalizeColors(cubeColors(cube)).key);
    expect(reply.keys![index + 1]).toBe(key);
    expect(reply.routeNodes![index + 1].key).toBe(key);
    expect(reply.routeNodes![index + 1].position.every(Number.isFinite)).toBe(true);
  });
  expect(cubeColors(cube)).toEqual(SOLVED_COLORS);
  // Reopening a small neighborhood keeps the same solved origin and node.
  scope.onmessage!({ data: { id: 2, kind: "view", state: normalizeColors(SOLVED_COLORS).key, history: [], radius: 1 } });
  const view = postMessage.mock.calls[1][0] as SpaceReply;
  expect(view.graph!.nodes.find((node) => node.key === SOLVED_KEY)!.position).toEqual([0, 0, 0]);
});
