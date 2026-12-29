import { eventsForBeat } from "./music";
import type { ChordQuality, MotifBeat, RhythmKind } from "./types";
import type { Timbre } from "./audio";

const PPQ = 480;
const PROGRAMS: Record<Timbre, number> = {
  "Instant synth · Tone.js": 80,
  "Piano · Splendid Grand": 0,
  "Violin · MusyngKite": 40,
  "Nylon guitar · MusyngKite": 24,
  "Choir · MusyngKite": 52,
  "Electric piano · MusyngKite": 4,
  "Celesta · MusyngKite": 8,
  "Synth pad · MusyngKite": 90,
  "Tubular bells · MusyngKite": 14,
};

function variableLength(value: number) {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  while ((value >>= 7)) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function uint32(value: number) {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function textMeta(type: number, value: string) {
  const bytes = Array.from(new TextEncoder().encode(value));
  return [0xff, type, ...variableLength(bytes.length), ...bytes];
}

export function createMidiBytes(motif: MotifBeat[], bpm: number, velocity: number, timbre: Timbre) {
  const events: Array<{ tick: number; order: number; bytes: number[] }> = [];
  const microseconds = Math.round(60_000_000 / bpm);
  events.push({ tick: 0, order: 0, bytes: textMeta(0x03, motif.some((beat) => beat.voices) ? "MusiCube face harmony" : "MusiCube 8-beat motif") });
  events.push({
    tick: 0,
    order: 1,
    bytes: [0xff, 0x51, 0x03, (microseconds >>> 16) & 0xff, (microseconds >>> 8) & 0xff, microseconds & 0xff],
  });
  events.push({ tick: 0, order: 2, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] });
  events.push({ tick: 0, order: 3, bytes: [0xc0, PROGRAMS[timbre]] });

  motif.forEach((beat, beatIndex) => {
    events.push({ tick: beatIndex * PPQ, order: 4, bytes: textMeta(0x06, beat.voices ? beat.notes.join(" ") : `${beat.chord.root}${beat.chord.quality}`) });
    eventsForBeat(beat).forEach((event, eventIndex) => {
      const startTick = Math.round((beatIndex + event.offset) * PPQ);
      const endTick = Math.round((beatIndex + event.offset + event.duration) * PPQ);
      for (const note of beat.voices?.[eventIndex] ?? [beat.midis[eventIndex]]) {
        events.push({ tick: startTick, order: 6, bytes: [0x90, note, Math.round(velocity * 127)] });
        events.push({ tick: endTick, order: 5, bytes: [0x80, note, 0] });
      }
    });
  });

  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const track: number[] = [];
  let previousTick = 0;
  events.forEach((event) => {
    track.push(...variableLength(event.tick - previousTick), ...event.bytes);
    previousTick = event.tick;
  });
  track.push(...variableLength(Math.max(0, motif.length * PPQ - previousTick)), 0xff, 0x2f, 0x00);
  return new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
    0x00, 0x00, 0x00, 0x01, (PPQ >>> 8) & 0xff, PPQ & 0xff,
    0x4d, 0x54, 0x72, 0x6b, ...uint32(track.length), ...track,
  ]);
}

// 120 is divisible by 3, 4, 5 and 6, so all face tuplets have exact durations.
const MUSICXML_DIVISIONS = 120;
const FIFTHS_BY_KEY: Record<string, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7,
  "G#": 8, "D#": 9, "A#": 10,
};
const MUSICXML_KINDS: Record<ChordQuality, { value: string; text: string }> = {
  maj: { value: "major", text: "maj" },
  min: { value: "minor", text: "min" },
};

function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  })[character]!);
}

function midiPitch(midi: number) {
  const pitchClass = midi % 12;
  const steps = ["C", "C", "D", "D", "E", "F", "F", "G", "G", "A", "A", "B"];
  const alter = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0][pitchClass];
  return { step: steps[pitchClass], alter, octave: Math.floor(midi / 12) - 1 };
}

function noteType(duration: number, rhythm: RhythmKind) {
  if (rhythm === "triplet") return { type: "eighth", dot: false, tuplet: [3, 2] as const };
  if (rhythm === "quintuplet") return { type: "16th", dot: false, tuplet: [5, 4] as const };
  if (rhythm === "sextuplet") return { type: "16th", dot: false, tuplet: [6, 4] as const };
  if (duration >= 0.99) return { type: "quarter", dot: false, tuplet: null };
  if (duration >= 0.74) return { type: "eighth", dot: true, tuplet: null };
  if (duration >= 0.49) return { type: "eighth", dot: false, tuplet: null };
  return { type: "16th", dot: false, tuplet: null };
}

function harmonyXml(beat: MotifBeat) {
  const root = beat.chord.root;
  const kind = MUSICXML_KINDS[beat.chord.quality];
  return `<harmony>
        <root><root-step>${root[0]}</root-step>${root.includes("#") ? "<root-alter>1</root-alter>" : ""}</root>
        <kind text="${kind.text}">${kind.value}</kind>
      </harmony>`;
}

function fraction(value: number) {
  for (let denominator = 1; denominator <= 4096; denominator++) {
    const numerator = Math.round(value * denominator);
    if (Math.abs(numerator / denominator - value) < 1e-9) return [numerator, denominator];
  }
  throw new Error("Unsupported rhythmic fraction");
}

function explicitNoteType(duration: number) {
  const standard = [[1, "quarter"], [.5, "eighth"], [.25, "16th"], [.125, "32nd"], [.0625, "64th"]] as const;
  for (const [length, type] of standard) {
    if (Math.abs(duration - length) < 1e-9) return { type, dot: false, tuplet: null };
    if (Math.abs(duration - length * 1.5) < 1e-9) return { type, dot: true, tuplet: null };
  }
  const [length, type] = standard.find(([length]) => length <= duration) ?? standard.at(-1)!;
  const [normal, actual] = fraction(duration / length);
  return { type, dot: false, tuplet: [actual, normal] };
}

function beatNotesXml(beat: MotifBeat, divisions: number) {
  const events = eventsForBeat(beat);
  return events.map((event, eventIndex) => {
    return (beat.voices?.[eventIndex] ?? [beat.midis[eventIndex]]).map((midi, voiceIndex) => {
      const pitch = midiPitch(midi);
      const notation = beat.rhythmEvents ? explicitNoteType(event.duration) : noteType(event.duration, beat.rhythm);
      const beam = events.length > 1
        ? `<beam number="1">${eventIndex === 0 ? "begin" : eventIndex === events.length - 1 ? "end" : "continue"}</beam>`
        : "";
      const short = event.duration <= 0.25;
      const prevShort = events[eventIndex - 1]?.duration <= 0.25;
      const nextShort = events[eventIndex + 1]?.duration <= 0.25;
      const secondBeam = short
        ? `<beam number="2">${prevShort ? nextShort ? "continue" : "end" : nextShort ? "begin" : eventIndex === events.length - 1 ? "backward hook" : "forward hook"}</beam>`
        : "";
      const tupletNotation = notation.tuplet && (eventIndex === 0 || eventIndex === events.length - 1)
        ? `<notations><tuplet type="${eventIndex === 0 ? "start" : "stop"}"/></notations>`
        : "";
      return `<note>${voiceIndex > 0 ? "<chord/>" : ""}
          <pitch><step>${pitch.step}</step>${pitch.alter ? `<alter>${pitch.alter}</alter>` : ""}<octave>${pitch.octave}</octave></pitch>
          <duration>${Math.round(event.duration * divisions)}</duration>
          <voice>1</voice><type>${notation.type}</type>${notation.dot ? "<dot/>" : ""}
          ${notation.tuplet ? `<time-modification><actual-notes>${notation.tuplet[0]}</actual-notes><normal-notes>${notation.tuplet[1]}</normal-notes></time-modification>` : ""}
          ${voiceIndex === 0 ? `${beam}${secondBeam}${tupletNotation}` : ""}
        </note>`;
    }).join("\n      ");
  }).join("\n      ");
}

export function createMusicXml(motif: MotifBeat[], bpm: number, keyName: string) {
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
  const divisions = motif.flatMap(eventsForBeat).reduce((value, event) => {
    const denominator = fraction(event.duration)[1];
    return value * denominator / gcd(value, denominator);
  }, MUSICXML_DIVISIONS);
  const measureCount = Math.max(1, Math.ceil(motif.length / 4));
  const measures = Array.from({ length: measureCount }, (_, measureIndex) => {
    const measureBeats = motif.slice(measureIndex * 4, measureIndex * 4 + 4);
    const attributes = measureIndex === 0 ? `<attributes>
      <divisions>${divisions}</divisions>
      <key><fifths>${FIFTHS_BY_KEY[keyName] ?? 0}</fifths></key>
      <time><beats>4</beats><beat-type>4</beat-type></time>
      <clef><sign>G</sign><line>2</line></clef>
    </attributes>
    <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>` : "";
    const content = measureBeats.map((beat) => `${beat.voices ? "" : harmonyXml(beat)}\n      ${beatNotesXml(beat, divisions)}`).join("\n      ");
    const finalBarline = measureIndex === measureCount - 1 ? "<barline location=\"right\"><bar-style>light-heavy</bar-style></barline>" : "";
    return `<measure number="${measureIndex + 1}"${measureBeats.length < 4 ? ' implicit="yes"' : ""}>
    ${attributes}
      ${content}
      ${finalBarline}
    </measure>`;
  }).join("\n    ");

  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>${motif.some((beat) => beat.voices) ? "MusiCube Face Harmony" : "MusiCube Eight-Beat Motif"}</work-title></work>
  <identification><creator type="software">MusiCube</creator><encoding><software>MusiCube</software></encoding></identification>
  <part-list><score-part id="P1"><part-name>${escapeXml("MusiCube Motif")}</part-name></score-part></part-list>
  <part id="P1">
    ${measures}
  </part>
</score-partwise>`;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadMidi(motif: MotifBeat[], bpm: number, velocity: number, timbre: Timbre, filename: string) {
  download(new Blob([createMidiBytes(motif, bpm, velocity, timbre)], { type: "audio/midi" }), `${filename}.mid`);
}

export function downloadMusicXml(motif: MotifBeat[], bpm: number, keyName: string, filename: string) {
  download(
    new Blob([createMusicXml(motif, bpm, keyName)], { type: "application/vnd.recordare.musicxml+xml;charset=utf-8" }),
    `${filename}.musicxml`,
  );
}
