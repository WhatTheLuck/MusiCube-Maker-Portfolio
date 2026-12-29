import { describe, expect, it } from "vitest";
import { FOLLOW_MELODY_TIMBRE, TIMBRE_OPTIONS } from "./audio";
import { PROGRESSIONS } from "./music";
import { progressionLabel, textFor, timbreLabel } from "./i18n";

describe("interface localization", () => {
  it("returns English by default and resolves Chinese translations", () => {
    expect(textFor("en", "Play motif")).toBe("Play motif");
    expect(textFor("zh", "Play motif")).not.toBe("Play motif");
    expect(textFor("zh", "BEAT {count}", { count: 3 })).toContain("3");
  });

  it("provides an English label for every progression", () => {
    for (const progression of Object.keys(PROGRESSIONS) as Array<keyof typeof PROGRESSIONS>) {
      expect(progressionLabel(progression, "en")).toBe(progression);
      expect(progressionLabel(progression, "zh")).toBeTruthy();
    }
  });

  it("provides an English label for every timbre choice", () => {
    for (const timbre of [FOLLOW_MELODY_TIMBRE, ...TIMBRE_OPTIONS]) {
      expect(timbreLabel(timbre, "en")).toBe(timbre);
      expect(timbreLabel(timbre, "zh")).toBeTruthy();
    }
  });
});
