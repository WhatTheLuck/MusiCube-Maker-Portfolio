import { describe, expect, it } from "vitest";
import { appendPathMove, applyMove, buildSolution, createSolvedCube, getFaceCubies, invertMove, makeMove, readMotifFace } from "./cube";

describe("cube model", () => {
  it("reads eight non-center stickers", () => {
    expect(readMotifFace(createSolvedCube(), "front")).toHaveLength(8);
  });

  it("returns to the same state after a move and inverse", () => {
    const cube = createSolvedCube();
    const move = makeMove("x", 1, 1);
    expect(applyMove(applyMove(cube, move), invertMove(move))).toEqual(cube);
  });

  it("keeps nine cubies on each face after turns", () => {
    const turned = applyMove(createSolvedCube(), makeMove("z", 1, -1));
    expect(getFaceCubies(turned, "front")).toHaveLength(9);
    expect(getFaceCubies(turned, "up")).toHaveLength(9);
  });

  it("builds a valid solution for a session path", () => {
    const moves = [
      makeMove("x", 1, 1),
      makeMove("y", -1, -1),
      makeMove("z", 1, 1),
    ];
    const scrambled = moves.reduce(applyMove, createSolvedCube());
    const solved = buildSolution(moves).reduce(applyMove, scrambled);
    expect(solved).toEqual(createSolvedCube());
  });

  it("removes an immediately cancelled manual turn from the solve path", () => {
    const move = makeMove("x", 1, 1);
    expect(appendPathMove([move], invertMove(move))).toEqual([]);
  });

  it("recognizes four quarter turns as solved", () => {
    const move = makeMove("z", -1, 1);
    const path = [move, move, move, move].reduce(appendPathMove, [] as typeof move[]);
    expect(path).toEqual([]);
  });
});
