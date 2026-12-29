import { describe, expect, it } from "vitest";
import { applyMove, createSolvedCube, faceTurn, getFaceCubies, getStickerColor, stickerId } from "./cube";
import { colorVoices, generateFaceHarmony, motifNoteEvents } from "./faceHarmony";
import { createMidiBytes, createMusicXml } from "./export";
import { graphNodes } from "./stateGraph";
import type { FaceKey } from "./types";

describe("equivalent cube graph", () => {
  it("covers exactly the same 54 physical stickers before and after all face turns", () => {
    const nodes = graphNodes();
    expect(nodes).toHaveLength(54);
    const faces: FaceKey[] = ["front", "back", "right", "left", "up", "down"];
    let cube = createSolvedCube();
    for (const face of faces) {
      cube = applyMove(cube, faceTurn(face));
      const ids = nodes.map((node) => {
        const cell = cube.find((cubie) => cubie.position.every((value, i) => value === node.position[i]))!;
        expect(getFaceCubies(cube, node.face)).toContain(cell);
        expect(Number.isFinite(node.x) && Number.isFinite(node.y)).toBe(true);
        return stickerId(cell, node.face);
      });
      expect(new Set(ids).size).toBe(54);
      for (const graphFace of faces) expect(nodes.filter((node) => node.face === graphFace)).toHaveLength(9);
    }
  });
  it("changes graph colors after a legal turn and restores them after the inverse", () => {
    const colors = (cube: ReturnType<typeof createSolvedCube>) => graphNodes().map((node) => getStickerColor(cube.find((cell) => cell.position.every((value, i) => value === node.position[i]))!, node.face));
    const cube = createSolvedCube();
    const turned = applyMove(cube, faceTurn("right"));
    expect(colors(turned)).not.toEqual(colors(cube));
    expect(colors(applyMove(turned, faceTurn("right", false)))).toEqual(colors(cube));
  });
});

describe("selected-face harmony", () => {
  it("builds diatonic triads for all six degrees, with transposition", () => {
    expect(colorVoices("white", "triads", "C")).toEqual([48, 52, 55]);
    expect(colorVoices("yellow", "triads", "C")).toEqual([50, 53, 57]);
    expect(colorVoices("blue", "triads", "C")).toEqual([55, 59, 62]);
    expect(colorVoices("white", "triads", "D")).toEqual([50, 54, 57]);
  });
  it("merges all nine stickers, includes the center, and emits only simultaneous harmony", () => {
    const cube = createSolvedCube();
    const center = getFaceCubies(cube, "front")[4];
    const motif = generateFaceHarmony(cube, "front", "triads", "C", { [stickerId(center, "front")]: 1 }, "two-eighths");
    expect(motif[0].voices?.[0]).toEqual([57, 60, 61, 64]);
    expect(motif.every((beat) => beat.voices?.every((voices) => JSON.stringify(voices) === JSON.stringify(motif[0].voices![0])))).toBe(true);
    const events = motifNoteEvents(motif);
    expect(motif).toHaveLength(1);
    expect(events).toHaveLength(2 * 4);
    expect(events.filter((event) => event.offset === 0).map((event) => event.midi)).toEqual([57, 60, 61, 64]);
    expect(Math.max(...events.map((event) => event.offset + event.duration))).toBe(1);
  });
  it("keeps an edited pitch attached to its physical sticker through a face change", () => {
    const cube = createSolvedCube();
    const cell = getFaceCubies(cube, "front")[0];
    const id = stickerId(cell, "front");
    const turned = applyMove(cube, faceTurn("up"));
    const moved = turned.find((item) => item.id === cell.id)!;
    const face = (["front", "back", "right", "left", "up", "down"] as FaceKey[]).find((face) => getFaceCubies(turned, face).includes(moved) && stickerId(moved, face) === id)!;
    expect(face).toBeDefined();
    const motif = generateFaceHarmony(turned, face, "scale", "C", { [id]: 6 }, "quarter");
    expect(motif[0].voices?.[0]).toContain(66);
  });
  it("exports every harmony voice in MIDI and simultaneous MusicXML chords", () => {
    const motif = generateFaceHarmony(createSolvedCube(), "up", "triads", "C", {}, "two-eighths");
    const midi = createMidiBytes(motif, 112, 0.7, "Instant synth · Tone.js");
    expect(Array.from(midi).filter((byte) => byte === 0x90)).toHaveLength(2 * 3);
    const xml = createMusicXml(motif, 112, "C");
    expect(xml.match(/<chord\/>/g)).toHaveLength(2 * 2);
    expect(xml.match(/<note>/g)).toHaveLength(2 * 3);
    expect(xml.match(/<measure /g)).toHaveLength(1);
    expect(xml).not.toContain("<harmony>");
  });
  it("plays one complete chosen pattern and voices it as blocks, broken chords, or ordered arpeggios", () => {
    for (const rhythm of ["quarter", "two-eighths", "dotted-front", "syncopation", "four-sixteenths", "triplet"] as const) {
      for (const voicing of ["block", "beat-block", "broken", "arpeggio-up", "arpeggio-down"] as const) {
        const motif = generateFaceHarmony(createSolvedCube(), "up", "triads", "C", {}, rhythm, voicing);
        const events = motifNoteEvents(motif);
        expect(motif).toHaveLength(1);
        expect(Math.max(...events.map((event) => event.offset + event.duration))).toBeCloseTo(1);
        expect([...new Set(events.map((event) => event.midi))].sort((a, b) => a - b)).toEqual([48, 52, 55]);
        if (voicing.startsWith("arpeggio")) {
          expect(motif[0].voices!.every((voices) => voices.length === 1)).toBe(true);
          expect(events.slice(0, 3).map((event) => event.midi)).toEqual(voicing === "arpeggio-up" ? [48, 52, 55] : [55, 52, 48]);
        }
        if (voicing === "broken") {
          expect(events[0]).toMatchObject({ midi: 48, offset: 0 });
          expect(events[1].offset).toBeGreaterThan(0);
        }
        const xml = createMusicXml(motif, 112, "C");
        const divisions = Number(xml.match(/<divisions>(\d+)/)![1]);
        const durations = [...xml.matchAll(/<note>(?!<chord\/>)[\s\S]*?<duration>(\d+)/g)].map((match) => Number(match[1]));
        expect(durations.reduce((sum, duration) => sum + duration, 0)).toBe(divisions);
      }
    }
  });
});
