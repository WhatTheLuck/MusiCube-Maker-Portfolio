import { canonicalState, liftRoute, permuteMoveState, SpaceAtlas, type SpaceRequest } from "./stateSpace";
import { buildSolution } from "./cube";
const atlas = new SpaceAtlas();
self.onmessage = (event: MessageEvent<SpaceRequest & { id: number }>) => {
  const { id, kind, state, history, radius = 2, attraction = .18, layout = "branch", target } = event.data;
  try {
    atlas.setLayout(layout);
    atlas.setAttraction(attraction);
    const current = atlas.observeHistory(history);
    if (current !== canonicalState(state)) throw new Error("Cube history is out of sync. Please retry after the turn finishes.");
    if (kind === "restore") {
      const restoreMoves = buildSolution(history), keys = [current];
      let actual = state;
      for (const move of restoreMoves) { actual = permuteMoveState(actual, move); keys.push(canonicalState(actual)); }
      self.postMessage({ id, keys, restoreMoves, routeNodes: keys.map((key, index) => atlas.snapshot(key, index)) });
    } else if (kind === "route") {
      const keys = atlas.route(current, target!);
      self.postMessage({ id, keys, moves: liftRoute(state, keys.slice(1)), routeNodes: keys.map((key, index) => atlas.snapshot(key, index)) });
    } else self.postMessage({ id, graph: atlas.neighborhood(current, radius) });
  } catch (error) { self.postMessage({ id, error: String(error) }); }
};
