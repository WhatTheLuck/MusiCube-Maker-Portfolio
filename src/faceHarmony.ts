import { getFaceCubies, getStickerColor, stickerId } from "./cube";
import { eventsForBeat, eventsForRhythm, midiToNote, NOTE_NAMES } from "./music";
import type { HarmonyRhythm } from "./harmony";
import type { CubeColor, CubieState, FaceKey, MotifBeat, RhythmKind } from "./types";

export type HarmonyPreset = "triads" | "scale" | "pentatonic";
export type StickerPitches = Record<string, number>;
export const HARMONY_COLORS: CubeColor[] = ["white", "yellow", "red", "orange", "blue", "green"];
const SCALE = [0, 2, 4, 5, 7, 9, 11];

export function colorVoices(color: CubeColor, preset: HarmonyPreset, key: string): number[] {
  const degree = HARMONY_COLORS.indexOf(color);
  const tonic = NOTE_NAMES.indexOf(key);
  if (preset === "pentatonic") return [60 + tonic + [0, 2, 4, 7, 9, 12][degree]];
  if (preset === "scale") return [60 + tonic + SCALE[degree]];
  return [0, 2, 4].map((step) => {
    const index = degree + step;
    return 48 + tonic + SCALE[index % 7] + 12 * Math.floor(index / 7);
  });
}

export function stickerVoices(cubie: CubieState, face: FaceKey, preset: HarmonyPreset, key: string, pitches: StickerPitches) {
  const override = pitches[stickerId(cubie, face)];
  return override === undefined ? colorVoices(getStickerColor(cubie, face), preset, key) : [60 + override];
}

export function generateFaceHarmony(cubies: CubieState[], face: FaceKey, preset: HarmonyPreset, key: string, pitches: StickerPitches, rhythm: RhythmKind, harmonyRhythm: HarmonyRhythm = "block"): MotifBeat[] {
  const cells = getFaceCubies(cubies, face);
  const combined = [...new Set(cells.flatMap((cell) => stickerVoices(cell, face, preset, key, pitches)))].sort((a, b) => a - b);
  const groups = harmonyRhythm === "broken" && combined.length > 1
    ? [[combined[0]], combined.slice(1)]
    : harmonyRhythm === "arpeggio-up" || harmonyRhythm === "arpeggio-down"
      ? (harmonyRhythm === "arpeggio-down" ? [...combined].reverse() : combined).map((midi) => [midi])
      : [combined];
  const events = eventsForRhythm(rhythm).flatMap((event) => groups.map((voices, index) => ({
    offset: event.offset + index * event.duration / groups.length,
    duration: event.duration / groups.length,
    voices,
  })));
  return [{
    cubieId: cells[4].id,
    color: getStickerColor(cells[4], face),
    rhythm,
    chord: { root: key, quality: "maj" },
    rhythmEvents: events.map(({ offset, duration }) => ({ offset, duration })),
    midis: events.map((event) => event.voices[0]),
    voices: events.map((event) => [...event.voices]),
    notes: combined.map(midiToNote),
  }];
}

export function motifNoteEvents(motif: MotifBeat[]) {
  return motif.flatMap((beat, beatIndex) => eventsForBeat(beat).flatMap((event, eventIndex) =>
    (beat.voices?.[eventIndex] ?? [beat.midis[eventIndex]]).map((midi) => ({
      midi, offset: beatIndex + event.offset, duration: event.duration,
    })),
  ));
}
