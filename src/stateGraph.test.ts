import { describe, expect, it } from "vitest";
import { applyMove, createSolvedCube, getStickerColor, invertMove, makeMove, stickerId } from "./cube";
import { GRAPH_CENTERS, GRAPH_RADII, dragRingAt, graphFlightPoint, graphFlights, graphNodes, ringDragMove, signedAngleDelta } from "./stateGraph";
import type { Axis, CubieState } from "./types";

const axes: Axis[] = ["x", "y", "z"];
const nodes = graphNodes();
function slots(cube: CubieState[]) {
  return new Map(nodes.map((node) => {
    const cubie = cube.find((cell) => cell.position.every((value, i) => value === node.position[i]))!;
    return [stickerId(cubie, node.face), { node, color: getStickerColor(cubie, node.face) }];
  }));
}

describe("continuous cube graph motion", () => {
  it("accepts near-ring drags and chooses the matching tangent when starting on a sticker intersection", () => {
    expect(dragRingAt([300, -4], [340, 0], 10)).toMatchObject({ axis: "y", layer: 1 });
    expect(dragRingAt([300, -80], [340, -80], 10)).toBeNull();
    for (const node of nodes) {
      for (const axis of axes) {
        const [cx, cy] = GRAPH_CENTERS[axis];
        const radius = Math.hypot(node.x - cx, node.y - cy);
        const index = GRAPH_RADII.findIndex((r) => Math.abs(r - radius) < 1e-6);
        if (index === -1) continue;
        const angle = Math.atan2(node.y - cy, node.x - cx) + .03;
        expect(dragRingAt([node.x, node.y], [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)], 10)).toMatchObject({ axis, layer: index - 1 });
      }
    }
  });
  it("moves exactly the affected physical stickers for every axis, layer and direction", () => {
    const before = [makeMove("x", 1, 1), makeMove("y", 0, -1), makeMove("z", -1, 1)].reduce(applyMove, createSolvedCube());
    for (const axis of axes) for (const layer of [-1, 0, 1]) for (const direction of [-1, 1]) {
      const move = makeMove(axis, layer, direction), after = applyMove(before, move);
      const flights = graphFlights(after, move);
      expect(flights).toHaveLength(layer === 0 ? 12 : 20);
      expect(new Set(flights.map((flight) => flight.sticker)).size).toBe(flights.length);
      const previous = slots(before), next = slots(after);
      for (const flight of flights) {
        expect(flight.from).toEqual(previous.get(flight.sticker)!.node);
        expect(flight.to).toEqual(next.get(flight.sticker)!.node);
        expect(flight.color).toBe(previous.get(flight.sticker)!.color);
        expect(flight.color).toBe(next.get(flight.sticker)!.color);
      }
    }
  });

  it("keeps the twelve cross-face dots exactly on the selected circular rail throughout a turn", () => {
    for (const axis of axes) for (const layer of [-1, 0, 1]) {
      const move = makeMove(axis, layer, 1);
      const flights = graphFlights(applyMove(createSolvedCube(), move), move);
      const ringFlights = flights.filter((flight) => flight.trackRadius !== null);
      expect(ringFlights).toHaveLength(12);
      for (const flight of ringFlights) {
        expect(flight.center).toEqual(GRAPH_CENTERS[axis]);
        expect(flight.sweep).toBeLessThan(0);
        for (const progress of [0, .01, .2, .5, .8, .99, 1]) {
          const [x, y] = graphFlightPoint(flight, progress);
          expect(Math.hypot(x - flight.center[0], y - flight.center[1])).toBeCloseTo(GRAPH_RADII[layer + 1], 8);
        }
      }
    }
  });

  it("has continuous endpoints and reverses the same paths for inverse turns", () => {
    for (const axis of axes) for (const layer of [-1, 0, 1]) {
      const before = createSolvedCube(), move = makeMove(axis, layer, -1), after = applyMove(before, move);
      const flights = graphFlights(after, move);
      const reverse = new Map(graphFlights(before, invertMove(move)).map((flight) => [flight.sticker, flight]));
      for (const flight of flights) {
        expect(graphFlightPoint(flight, 0)).toEqual([flight.from.x, flight.from.y]);
        expect(graphFlightPoint(flight, 1)).toEqual([flight.to.x, flight.to.y]);
        const nearStart = graphFlightPoint(flight, .000001);
        expect(Math.hypot(nearStart[0] - flight.from.x, nearStart[1] - flight.from.y)).toBeLessThan(.01);
        for (const progress of [.2, .5, .8]) {
          const point = graphFlightPoint(flight, progress), reversed = graphFlightPoint(reverse.get(flight.sticker)!, 1 - progress);
          expect(point[0]).toBeCloseTo(reversed[0], 8);
          expect(point[1]).toBeCloseTo(reversed[1], 8);
        }
      }
    }
  });

  it("maps both ring drag directions to reversible legal turns for all nine rings", () => {
    for (const axis of axes) for (const layer of [-1, 0, 1]) {
      const clockwise = ringDragMove(axis, layer, .4), counterclockwise = ringDragMove(axis, layer, -.4);
      expect(clockwise).toEqual(makeMove(axis, layer, -1));
      expect(counterclockwise).toEqual(makeMove(axis, layer, 1));
      const cube = createSolvedCube();
      expect(applyMove(applyMove(cube, clockwise), counterclockwise)).toEqual(cube);
    }
  });

  it("preserves drag direction across the angular wrap point", () => {
    expect(signedAngleDelta(Math.PI - .02, -Math.PI + .03)).toBeCloseTo(.05);
    expect(signedAngleDelta(-Math.PI + .03, Math.PI - .02)).toBeCloseTo(-.05);
  });
});
