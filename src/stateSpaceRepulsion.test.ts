import { expect, it } from "vitest";
import { repelStatePositions } from "./stateSpaceRepulsion";
import type { Vec3 } from "./types";
const distance = (a: Vec3, b: Vec3) => Math.hypot(...a.map((v,i) => v-b[i]));
it("separates coincident nodes deterministically while pinning the origin", () => {
  const points: Vec3[] = [[0,0,0],[0,0,0],[.01,0,0]];
  const result = repelStatePositions(points, [-1,-1,-1], 0);
  expect(result.positions[0]).toEqual([0,0,0]);
  expect(distance(result.positions[0], result.positions[1])).toBeGreaterThan(.12);
  expect(distance(result.positions[1], result.positions[2])).toBeGreaterThan(.12);
  expect(repelStatePositions(points, [-1,-1,-1], 0)).toEqual(result);
  expect(points).toEqual([[0,0,0],[0,0,0],[.01,0,0]]);
});
it("moves crossing parent-child branches apart as coherent families", () => {
  const points: Vec3[] = [[-.1,0,0],[.1,1,0],[.1,0,0],[-.1,1,0],[10,10,10]];
  const result = repelStatePositions(points, [-1,0,-1,2,-1], 4).positions;
  const midpoint = (a:Vec3,b:Vec3):Vec3 => a.map((v,i) => (v+b[i])/2) as Vec3;
  expect(distance(midpoint(points[0],points[1]), midpoint(points[2],points[3]))).toBe(0);
  expect(distance(midpoint(result[0],result[1]), midpoint(result[2],result[3]))).toBeGreaterThan(.3);
  // Each parent's displacement propagates to its child, preserving the edge.
  for (let axis = 0; axis < 3; axis++) {
    expect(result[0][axis]-points[0][axis]).toBeCloseTo(result[1][axis]-points[1][axis], 8);
    expect(result[2][axis]-points[2][axis]).toBeCloseTo(result[3][axis]-points[3][axis], 8);
  }
  expect(result[4]).toEqual(points[4]);
});
it("bounds dense-neighborhood force work and displacement", () => {
  const points: Vec3[] = Array.from({length:2400}, (_,i) => [i%10*.001,0,0]);
  const result = repelStatePositions(points, points.map(() => -1), 0, 2);
  expect(result.checks).toBeLessThanOrEqual(2*2400*64);
  result.positions.forEach((p,i) => { expect(p.every(Number.isFinite)).toBe(true); expect(distance(p,points[i])).toBeLessThanOrEqual(.450001); });
});
