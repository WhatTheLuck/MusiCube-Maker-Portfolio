import type {
  Axis,
  CubeColor,
  CubieState,
  FaceKey,
  LocalFaceKey,
  Mat3,
  Move,
  Vec3,
} from "./types";

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const CUBE_TURN_DURATION_MS = 320;

export const FACE_NORMALS: Record<FaceKey, Vec3> = {
  right: [1, 0, 0],
  left: [-1, 0, 0],
  up: [0, 1, 0],
  down: [0, -1, 0],
  front: [0, 0, 1],
  back: [0, 0, -1],
};

export const FACE_LABELS: Record<FaceKey, string> = {
  front: "Front",
  right: "Right",
  up: "Top",
  back: "Back",
  left: "Left",
  down: "Bottom",
};

const NORMAL_TO_LOCAL: Record<string, LocalFaceKey> = {
  "1,0,0": "+x",
  "-1,0,0": "-x",
  "0,1,0": "+y",
  "0,-1,0": "-y",
  "0,0,1": "+z",
  "0,0,-1": "-z",
};

const ROTATIONS: Record<Axis, Record<1 | -1, Mat3>> = {
  x: {
    1: [1, 0, 0, 0, 0, -1, 0, 1, 0],
    [-1]: [1, 0, 0, 0, 0, 1, 0, -1, 0],
  },
  y: {
    1: [0, 0, 1, 0, 1, 0, -1, 0, 0],
    [-1]: [0, 0, -1, 0, 1, 0, 1, 0, 0],
  },
  z: {
    1: [0, -1, 0, 1, 0, 0, 0, 0, 1],
    [-1]: [0, 1, 0, -1, 0, 0, 0, 0, 1],
  },
};

export function multiplyMatVec(matrix: Mat3, vector: Vec3): Vec3 {
  return [
    matrix[0] * vector[0] + matrix[1] * vector[1] + matrix[2] * vector[2],
    matrix[3] * vector[0] + matrix[4] * vector[1] + matrix[5] * vector[2],
    matrix[6] * vector[0] + matrix[7] * vector[1] + matrix[8] * vector[2],
  ].map((value) => Math.round(value)) as Vec3;
}

export function multiplyMat(a: Mat3, b: Mat3): Mat3 {
  const result = new Array(9).fill(0);
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      for (let inner = 0; inner < 3; inner += 1) {
        result[row * 3 + col] += a[row * 3 + inner] * b[inner * 3 + col];
      }
    }
  }
  return result.map((value) => Math.round(value)) as Mat3;
}

export function transposeMat(matrix: Mat3): Mat3 {
  return [
    matrix[0], matrix[3], matrix[6],
    matrix[1], matrix[4], matrix[7],
    matrix[2], matrix[5], matrix[8],
  ];
}

export function createSolvedCube(): CubieState[] {
  const cubies: CubieState[] = [];
  for (let x = -1; x <= 1; x += 1) {
    for (let y = -1; y <= 1; y += 1) {
      for (let z = -1; z <= 1; z += 1) {
        const stickers: Partial<Record<LocalFaceKey, CubeColor>> = {};
        if (x === 1) stickers["+x"] = "red";
        if (x === -1) stickers["-x"] = "orange";
        if (y === 1) stickers["+y"] = "white";
        if (y === -1) stickers["-y"] = "yellow";
        if (z === 1) stickers["+z"] = "green";
        if (z === -1) stickers["-z"] = "blue";
        cubies.push({
          id: `${x}:${y}:${z}`,
          position: [x, y, z],
          orientation: [...IDENTITY] as Mat3,
          stickers,
        });
      }
    }
  }
  return cubies;
}

export function applyMove(cubies: CubieState[], move: Move): CubieState[] {
  const rotation = ROTATIONS[move.axis][move.direction];
  const axisIndex = move.axis === "x" ? 0 : move.axis === "y" ? 1 : 2;
  return cubies.map((cubie) => {
    if (cubie.position[axisIndex] !== move.layer) return cubie;
    return {
      ...cubie,
      position: multiplyMatVec(rotation, cubie.position),
      orientation: multiplyMat(rotation, cubie.orientation),
    };
  });
}

export function invertMove(move: Move): Move {
  return { ...move, direction: move.direction === 1 ? -1 : 1 };
}

export function appendPathMove(path: Move[], move: Move): Move[] {
  let runStart = path.length;
  while (
    runStart > 0
    && path[runStart - 1].axis === move.axis
    && path[runStart - 1].layer === move.layer
  ) {
    runStart -= 1;
  }
  const turnCount = path.slice(runStart).reduce((sum, item) => sum + item.direction, 0) + move.direction;
  const normalized = ((turnCount % 4) + 4) % 4;
  const prefix = path.slice(0, runStart);
  if (normalized === 0) return prefix;
  if (normalized === 1) return [...prefix, makeMove(move.axis, move.layer, 1)];
  if (normalized === 2) return [
    ...prefix,
    makeMove(move.axis, move.layer, 1),
    makeMove(move.axis, move.layer, 1),
  ];
  return [...prefix, makeMove(move.axis, move.layer, -1)];
}

export function buildSolution(pathFromSolved: Move[]): Move[] {
  return [...pathFromSolved].reverse().map(invertMove);
}

function facePlaneCoordinate(position: Vec3, normal: Vec3) {
  if (normal[0]) return position[0] * normal[0];
  if (normal[1]) return position[1] * normal[1];
  return position[2] * normal[2];
}

function faceSortValues(face: FaceKey, position: Vec3): [number, number] {
  const [x, y, z] = position;
  switch (face) {
    case "front": return [-y, x];
    case "back": return [-y, -x];
    case "right": return [-y, -z];
    case "left": return [-y, z];
    case "up": return [z, x];
    case "down": return [-z, x];
  }
}

export function getFaceCubies(cubies: CubieState[], face: FaceKey): CubieState[] {
  const normal = FACE_NORMALS[face];
  return cubies
    .filter((cubie) => facePlaneCoordinate(cubie.position, normal) === 1)
    .sort((a, b) => {
      const [ar, ac] = faceSortValues(face, a.position);
      const [br, bc] = faceSortValues(face, b.position);
      return ar - br || ac - bc;
    });
}

export function getStickerColor(cubie: CubieState, face: FaceKey): CubeColor {
  const worldNormal = FACE_NORMALS[face];
  const localNormal = multiplyMatVec(transposeMat(cubie.orientation), worldNormal);
  const localFace = NORMAL_TO_LOCAL[localNormal.join(",")];
  return cubie.stickers[localFace] ?? "white";
}

export function stickerId(cubie: CubieState, face: FaceKey): string {
  const local = multiplyMatVec(transposeMat(cubie.orientation), FACE_NORMALS[face]);
  return `${cubie.id}/${NORMAL_TO_LOCAL[local.join(",")]}`;
}

export function faceTurn(face: FaceKey, clockwise = true): Move {
  const normal = FACE_NORMALS[face];
  const index = normal.findIndex((value) => value !== 0);
  return makeMove((["x", "y", "z"] as Axis[])[index], normal[index], -normal[index] * (clockwise ? 1 : -1));
}

export function readMotifFace(cubies: CubieState[], face: FaceKey) {
  return getFaceCubies(cubies, face)
    .filter((_, index) => index !== 4)
    .map((cubie) => ({ cubieId: cubie.id, color: getStickerColor(cubie, face) }));
}

export function makeMove(axis: Axis, layer: number, direction: number): Move {
  const safeLayer = Math.max(-1, Math.min(1, Math.round(layer))) as -1 | 0 | 1;
  const safeDirection = direction >= 0 ? 1 : -1;
  return {
    axis,
    layer: safeLayer,
    direction: safeDirection,
    label: `${axis.toUpperCase()}${safeLayer > 0 ? "+" : safeLayer < 0 ? "−" : "0"}${safeDirection > 0 ? " ↻" : " ↺"}`,
  };
}

export function createScramble(length = 18): Move[] {
  const axes: Axis[] = ["x", "y", "z"];
  const layers: Array<-1 | 1> = [-1, 1];
  const moves: Move[] = [];
  while (moves.length < length) {
    const axis = axes[Math.floor(Math.random() * axes.length)];
    const layer = layers[Math.floor(Math.random() * layers.length)];
    const direction = Math.random() > 0.5 ? 1 : -1;
    const previous = moves[moves.length - 1];
    if (previous?.axis === axis && previous.layer === layer) continue;
    moves.push(makeMove(axis, layer, direction));
  }
  return moves;
}
