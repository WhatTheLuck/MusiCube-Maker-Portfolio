import type { ChordQuality, ChordSpec, CubeColor, MotifBeat, RhythmKind, RhythmMode } from "./types";

export const COLOR_META: Record<CubeColor, { hex: string; ink: string; label: string }> = {
  white: { hex: "#f1f0e8", ink: "#16181a", label: "Dotted rhythm" },
  yellow: { hex: "#f4cf46", ink: "#15170f", label: "Triplet" },
  red: { hex: "#ef5a52", ink: "#180c0b", label: "Syncopation" },
  orange: { hex: "#f0944c", ink: "#1b1008", label: "Eighth + two 16ths" },
  blue: { hex: "#4f83ea", ink: "#081126", label: "Two eighths" },
  green: { hex: "#47b98a", ink: "#07150f", label: "Quarter note" },
};

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const ROOT_OPTIONS = NOTE_NAMES;
export const QUALITY_OPTIONS: ChordQuality[] = ["maj", "min"];

export const PROGRESSIONS = {
  "Pop Loop · I V vi IV": [
    [0, "maj"], [7, "maj"], [9, "min"], [5, "maj"],
  ],
  "Canon Eight-Chord · I V vi iii IV I IV V": [
    [0, "maj"], [7, "maj"], [9, "min"], [4, "min"],
    [5, "maj"], [0, "maj"], [5, "maj"], [7, "maj"],
  ],
  "Jazz Turnaround · ii V I vi": [
    [2, "min"], [7, "maj"], [0, "maj"], [9, "min"],
  ],
  "Cinematic · vi IV I V": [
    [9, "min"], [5, "maj"], [0, "maj"], [7, "maj"],
  ],
  "Lyrical Motion · I iii IV V": [
    [0, "maj"], [4, "min"], [5, "maj"], [7, "maj"],
  ],
  "Open Rock · I ♭VII IV I": [
    [0, "maj"], [10, "maj"], [5, "maj"], [0, "maj"],
  ],
  "Natural Minor · i ♭VI ♭III ♭VII": [
    [0, "min"], [8, "maj"], [3, "maj"], [10, "maj"],
  ],
  "Andalusian Cadence · i ♭VII ♭VI V": [
    [0, "min"], [10, "maj"], [8, "maj"], [7, "maj"],
  ],
  "Dorian Groove · i IV": [
    [0, "min"], [5, "maj"], [0, "min"], [5, "maj"],
  ],
  "Jazz ii–V–I · ii V I": [
    [2, "min"], [7, "maj"], [0, "maj"], [9, "maj"],
  ],
  "Rhythm Changes · I VI ii V": [
    [0, "maj"], [9, "maj"], [2, "min"], [7, "maj"],
  ],
  "City Pop · IV V iii vi": [
    [5, "maj"], [7, "maj"], [4, "min"], [9, "min"],
    [2, "min"], [7, "maj"], [0, "maj"], [9, "maj"],
  ],
  "Neo Soul · I iii vi ii": [
    [0, "maj"], [4, "min"], [9, "min"], [2, "min"],
    [5, "maj"], [4, "min"], [2, "min"], [7, "maj"],
  ],
  "Eight-Bar Blues · I IV I V": [
    [0, "maj"], [0, "maj"], [5, "maj"], [5, "maj"],
    [0, "maj"], [0, "maj"], [7, "maj"], [5, "maj"],
  ],
  "Floating Ambient · I V vi IV": [
    [0, "maj"], [7, "maj"], [9, "min"], [5, "maj"],
  ],
  "Gospel Return · I iii IV iv": [
    [0, "maj"], [4, "min"], [5, "maj"], [5, "min"],
    [0, "maj"], [9, "min"], [2, "min"], [7, "maj"],
  ],
  "Chromatic Mediant · I ♭III ♭VI V": [
    [0, "maj"], [3, "maj"], [8, "maj"], [7, "maj"],
  ],
  "Eight-Step Pop · 45362511": [
    [5, "maj"], [7, "maj"], [4, "min"], [9, "min"],
    [2, "min"], [7, "maj"], [0, "maj"], [0, "maj"],
  ],
  "Eight-Step Classic · 15634125": [
    [0, "maj"], [7, "maj"], [9, "min"], [4, "min"],
    [5, "maj"], [0, "maj"], [2, "min"], [7, "maj"],
  ],
  "Eight-Step Warm · 64156425": [
    [9, "min"], [5, "maj"], [0, "maj"], [7, "maj"],
    [9, "min"], [5, "maj"], [2, "min"], [7, "maj"],
  ],
  "Eight-Step Narrative · 16453625": [
    [0, "maj"], [9, "min"], [5, "maj"], [7, "maj"],
    [4, "min"], [9, "min"], [2, "min"], [7, "maj"],
  ],
} as const;

export type ProgressionName = keyof typeof PROGRESSIONS;
export type ChordBeatLength = 1 | 2 | 4;

const CHORD_INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
};

export function chordsForProgression(
  name: ProgressionName,
  key: string,
  beatsPerChord: ChordBeatLength = 2,
  startChordIndex = 0,
): ChordSpec[] {
  const tonic = NOTE_NAMES.indexOf(key);
  const sequence = PROGRESSIONS[name];
  return Array.from({ length: 8 }, (_, beatIndex) => {
    const sequenceIndex = (startChordIndex + Math.floor(beatIndex / beatsPerChord)) % sequence.length;
    const [offset, quality] = sequence[sequenceIndex];
    return { root: NOTE_NAMES[(tonic + offset) % 12], quality };
  });
}

export function advanceProgressionCursor(
  name: ProgressionName,
  beatsPerChord: ChordBeatLength,
  currentIndex: number,
) {
  const chordsUsedPerMotif = 8 / beatsPerChord;
  return (currentIndex + chordsUsedPerMotif) % PROGRESSIONS[name].length;
}

export function rhythmForColor(color: CubeColor, seed = Math.random()): RhythmKind {
  if (color === "white") return seed > 0.5 ? "dotted-front" : "dotted-back";
  if (color === "yellow") return "triplet";
  if (color === "red") return "syncopation";
  if (color === "orange") return seed > 0.5 ? "eighth-sixteenth" : "sixteenth-eighth";
  if (color === "blue") return "two-eighths";
  return "quarter";
}

// Both modes read sticker colors. The expanded map follows the original
// quarter/eighth/sixteenth progression before adding four-, five- and six-note cells.
export const EXPANDED_COLOR_RHYTHMS: Record<CubeColor, readonly RhythmKind[]> = {
  green: ["quarter"],
  blue: ["two-eighths", "dotted-front", "dotted-back"],
  orange: ["eighth-sixteenth", "sixteenth-eighth", "triplet"],
  red: ["four-sixteenths"],
  white: ["quintuplet"],
  yellow: ["sextuplet"],
};

function seededUnit(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  hash += hash << 13;
  hash ^= hash >>> 7;
  hash += hash << 3;
  hash ^= hash >>> 17;
  hash += hash << 5;
  return (hash >>> 0) / 4294967296;
}

export function rhythmForSticker(
  cubieId: string, color: CubeColor, revision: number,
  mode: RhythmMode = "expanded",
): RhythmKind {
  if (mode === "expanded") {
    const variants = EXPANDED_COLOR_RHYTHMS[color];
    return variants[Math.floor(seededUnit(`${cubieId}:${color}:${revision}:expanded`) * variants.length)];
  }
  return rhythmForColor(color, seededUnit(`${cubieId}:${color}:${revision}`));
}

export function chordPitches(chord: ChordSpec): number[] {
  const root = NOTE_NAMES.indexOf(chord.root);
  const pitchClasses = CHORD_INTERVALS[chord.quality].map((interval) => (root + interval) % 12);
  const pitches: number[] = [];
  for (let midi = 48; midi <= 84; midi += 1) {
    if (pitchClasses.includes(midi % 12)) pitches.push(midi);
  }
  return pitches;
}

export function midiToNote(midi: number): string {
  const name = NOTE_NAMES[midi % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

export function choosePitch(chord: ChordSpec, previous: number | null, range: [number, number]): number {
  const pitches = chordPitches(chord);
  if (previous === null) {
    const centered = pitches.filter((pitch) => pitch >= 57 && pitch <= 72);
    return centered[Math.floor(Math.random() * centered.length)] ?? 60;
  }
  const [min, max] = range;
  const preferred = pitches.filter((pitch) => {
    const distance = Math.abs(pitch - previous);
    return distance >= min && distance <= max;
  });
  if (preferred.length) return preferred[Math.floor(Math.random() * preferred.length)];
  const closestDistance = Math.min(...pitches.map((pitch) => Math.abs(pitch - previous)));
  const closest = pitches.filter((pitch) => Math.abs(pitch - previous) === closestDistance);
  return closest[Math.floor(Math.random() * closest.length)];
}

export function generateMotif(
  face: Array<{ cubieId: string; color: CubeColor }>,
  chords: ChordSpec[],
  range: [number, number],
  rhythmRevision = 0,
  mode: RhythmMode = "expanded",
): MotifBeat[] {
  let previous: number | null = null;
  return face.map((sticker, index) => {
    const rhythm = rhythmForSticker(sticker.cubieId, sticker.color, rhythmRevision, mode);
    const midis = eventsForRhythm(rhythm).map(() => {
      const midi = choosePitch(chords[index], previous, range);
      previous = midi;
      return midi;
    });
    return {
      ...sticker,
      rhythm,
      chord: chords[index],
      midis,
      notes: midis.map(midiToNote),
    };
  });
}

export interface RhythmEvent {
  offset: number;
  duration: number;
}

export function eventsForBeat(beat: MotifBeat): RhythmEvent[] {
  return beat.rhythmEvents ?? eventsForRhythm(beat.rhythm);
}

export function eventsForRhythm(rhythm: RhythmKind): RhythmEvent[] {
  switch (rhythm) {
    case "dotted-front": return [{ offset: 0, duration: 0.75 }, { offset: 0.75, duration: 0.25 }];
    case "dotted-back": return [{ offset: 0, duration: 0.25 }, { offset: 0.25, duration: 0.75 }];
    case "triplet": return [0, 1 / 3, 2 / 3].map((offset) => ({ offset, duration: 1 / 3 }));
    case "syncopation": return [
      { offset: 0, duration: 0.25 },
      { offset: 0.25, duration: 0.5 },
      { offset: 0.75, duration: 0.25 },
    ];
    case "eighth-sixteenth": return [
      { offset: 0, duration: 0.5 },
      { offset: 0.5, duration: 0.25 },
      { offset: 0.75, duration: 0.25 },
    ];
    case "sixteenth-eighth": return [
      { offset: 0, duration: 0.25 },
      { offset: 0.25, duration: 0.25 },
      { offset: 0.5, duration: 0.5 },
    ];
    case "two-eighths": return [{ offset: 0, duration: 0.5 }, { offset: 0.5, duration: 0.5 }];
    case "quarter": return [{ offset: 0, duration: 1 }];
    case "four-sixteenths": return [0, 0.25, 0.5, 0.75].map((offset) => ({ offset, duration: 0.25 }));
    case "quintuplet": return [0, 1, 2, 3, 4].map((index) => ({ offset: index / 5, duration: 1 / 5 }));
    case "sextuplet": return [0, 1, 2, 3, 4, 5].map((index) => ({ offset: index / 6, duration: 1 / 6 }));
  }
}
