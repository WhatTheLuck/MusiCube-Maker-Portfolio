import { describe, expect, it } from "vitest";
import { createHarmonyEvents, harmonyVoicing } from "./harmony";
import { chordsForProgression, generateMotif, NOTE_NAMES, PROGRESSIONS, QUALITY_OPTIONS } from "./music";
import { colorVoices, HARMONY_COLORS } from "./faceHarmony";
import type { CubeColor } from "./types";

const face = (["green", "blue", "red", "orange", "yellow", "white", "green", "blue"] as CubeColor[])
  .map((color, index) => ({ cubieId: `harmony-${index}`, color }));

const motif = generateMotif(
  face,
  chordsForProgression("Pop Loop · I V vi IV", "C", 2),
  [0, 7],
);

describe("harmony playback events", () => {
  it("uses exactly three pitches for every preset chord in every key", () => {
    expect(QUALITY_OPTIONS).toEqual(["maj", "min"]);
    for (const key of NOTE_NAMES) {
      for (const color of HARMONY_COLORS) expect(colorVoices(color, "triads", key)).toHaveLength(3);
      for (const name of Object.keys(PROGRESSIONS) as Array<keyof typeof PROGRESSIONS>) {
        for (const chord of chordsForProgression(name, key, 1)) {
          expect(QUALITY_OPTIONS).toContain(chord.quality);
          const voices = harmonyVoicing(chord);
          expect(voices).toHaveLength(3);
          expect(new Set(voices.map((midi) => midi % 12)).size).toBe(3);
        }
      }
    }
  });
  it("holds a block voicing for each scheduled chord span", () => {
    const events = createHarmonyEvents(motif, 2, "block");
    const starts = [...new Set(events.map((event) => event.offset))];
    expect(starts).toEqual([0, 2, 4, 6]);
    expect(events.filter((event) => event.offset === 0)).toHaveLength(harmonyVoicing(motif[0].chord).length);
    expect(events.every((event) => event.duration === 1.92)).toBe(true);
  });

  it("splits broken chords into a bass onset and delayed upper voices", () => {
    const events = createHarmonyEvents(motif, 2, "broken");
    expect(events.some((event) => event.offset === 0)).toBe(true);
    expect(events.filter((event) => event.offset === 0.5)).toHaveLength(harmonyVoicing(motif[0].chord).length - 1);
  });

  it("rearticulates the complete voicing on every beat of a held chord", () => {
    const events = createHarmonyEvents(motif, 2, "beat-block");
    expect([...new Set(events.map((event) => event.offset))]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (let beat = 0; beat < 8; beat += 1) {
      expect(events.filter((event) => event.offset === beat)).toHaveLength(harmonyVoicing(motif[beat].chord).length);
    }
    expect(events.every((event) => event.duration === 0.92)).toBe(true);
  });

  it("fills all eight beats with half-beat arpeggio steps", () => {
    const ascending = createHarmonyEvents(motif, 2, "arpeggio-up");
    const descending = createHarmonyEvents(motif, 2, "arpeggio-down");
    expect(ascending).toHaveLength(16);
    expect(ascending.map((event) => event.offset)).toEqual(
      Array.from({ length: 16 }, (_, index) => index * 0.5),
    );
    expect(descending[0].midi).toBe(Math.max(...harmonyVoicing(motif[0].chord)));
  });
});
