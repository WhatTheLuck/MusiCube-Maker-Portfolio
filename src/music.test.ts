import { describe, expect, it } from "vitest";
import {
  advanceProgressionCursor,
  chordsForProgression,
  eventsForRhythm,
  EXPANDED_COLOR_RHYTHMS,
  generateMotif,
  PROGRESSIONS,
  rhythmForSticker,
} from "./music";
import type { CubeColor, RhythmKind } from "./types";

describe("motif pitch generation", () => {
  const face = (["yellow", "red", "orange", "blue", "white", "green", "yellow", "red"] as CubeColor[])
    .map((color, index) => ({ cubieId: `cubie-${index}`, color }));

  it("assigns an independent pitch to every rhythm event", () => {
    const motif = generateMotif(face, chordsForProgression("Pop Loop · I V vi IV", "C"), [0, 12]);
    motif.forEach((beat) => {
      expect(beat.midis).toHaveLength(eventsForRhythm(beat.rhythm).length);
      expect(beat.notes).toHaveLength(eventsForRhythm(beat.rhythm).length);
    });
  });

  it("applies the adjacent interval preference across beat boundaries", () => {
    const motif = generateMotif(face, chordsForProgression("Pop Loop · I V vi IV", "C"), [0, 12]);
    const pitches = motif.flatMap((beat) => beat.midis);
    for (let index = 1; index < pitches.length; index += 1) {
      expect(Math.abs(pitches[index] - pitches[index - 1])).toBeLessThanOrEqual(12);
    }
  });

  it("fills orange rhythms with one eighth and two sixteenths", () => {
    expect(eventsForRhythm("eighth-sixteenth")).toEqual([
      { offset: 0, duration: 0.5 },
      { offset: 0.5, duration: 0.25 },
      { offset: 0.75, duration: 0.25 },
    ]);
    expect(eventsForRhythm("sixteenth-eighth")).toEqual([
      { offset: 0, duration: 0.25 },
      { offset: 0.25, duration: 0.25 },
      { offset: 0.5, duration: 0.5 },
    ]);
  });

  it("keeps every rhythm at exactly one beat", () => {
    const rhythms: RhythmKind[] = [
      "dotted-front", "dotted-back", "triplet", "syncopation",
      "eighth-sixteenth", "sixteenth-eighth", "two-eighths", "quarter",
      "four-sixteenths", "quintuplet", "sextuplet",
    ];
    rhythms.forEach((rhythm) => {
      const events = eventsForRhythm(rhythm);
      expect(Math.max(...events.map((event) => event.offset + event.duration))).toBeCloseTo(1);
    });
  });

  it("maps sticker colors to the six expanded one-beat rhythm families", () => {
    const colors: CubeColor[] = ["green", "blue", "orange", "red", "white", "yellow"];
    expect(colors.map((color) => EXPANDED_COLOR_RHYTHMS[color])).toEqual([
      ["quarter"],
      ["two-eighths", "dotted-front", "dotted-back"],
      ["eighth-sixteenth", "sixteenth-eighth", "triplet"],
      ["four-sixteenths"], ["quintuplet"], ["sextuplet"],
    ]);
    colors.forEach((color) => {
      const oneColorFace = face.map((sticker) => ({ ...sticker, color }));
      const result = generateMotif(oneColorFace, chordsForProgression("Pop Loop · I V vi IV", "C"), [0, 12], 4, "expanded");
      result.forEach((beat) => {
        expect(EXPANDED_COLOR_RHYTHMS[color]).toContain(beat.rhythm);
        expect(beat.midis).toHaveLength(eventsForRhythm(beat.rhythm).length);
      });
    });
    expect(rhythmForSticker("cubie-a", "white", 4, "expanded")).toBe("quintuplet");
    expect(rhythmForSticker("cubie-a", "yellow", 4, "expanded")).toBe("sextuplet");
    expect(rhythmForSticker("cubie-a", "white", 4, "original")).not.toBe("quintuplet");
  });

  it("keeps a revision stable while allowing white and orange variants to refresh", () => {
    expect(rhythmForSticker("cubie-a", "white", 4, "original")).toBe(rhythmForSticker("cubie-a", "white", 4, "original"));
    expect(new Set(Array.from({ length: 24 }, (_, revision) => rhythmForSticker("cubie-a", "white", revision, "original"))).size).toBe(2);
    expect(new Set(Array.from({ length: 24 }, (_, revision) => rhythmForSticker("cubie-b", "orange", revision, "original"))).size).toBe(2);
  });
});

describe("chord progression timing", () => {
  it("holds each chord for two beats by default", () => {
    expect(chordsForProgression("Pop Loop · I V vi IV", "C").map((chord) => chord.root))
      .toEqual(["C", "C", "G", "G", "A", "A", "F", "F"]);
  });

  it("repeats a four-chord sequence when each chord lasts one beat", () => {
    expect(chordsForProgression("Pop Loop · I V vi IV", "C", 1).map((chord) => chord.root))
      .toEqual(["C", "G", "A", "F", "C", "G", "A", "F"]);
  });

  it("continues with the remaining pair after a four-beat chord window", () => {
    const name = "Pop Loop · I V vi IV";
    const nextCursor = advanceProgressionCursor(name, 4, 0);
    expect(chordsForProgression(name, "C", 4, 0).map((chord) => chord.root))
      .toEqual(["C", "C", "C", "C", "G", "G", "G", "G"]);
    expect(nextCursor).toBe(2);
    expect(chordsForProgression(name, "C", 4, nextCursor).map((chord) => chord.root))
      .toEqual(["A", "A", "A", "A", "F", "F", "F", "F"]);
  });

  it("pages through both halves of an eight-position progression", () => {
    const name = "Eight-Step Pop · 45362511";
    const nextCursor = advanceProgressionCursor(name, 2, 0);
    expect(PROGRESSIONS[name]).toHaveLength(8);
    expect(chordsForProgression(name, "C", 2, 0).map((chord) => chord.root))
      .toEqual(["F", "F", "G", "G", "E", "E", "A", "A"]);
    expect(chordsForProgression(name, "C", 2, nextCursor).map((chord) => chord.root))
      .toEqual(["D", "D", "G", "G", "C", "C", "C", "C"]);
  });
});
