import { chordPitches, NOTE_NAMES } from "./music";
import type { ChordBeatLength } from "./music";
import type { ChordSpec, MotifBeat } from "./types";

export type HarmonyRhythm = "block" | "beat-block" | "broken" | "arpeggio-up" | "arpeggio-down";

export const HARMONY_RHYTHM_OPTIONS: Array<{ value: HarmonyRhythm; label: string }> = [
  { value: "block", label: "Held block chord" },
  { value: "beat-block", label: "Block each beat" },
  { value: "broken", label: "Broken chord" },
  { value: "arpeggio-up", label: "Ascending arpeggio" },
  { value: "arpeggio-down", label: "Descending arpeggio" },
];

export interface HarmonyNoteEvent {
  midi: number;
  offset: number;
  duration: number;
}

interface HarmonySegment {
  chord: ChordSpec;
  offset: number;
  duration: number;
}

function chordIdentity(chord: ChordSpec) {
  return `${chord.root}:${chord.quality}`;
}

export function harmonyVoicing(chord: ChordSpec) {
  const rootPitchClass = NOTE_NAMES.indexOf(chord.root);
  const rootMidi = 48 + rootPitchClass;
  const upperNotes = chordPitches(chord)
    .filter((midi) => midi > rootMidi && midi < rootMidi + 12);
  return [rootMidi, ...upperNotes];
}

function harmonySegments(motif: MotifBeat[], beatsPerChord: ChordBeatLength) {
  const segments: HarmonySegment[] = [];
  motif.forEach((beat, beatIndex) => {
    const previous = segments.at(-1);
    const startsScheduledChord = beatIndex % beatsPerChord === 0;
    const changesChord = !previous || chordIdentity(previous.chord) !== chordIdentity(beat.chord);
    if (startsScheduledChord || changesChord) {
      segments.push({ chord: beat.chord, offset: beatIndex, duration: 1 });
    } else {
      previous.duration += 1;
    }
  });
  return segments;
}

export function createHarmonyEvents(
  motif: MotifBeat[],
  beatsPerChord: ChordBeatLength,
  rhythm: HarmonyRhythm,
): HarmonyNoteEvent[] {
  return harmonySegments(motif, beatsPerChord).flatMap((segment) => {
    const voices = harmonyVoicing(segment.chord);
    if (rhythm === "block") {
      return voices.map((midi) => ({
        midi,
        offset: segment.offset,
        duration: Math.max(0.25, segment.duration - 0.08),
      }));
    }
    if (rhythm === "beat-block") {
      return Array.from({ length: segment.duration }, (_, beatOffset) => (
        voices.map((midi) => ({
          midi,
          offset: segment.offset + beatOffset,
          duration: 0.92,
        }))
      )).flat();
    }
    if (rhythm === "broken") {
      const upperDuration = Math.max(0.25, segment.duration - 0.55);
      return [
        { midi: voices[0], offset: segment.offset, duration: Math.max(0.25, segment.duration - 0.08) },
        ...voices.slice(1).map((midi) => ({
          midi,
          offset: segment.offset + 0.5,
          duration: upperDuration,
        })),
      ];
    }
    const ordered = rhythm === "arpeggio-down" ? [...voices].reverse() : voices;
    const step = 0.5;
    return Array.from({ length: Math.max(1, Math.round(segment.duration / step)) }, (_, index) => ({
      midi: ordered[index % ordered.length],
      offset: segment.offset + index * step,
      duration: 0.44,
    }));
  });
}
