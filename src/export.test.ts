import { describe, expect, it } from "vitest";
import { createMidiBytes, createMusicXml } from "./export";
import { chordsForProgression, generateMotif } from "./music";
import type { CubeColor } from "./types";

const face = (["orange", "white", "yellow", "red", "blue", "green", "orange", "white"] as CubeColor[])
  .map((color, index) => ({ cubieId: `export-${index}`, color }));
const motif = generateMotif(face, chordsForProgression("Pop Loop · I V vi IV", "C"), [0, 12], 3);

describe("motif exports", () => {
  it("creates a format-0 MIDI file with note events", () => {
    const bytes = createMidiBytes(motif, 112, 0.72, "Piano · Splendid Grand");
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("MThd");
    expect(new TextDecoder().decode(bytes.slice(14, 18))).toBe("MTrk");
    expect(Array.from(bytes).filter((byte) => byte === 0x90).length).toBeGreaterThanOrEqual(8);
    expect(Array.from(bytes.slice(-3))).toEqual([0xff, 0x2f, 0x00]);
  });

  it("creates a standard two-measure MusicXML score with pitches and harmonies", () => {
    const xml = createMusicXml(motif, 112, "C");
    expect(xml).toContain('<score-partwise version="4.0">');
    expect(xml).toContain('<measure number="1">');
    expect(xml).toContain('<measure number="2">');
    expect(xml).toContain(`<root-step>${motif[0].chord.root[0]}</root-step>`);
    expect(xml).toContain("<duration>120</duration>");
    expect(xml).toContain("<per-minute>112</per-minute>");
  });

  it("exports exact quintuplet and sextuplet durations and tuplets", () => {
    for (const [color, count, duration] of [["white", 5, 24], ["yellow", 6, 20]] as const) {
      const monochromeFace = face.map((sticker) => ({ ...sticker, color }));
      const faceMotif = generateMotif(monochromeFace, chordsForProgression("Pop Loop · I V vi IV", "C"), [0, 12], 3, "expanded");
      const xml = createMusicXml(faceMotif, 112, "C");
      expect(faceMotif[0].midis).toHaveLength(count);
      expect(xml).toContain(`<duration>${duration}</duration>`);
      expect(xml).toContain(`<actual-notes>${count}</actual-notes>`);
      expect(xml).toContain('<tuplet type="start"/>');
      expect(xml).toContain('<tuplet type="stop"/>');
      const midi = createMidiBytes(faceMotif, 112, 0.72, "Piano · Splendid Grand");
      expect(Array.from(midi).filter((byte) => byte === 0x90)).toHaveLength(8 * count);
    }
  });
});
