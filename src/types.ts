export type Axis = "x" | "y" | "z";
export type Vec3 = [number, number, number];
export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number
];

export type CubeColor = "white" | "yellow" | "red" | "orange" | "blue" | "green";
export type FaceKey = "right" | "left" | "up" | "down" | "front" | "back";
export type LocalFaceKey = "+x" | "-x" | "+y" | "-y" | "+z" | "-z";

export type RhythmKind =
  | "dotted-front"
  | "dotted-back"
  | "triplet"
  | "syncopation"
  | "eighth-sixteenth"
  | "sixteenth-eighth"
  | "two-eighths"
  | "quarter"
  | "four-sixteenths"
  | "quintuplet"
  | "sextuplet";

export type RhythmMode = "original" | "expanded";

export interface CubieState {
  id: string;
  position: Vec3;
  orientation: Mat3;
  stickers: Partial<Record<LocalFaceKey, CubeColor>>;
}

export interface Move {
  axis: Axis;
  layer: -1 | 0 | 1;
  direction: 1 | -1;
  label: string;
}

export interface MoveAnimation {
  id: number;
  move: Move;
}

export interface ChordSpec {
  root: string;
  quality: ChordQuality;
}

export type ChordQuality = "maj" | "min";

export interface MotifBeat {
  /** Explicit timing for a single face-harmony pattern, including its voicing. */
  rhythmEvents?: Array<{ offset: number; duration: number }>;
  /** Simultaneous voices for each rhythmic event in face-harmony mode. */
  voices?: number[][];
  cubieId: string;
  color: CubeColor;
  rhythm: RhythmKind;
  chord: ChordSpec;
  midis: number[];
  notes: string[];
}
