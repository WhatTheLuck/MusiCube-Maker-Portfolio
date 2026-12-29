import { applyMove, getStickerColor, invertMove, makeMove, stickerId } from "./cube";
import type { Axis, CubeColor, CubieState, FaceKey, Move, Vec3 } from "./types";

export const GRAPH_CENTERS: Record<Axis, [number, number]> = { x: [410, 400], y: [300, 210], z: [190, 400] };
export const GRAPH_RADII = [160, 185, 210];
export type GraphNode = { face: FaceKey; position: Vec3; x: number; y: number };
export type GraphPoint = [number, number];

/** Every pair of ring families intersects twice: 3 × 3 × 2 × 3 = 54 stickers. */
export function graphNodes() {
  const nodes: GraphNode[] = [];
  const axes: Axis[] = ["x", "y", "z"];
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
    const missing = 3 - a - b;
    const [ax, ay] = GRAPH_CENTERS[axes[a]];
    const [bx, by] = GRAPH_CENTERS[axes[b]];
    const dx = bx - ax, dy = by - ay, distance = Math.hypot(dx, dy);
    GRAPH_RADII.forEach((ra, i) => GRAPH_RADII.forEach((rb, j) => {
      const along = (ra * ra - rb * rb + distance * distance) / (2 * distance);
      const height = Math.sqrt(ra * ra - along * along);
      for (const sign of [-1, 1]) {
        const x = ax + along * dx / distance - sign * height * dy / distance;
        const y = ay + along * dy / distance + sign * height * dx / distance;
        const positive = missing === 0 ? x > 300 : missing === 1 ? y < 400 : x < 300;
        const face: FaceKey = missing === 0 ? positive ? "right" : "left" : missing === 1 ? positive ? "up" : "down" : positive ? "front" : "back";
        const position: Vec3 = [0, 0, 0];
        position[a] = i - 1;
        position[b] = j - 1;
        position[missing] = positive ? 1 : -1;
        nodes.push({ face, position, x, y });
      }
    }));
  }
  return nodes;
}

const NODES = graphNodes();
export const graphSlotId = (node: GraphNode) => `${node.face}/${node.position.join(",")}`;

export interface GraphFlight {
  sticker: string;
  color: CubeColor;
  from: GraphNode;
  to: GraphNode;
  center: GraphPoint;
  startAngle: number;
  sweep: number;
  startRadius: number;
  endRadius: number;
  trackRadius: number | null;
}

export function signedAngleDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/** Screen angles increase clockwise; a positive mathematical turn runs counterclockwise. */
export function ringDragMove(axis: Axis, layer: number, screenAngle: number) {
  return makeMove(axis, layer, -screenAngle);
}

/** Pick by geometric distance, then tangent direction at ambiguous intersections. */
export function dragRingAt(start: GraphPoint, end: GraphPoint, tolerance: number) {
  const candidates = (Object.entries(GRAPH_CENTERS) as Array<[Axis, GraphPoint]>).flatMap(([axis, center]) =>
    GRAPH_RADII.map((radius, index) => {
      const dx = start[0] - center[0], dy = start[1] - center[1];
      const distance = Math.abs(Math.hypot(dx, dy) - radius);
      const mx = end[0] - start[0], my = end[1] - start[1];
      const tangent = Math.abs(-dy * mx + dx * my) / (Math.hypot(dx, dy) * (Math.hypot(mx, my) || 1));
      return { axis, layer: index - 1, distance, tangent };
    }));
  const nearest = Math.min(...candidates.map((candidate) => candidate.distance));
  if (nearest > tolerance) return null;
  return candidates.filter((candidate) => candidate.distance <= nearest + tolerance * .2)
    .sort((a, b) => b.tangent - a.tangent || a.distance - b.distance)[0];
}

/** Match physical stickers, including their orientation, instead of tweening slot colors. */
export function graphFlights(cubiesAfter: CubieState[], move: Move): GraphFlight[] {
  const before = applyMove(cubiesAfter, invertMove(move));
  const source = new Map<string, { node: GraphNode; color: CubeColor }>();
  for (const node of NODES) {
    const cubie = before.find((cell) => cell.position.every((value, i) => value === node.position[i]))!;
    source.set(stickerId(cubie, node.face), { node, color: getStickerColor(cubie, node.face) });
  }
  const axisIndex = (["x", "y", "z"] as Axis[]).indexOf(move.axis);
  return NODES.flatMap((to) => {
    const cubie = cubiesAfter.find((cell) => cell.position.every((value, i) => value === to.position[i]))!;
    const sticker = stickerId(cubie, to.face);
    const previous = source.get(sticker)!;
    const from = previous.node;
    if (graphSlotId(from) === graphSlotId(to)) return [];
    // The face's eight outer stickers rotate inside their cluster. The twelve
    // neighboring stickers travel on the selected layer's actual circular rail.
    const inFace = from.face === to.face;
    const cluster = NODES.filter((node) => node.face === from.face);
    const center: GraphPoint = inFace
      ? [cluster.reduce((sum, node) => sum + node.x, 0) / 9, cluster.reduce((sum, node) => sum + node.y, 0) / 9]
      : GRAPH_CENTERS[move.axis];
    const startAngle = Math.atan2(from.y - center[1], from.x - center[0]);
    const endAngle = Math.atan2(to.y - center[1], to.x - center[0]);
    const direction = -move.direction * (inFace ? move.layer : 1);
    let sweep = signedAngleDelta(startAngle, endAngle);
    if (sweep * direction < 0) sweep += Math.sign(direction) * 2 * Math.PI;
    return [{
      sticker, color: previous.color, from, to, center, startAngle, sweep,
      startRadius: Math.hypot(from.x - center[0], from.y - center[1]),
      endRadius: Math.hypot(to.x - center[0], to.y - center[1]),
      trackRadius: inFace ? null : GRAPH_RADII[from.position[axisIndex] + 1],
    }];
  });
}

export function graphFlightPoint(flight: GraphFlight, progress: number): GraphPoint {
  if (progress <= 0) return [flight.from.x, flight.from.y];
  if (progress >= 1) return [flight.to.x, flight.to.y];
  const angle = flight.startAngle + flight.sweep * progress;
  const radius = flight.trackRadius ?? flight.startRadius + (flight.endRadius - flight.startRadius) * progress;
  return [flight.center[0] + radius * Math.cos(angle), flight.center[1] + radius * Math.sin(angle)];
}
