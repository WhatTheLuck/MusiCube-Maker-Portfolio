import type { HarmonyTimbre } from "./audio";
import type { HarmonyRhythm } from "./harmony";
import type { ProgressionName } from "./music";
import type { CubeColor, FaceKey, RhythmKind } from "./types";

export type Language = "en" | "zh";
export type TranslationValues = Record<string, string | number>;

const CHINESE_TEXT: Record<string, string> = {
  "MusiCube · Twist the cube into music": "MusiCube · \u628a\u9b54\u65b9\u62e7\u6210\u97f3\u4e50",
  "MusiCube turns a playable 3D cube into an eight-beat musical motif.": "MusiCube \u5c06\u53ef\u64cd\u63a7\u7684\u4e09\u7ef4\u9b54\u65b9\u8f6c\u6362\u4e3a\u516b\u62cd\u97f3\u4e50\u52a8\u673a\u3002",
  "MusiCube home": "MusiCube \u9996\u9875",
  "Twist the cube into music": "\u628a\u9b54\u65b9\u62e7\u6210\u97f3\u4e50",
  "Switch to Chinese": "\u5207\u6362\u4e3a\u4e2d\u6587",
  "Switch to English": "\u5207\u6362\u4e3a\u82f1\u6587",
  "Chinese": "\u4e2d\u6587",
  "Awaiting input": "\u7b49\u5f85\u8f93\u5165",
  "The sampled timbre failed to load. Check your connection, then press play again.": "\u91c7\u6837\u97f3\u8272\u8f7d\u5165\u5931\u8d25\uff0c\u8bf7\u68c0\u67e5\u7f51\u7edc\u540e\u518d\u6b21\u70b9\u51fb\u64ad\u653e\u3002",
  "{move} · {count} solve steps calculated": "{move} · \u5df2\u8ba1\u7b97 {count} \u6b65",
  "Solve step {current}/{total}": "\u590d\u539f\u6b65\u9aa4 {current}/{total}",
  "Scrambling {current}/{total}": "\u6253\u4e71 {current}/{total}",
  "Scramble complete · {count} solve steps": "\u6253\u4e71\u5b8c\u6210 · \u590d\u539f\u5e8f\u5217 {count} \u6b65",
  "Auto-solve paused": "\u81ea\u52a8\u590d\u539f\u5df2\u6682\u505c",
  "Auto-solving {current}/{total}": "\u81ea\u52a8\u590d\u539f {current}/{total}",
  "Solve complete": "\u590d\u539f\u5b8c\u6210",
  "MIDI exported": "MIDI \u5df2\u5bfc\u51fa",
  "MusicXML score exported": "MusicXML \u4e50\u8c31\u5df2\u5bfc\u51fa",
  "Rendering WAV offline…": "\u6b63\u5728\u79bb\u7ebf\u6e32\u67d3 WAV…",
  "WAV audio exported": "WAV \u97f3\u9891\u5df2\u5bfc\u51fa",
  "WAV rendering failed. Check the sample connection and try again.": "WAV \u6e32\u67d3\u5931\u8d25\uff0c\u8bf7\u68c0\u67e5\u91c7\u6837\u7f51\u7edc\u540e\u91cd\u8bd5\u3002",
  "AUTO SOLVE": "\u81ea\u52a8\u590d\u539f",
  "SOLVE PAUSED": "\u590d\u539f\u5df2\u6682\u505c",
  "SCRAMBLING": "\u6b63\u5728\u6253\u4e71",
  "PLAYING": "\u6b63\u5728\u64ad\u653e",
  "READY": "\u5c31\u7eea",
  "First load {ready}/{total} · {loaded}/{loadTotal}": "\u9996\u6b21\u8f7d\u5165 {ready}/{total} · {loaded}/{loadTotal}",
  "First load {ready}/{total}": "\u9996\u6b21\u8f7d\u5165 {ready}/{total}",
  "{ready}/{total} ready": "{ready}/{total} \u5df2\u5c31\u7eea",
  "Load failed": "\u8f7d\u5165\u5931\u8d25",
  "Tone.js ready now": "Tone.js \u5373\u65f6\u53ef\u7528",
  "Previous solve step": "\u590d\u539f\u4e0a\u4e00\u6b65",
  "Next solve step": "\u590d\u539f\u4e0b\u4e00\u6b65",
  "Stop": "\u505c\u6b62",
  "Play motif": "\u64ad\u653e\u52a8\u673a",
  "Twist the cube, ": "\u626d\u8f6c\u9b54\u65b9\uff0c",
  "generate an eight-beat motif": "\u751f\u6210\u516b\u62cd\u52a8\u673a",
  "Drag a colored sticker to turn a layer; drag the empty stage to orbit the view.": "\u62d6\u52a8\u5f69\u8272\u65b9\u683c\u65cb\u8f6c\u5c42\uff0c\u62d6\u52a8\u821e\u53f0\u7a7a\u767d\u5904\u65cb\u8f6c\u89c6\u89d2\u3002",
  "Sticker drag: turn layer": "\u5f69\u683c\u62d6\u52a8\uff1a\u8f6c\u5c42",
  "Empty drag: orbit view": "\u7a7a\u767d\u62d6\u52a8\uff1a\u8f6c\u89c6\u89d2",
  "Primary face": "\u5f53\u524d\u4e3b\u9762",
  "Choose primary face": "\u9009\u62e9\u4e3b\u9762",
  "Previous": "\u4e0a\u4e00\u6b65",
  "Next": "\u4e0b\u4e00\u6b65",
  "Scramble": "\u4e00\u952e\u6253\u4e71",
  "Pause solve": "\u6682\u505c\u590d\u539f",
  "Resume solve": "\u7ee7\u7eed\u590d\u539f",
  "Auto-solve": "\u81ea\u52a8\u590d\u539f",
  "Color–rhythm mapping": "\u989c\u8272\u8282\u594f\u6620\u5c04",
  "Rhythm mapping mode": "\u8282\u594f\u6620\u5c04\u6a21\u5f0f",
  "Original rhythms": "\u539f\u6709\u8282\u594f",
  "Expanded rhythms": "\u6269\u5c55\u8282\u594f",
  "Keyboard turns": "\u952e\u76d8\u8f6c\u5c42",
  "Turn layer with {key}": "{key} \u952e\u8f6c\u5c42",
  "Eight-beat motif": "\u516b\u62cd\u52a8\u673a\u7a97\u53e3",
  "Read the {face} face left to right, top to bottom; skip the center.": "\u4ece{face}\u5de6\u5230\u53f3\u3001\u4ece\u4e0a\u5230\u4e0b\u8bfb\u53d6\uff0c\u4e2d\u5fc3\u5757\u4e0d\u53c2\u4e0e\u3002",
  "Export current eight-beat motif": "\u5bfc\u51fa\u5f53\u524d\u516b\u62cd\u52a8\u673a",
  "Export a standard MIDI file": "\u5bfc\u51fa\u6807\u51c6 MIDI \u6587\u4ef6",
  "Export a standard MusicXML 4.0 score": "\u5bfc\u51fa\u6807\u51c6 MusicXML 4.0 \u4e50\u8c31",
  "Render a WAV offline with the current melody and harmony settings": "\u7528\u5f53\u524d\u65cb\u5f8b\u4e0e\u548c\u58f0\u8bbe\u7f6e\u79bb\u7ebf\u6e32\u67d3 WAV",
  "Solve progress {current} of {total}": "\u590d\u539f\u8fdb\u5ea6 {current}\uff0c\u5171 {total} \u6b65",
  "SOLUTION": "\u590d\u539f\u8fdb\u5ea6",
  "Sound parameters": "\u58f0\u97f3\u53c2\u6570",
  "Parameter changes regenerate pitch": "\u53c2\u6570\u6539\u52a8\u91cd\u7b97\u97f3\u9ad8",
  "Chord progression": "\u548c\u5f26\u8fdb\u884c",
  "{count} chords": "{count} \u4f4d",
  "Chord duration": "\u548c\u5f26\u62cd\u957f",
  "{count} beats": "{count} \u62cd",
  "Beats per chord": "\u6bcf\u4e2a\u548c\u5f26\u6301\u7eed\u62cd\u6570",
  "1 beat / chord": "1 \u62cd / \u548c\u5f26",
  "2 beats / chord": "2 \u62cd / \u548c\u5f26",
  "4 beats / chord": "4 \u62cd / \u548c\u5f26",
  "Velocity": "\u529b\u5ea6",
  "Timbre": "\u97f3\u8272",
  "Melody timbre": "\u65cb\u5f8b\u97f3\u8272",
  " (first load)": "\uff08\u9996\u6b21\u8f7d\u5165\u4e2d\uff09",
  " (queued)": "\uff08\u7b49\u5f85\u8f7d\u5165\uff09",
  " (load failed)": "\uff08\u8f7d\u5165\u5931\u8d25\uff09",
  "Adjacent-note interval": "\u9010\u97f3\u7b26\u97f3\u7a0b\u5dee",
  "Min": "\u6700\u5c0f",
  "to": "\u81f3",
  "Max": "\u6700\u5927",
  "semitones": "\u534a\u97f3",
  "Harmony playback": "\u548c\u58f0\u64ad\u653e",
  "Follows progression and chord duration": "\u8ddf\u968f\u548c\u5f26\u8fdb\u884c\u4e0e\u62cd\u957f",
  "Harmony timbre": "\u548c\u58f0\u97f3\u8272",
  "Harmony volume": "\u548c\u58f0\u97f3\u91cf",
  "Harmony rhythm": "\u548c\u58f0\u8282\u594f",
  "MIDI window": "MIDI \u7a97\u53e3",
  "Each block shows pitch and true duration; adjacent notes prefer a {min}–{max} semitone range.": "\u6bcf\u4e2a\u97f3\u7b26\u5757\u7684\u4f4d\u7f6e\u8868\u793a\u97f3\u9ad8\uff0c\u957f\u5ea6\u5bf9\u5e94\u771f\u5b9e\u65f6\u503c\uff1b\u76f8\u90bb\u97f3\u7b26\u4f18\u5148\u9650\u5236\u5728 {min} \u81f3 {max} \u4e2a\u534a\u97f3\u3002",
  "MIDI piano roll for the current eight-beat motif": "\u5f53\u524d\u516b\u62cd\u52a8\u673a\u7684 MIDI \u94a2\u7434\u5377\u5e18",
  "BEAT {count}": "\u7b2c {count} \u62cd",
  "MOTIF READY": "\u52a8\u673a\u5c31\u7eea",
  "Tone.js is ready now. {timbre} needs a first-time load and will unlock when ready.": "Tone.js \u5df2\u53ef\u7acb\u5373\u64ad\u653e\uff1b{timbre}\u9996\u6b21\u8f7d\u5165\u9700\u8981\u7b49\u5f85\uff0c\u5b8c\u6210\u540e\u4f1a\u81ea\u52a8\u5f00\u653e\u9009\u62e9\u3002",
  "Tone.js is ready now; sampled timbres unlock after loading. Each completed turn auditions the current motif.": "Tone.js \u53ef\u7acb\u5373\u64ad\u653e\uff1b\u91c7\u6837\u97f3\u8272\u8f7d\u5165\u5b8c\u6210\u540e\u53ef\u76f4\u63a5\u9009\u62e9\u3002\u8f6c\u52a8\u7ed3\u675f\u4f1a\u81ea\u52a8\u8bd5\u542c\u5f53\u524d\u52a8\u673a\u3002",
  "Reroll pitches": "\u91cd\u65b0\u968f\u673a\u97f3\u9ad8",
  "Chord for beat {count}": "\u7b2c {count} \u62cd\u548c\u5f26",
  "Root": "\u6839\u97f3",
  "Root for beat {count}": "\u7b2c {count} \u62cd\u6839\u97f3",
  "Chord quality": "\u548c\u5f26\u6027\u8d28",
  "Chord quality for beat {count}": "\u7b2c {count} \u62cd\u548c\u5f26\u6027\u8d28",
};

export function textFor(language: Language, english: string, values: TranslationValues = {}) {
  const template = language === "zh" ? CHINESE_TEXT[english] ?? english : english;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));
}

export const FACE_LABELS_LOCALIZED: Record<Language, Record<FaceKey, string>> = {
  en: { front: "Front", right: "Right", up: "Top", back: "Back", left: "Left", down: "Bottom" },
  zh: {
    front: "\u524d\u9762", right: "\u53f3\u9762", up: "\u9876\u9762",
    back: "\u540e\u9762", left: "\u5de6\u9762", down: "\u5e95\u9762",
  },
};

export const COLOR_LABELS_LOCALIZED: Record<Language, Record<CubeColor, string>> = {
  en: {
    white: "Dotted rhythm", yellow: "Triplet", red: "Syncopation",
    orange: "Eighth + two 16ths", blue: "Two eighths", green: "Quarter note",
  },
  zh: {
    white: "\u9644\u70b9\u8282\u594f", yellow: "\u4e09\u8fde\u97f3", red: "\u5c0f\u5207\u5206",
    orange: "\u516b\u5206\uff0b\u53cc\u5341\u516d", blue: "\u53cc\u516b\u5206", green: "\u56db\u5206",
  },
};

export const COLOR_NAMES_LOCALIZED: Record<Language, Record<CubeColor, string>> = {
  en: { white: "White", yellow: "Yellow", red: "Red", orange: "Orange", blue: "Blue", green: "Green" },
  zh: { white: "白色", yellow: "黄色", red: "红色", orange: "橙色", blue: "蓝色", green: "绿色" },
};

export const RHYTHM_LABELS_LOCALIZED: Record<Language, Record<RhythmKind, string>> = {
  en: {
    "dotted-front": "Dotted front", "dotted-back": "Dotted back", triplet: "Triplet",
    syncopation: "Syncopation", "eighth-sixteenth": "Eighth then 16ths",
    "sixteenth-eighth": "16ths then eighth", "two-eighths": "Two eighths", quarter: "Quarter note",
    "four-sixteenths": "Four 16ths", quintuplet: "Quintuplet", sextuplet: "Sextuplet",
  },
  zh: {
    "dotted-front": "\u524d\u9644\u70b9", "dotted-back": "\u540e\u9644\u70b9", triplet: "\u4e09\u8fde\u97f3",
    syncopation: "\u5c0f\u5207\u5206", "eighth-sixteenth": "\u524d\u516b\u540e\u5341\u516d",
    "sixteenth-eighth": "\u524d\u5341\u516d\u540e\u516b", "two-eighths": "\u53cc\u516b\u5206", quarter: "\u56db\u5206",
    "four-sixteenths": "\u56db\u4e2a\u5341\u516d\u5206", quintuplet: "\u4e94\u8fde\u97f3", sextuplet: "\u516d\u8fde\u97f3",
  },
};

const PROGRESSION_LABELS_ZH: Record<ProgressionName, string> = {
  "Pop Loop · I V vi IV": "\u6d41\u884c\u5faa\u73af · I V vi IV",
  "Canon Eight-Chord · I V vi iii IV I IV V": "\u5361\u519c\u516b\u548c\u5f26 · I V vi iii IV I IV V",
  "Jazz Turnaround · ii V I vi": "\u7235\u58eb\u56de\u8f6c · ii V I vi",
  "Cinematic · vi IV I V": "\u7535\u5f71\u611f · vi IV I V",
  "Lyrical Motion · I iii IV V": "\u6292\u60c5\u63a8\u8fdb · I iii IV V",
  "Open Rock · I ♭VII IV I": "\u6447\u6eda\u5f00\u653e · I ♭VII IV I",
  "Natural Minor · i ♭VI ♭III ♭VII": "\u81ea\u7136\u5c0f\u8c03 · i ♭VI ♭III ♭VII",
  "Andalusian Cadence · i ♭VII ♭VI V": "\u5b89\u8fbe\u5362\u897f\u4e9a · i ♭VII ♭VI V",
  "Dorian Groove · i IV": "\u591a\u5229\u4e9a\u5f8b\u52a8 · i IV",
  "Jazz ii–V–I · ii V I": "\u7235\u58eb\u4e8c\u4e94\u4e00 · ii V I",
  "Rhythm Changes · I VI ii V": "\u7235\u58eb\u8282\u594f\u53d8\u5316 · I VI ii V",
  "City Pop · IV V iii vi": "\u57ce\u5e02\u6d41\u884c · IV V iii vi",
  "Neo Soul · I iii vi ii": "\u65b0\u7075\u9b42 · I iii vi ii",
  "Eight-Bar Blues · I IV I V": "\u5e03\u9c81\u65af\u516b\u62cd · I IV I V",
  "Floating Ambient · I V vi IV": "\u60ac\u6d6e\u6c1b\u56f4 · I V vi IV",
  "Gospel Return · I iii IV iv": "\u798f\u97f3\u56de\u5f52 · I iii IV iv",
  "Chromatic Mediant · I ♭III ♭VI V": "\u7535\u5f71\u534a\u97f3\u4e2d\u4ecb · I ♭III ♭VI V",
  "Eight-Step Pop · 45362511": "\u516b\u4f4d\u6d41\u884c · 45362511",
  "Eight-Step Classic · 15634125": "\u516b\u4f4d\u7ecf\u5178 · 15634125",
  "Eight-Step Warm · 64156425": "\u516b\u4f4d\u6e29\u6696 · 64156425",
  "Eight-Step Narrative · 16453625": "\u516b\u4f4d\u53d9\u4e8b · 16453625",
};

const TIMBRE_LABELS_ZH: Record<HarmonyTimbre, string> = {
  "Use melody timbre": "\u4f7f\u7528\u65cb\u5f8b\u97f3\u8272",
  "Instant synth · Tone.js": "\u5373\u65f6\u5408\u6210\u5668 · Tone.js",
  "Piano · Splendid Grand": "\u94a2\u7434 · Splendid Grand",
  "Violin · MusyngKite": "\u5c0f\u63d0\u7434 · MusyngKite",
  "Nylon guitar · MusyngKite": "\u5c3c\u9f99\u5409\u4ed6 · MusyngKite",
  "Choir · MusyngKite": "\u4eba\u58f0\u5408\u5531 · MusyngKite",
  "Electric piano · MusyngKite": "\u7535\u94a2\u7434 · MusyngKite",
  "Celesta · MusyngKite": "\u94a2\u7247\u7434 · MusyngKite",
  "Synth pad · MusyngKite": "\u6a21\u62df\u5408\u6210\u5668 · MusyngKite",
  "Tubular bells · MusyngKite": "\u7ba1\u949f · MusyngKite",
};

const HARMONY_RHYTHM_LABELS_ZH: Record<HarmonyRhythm, string> = {
  block: "\u67f1\u5f0f\u548c\u5f26",
  "beat-block": "\u6bcf\u62cd\u67f1\u5f0f",
  broken: "\u5206\u89e3\u548c\u5f26",
  "arpeggio-up": "\u4e0a\u884c\u7436\u97f3",
  "arpeggio-down": "\u4e0b\u884c\u7436\u97f3",
};

export function progressionLabel(name: ProgressionName, language: Language) {
  return language === "zh" ? PROGRESSION_LABELS_ZH[name] : name;
}

export function timbreLabel(timbre: HarmonyTimbre, language: Language) {
  return language === "zh" ? TIMBRE_LABELS_ZH[timbre] : timbre;
}

export function harmonyRhythmLabel(rhythm: HarmonyRhythm, englishLabel: string, language: Language) {
  return language === "zh" ? HARMONY_RHYTHM_LABELS_ZH[rhythm] : englishLabel;
}
