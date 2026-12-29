import { motifNoteEvents } from "./faceHarmony";
import { useCallback, useEffect, useRef, useState } from "react";
import * as Tone from "tone";
import {
  CacheStorage as SmplrCacheStorage,
  renderOffline,
  SampleLoader,
  Scheduler,
  Soundfont,
  SplendidGrandPiano,
  type Smplr,
} from "smplr";
import { createHarmonyEvents, type HarmonyRhythm } from "./harmony";
import { type ChordBeatLength } from "./music";
import type { MotifBeat } from "./types";

export const TONE_FALLBACK = "Instant synth · Tone.js" as const;
export const FOLLOW_MELODY_TIMBRE = "Use melody timbre" as const;

export type SampleTimbre =
  | "Piano · Splendid Grand"
  | "Violin · MusyngKite"
  | "Nylon guitar · MusyngKite"
  | "Choir · MusyngKite"
  | "Electric piano · MusyngKite"
  | "Celesta · MusyngKite"
  | "Synth pad · MusyngKite"
  | "Tubular bells · MusyngKite";

export type Timbre = typeof TONE_FALLBACK | SampleTimbre;
export type HarmonyTimbre = Timbre | typeof FOLLOW_MELODY_TIMBRE;

export interface HarmonyPlaybackOptions {
  enabled: boolean;
  timbre: HarmonyTimbre;
  volume: number;
  rhythm: HarmonyRhythm;
  chordBeatLength: ChordBeatLength;
}

interface ScheduledNote {
  midi: number;
  offset: number;
  duration: number;
}

interface PlaybackChannel {
  timbre: Timbre;
  volume: number;
  notes: ScheduledNote[];
}

export const SAMPLE_TIMBRE_OPTIONS: SampleTimbre[] = [
  "Piano · Splendid Grand",
  "Electric piano · MusyngKite",
  "Violin · MusyngKite",
  "Nylon guitar · MusyngKite",
  "Choir · MusyngKite",
  "Celesta · MusyngKite",
  "Synth pad · MusyngKite",
  "Tubular bells · MusyngKite",
];

export const TIMBRE_OPTIONS: Timbre[] = [TONE_FALLBACK, ...SAMPLE_TIMBRE_OPTIONS];

const SOUNDFONT_INSTRUMENTS: Record<Exclude<SampleTimbre, "Piano · Splendid Grand">, string> = {
  "Violin · MusyngKite": "violin",
  "Nylon guitar · MusyngKite": "acoustic_guitar_nylon",
  "Choir · MusyngKite": "choir_aahs",
  "Electric piano · MusyngKite": "electric_piano_1",
  "Celesta · MusyngKite": "celesta",
  "Synth pad · MusyngKite": "pad_3_polysynth",
  "Tubular bells · MusyngKite": "tubular_bells",
};

function isSampleTimbre(timbre: Timbre): timbre is SampleTimbre {
  return timbre !== TONE_FALLBACK;
}

function createInstrument(
  audioContext: BaseAudioContext,
  timbre: SampleTimbre,
  sampleLoader: ReturnType<typeof SampleLoader>,
  onLoadProgress?: ({ loaded, total }: { loaded: number; total: number }) => void,
  scheduler?: ReturnType<typeof Scheduler>,
) {
  return timbre === "Piano · Splendid Grand"
    ? SplendidGrandPiano(audioContext, {
      loader: sampleLoader,
      scheduler,
      decayTime: 0.85,
      volume: 100,
      onLoadProgress,
    })
    : Soundfont(audioContext, {
      loader: sampleLoader,
      scheduler,
      kit: "MusyngKite",
      instrument: SOUNDFONT_INSTRUMENTS[timbre],
      loadLoopData: timbre === "Violin · MusyngKite" || timbre === "Choir · MusyngKite",
      volume: 100,
      onLoadProgress,
    });
}

export type SampleAvailability = "queued" | "loading" | "ready" | "error";
export type AudioSampleStatus = "idle" | "loading" | "ready" | "error";

const INITIAL_AVAILABILITY = Object.fromEntries(
  SAMPLE_TIMBRE_OPTIONS.map((name) => [name, "queued"]),
) as Record<SampleTimbre, SampleAvailability>;

function createToneSynth(maxPolyphony = 24) {
  return new Tone.PolySynth({
    maxPolyphony,
    voice: Tone.Synth,
    options: {
      oscillator: { type: "triangle8" },
      envelope: { attack: 0.012, decay: 0.18, sustain: 0.42, release: 0.22 },
    },
  }).toDestination();
}

function melodyNotes(motif: MotifBeat[]): ScheduledNote[] {
  return motifNoteEvents(motif);
}

function playbackChannels(
  motif: MotifBeat[],
  melodyTimbre: Timbre,
  melodyVolume: number,
  harmony: HarmonyPlaybackOptions,
): PlaybackChannel[] {
  const channels: PlaybackChannel[] = [{
    timbre: melodyTimbre,
    volume: melodyVolume / Math.sqrt(Math.max(1, ...motif.map((beat) => beat.voices?.[0]?.length ?? 1))),
    notes: melodyNotes(motif),
  }];
  if (harmony.enabled && !motif.some((beat) => beat.voices)) {
    channels.push({
      timbre: harmony.timbre === FOLLOW_MELODY_TIMBRE ? melodyTimbre : harmony.timbre,
      volume: harmony.volume,
      notes: createHarmonyEvents(motif, harmony.chordBeatLength, harmony.rhythm),
    });
  }
  return channels;
}

function scheduleOfflineOscillators(
  context: OfflineAudioContext,
  notes: ScheduledNote[],
  quarter: number,
  volume: number,
) {
  const channel = context.createGain();
  channel.gain.value = 0.28;
  channel.connect(context.destination);
  notes.forEach((note) => {
    const start = 0.08 + note.offset * quarter;
    const end = start + note.duration * quarter;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.value = 440 * 2 ** ((note.midi - 69) / 12);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.008, volume * 0.42), start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.18);
    oscillator.connect(gain).connect(channel);
    oscillator.start(start);
    oscillator.stop(end + 0.2);
  });
}

export function useAudioEngine() {
  const context = useRef<AudioContext | null>(null);
  const loader = useRef<ReturnType<typeof SampleLoader> | null>(null);
  const instruments = useRef(new Map<SampleTimbre, Smplr>());
  const instrumentPromises = useRef(new Map<SampleTimbre, Promise<Smplr>>());
  const toneSynths = useRef<Tone.PolySynth[]>([]);
  const timers = useRef<number[]>([]);
  const voiceStops = useRef<Array<() => void>>([]);
  const completion = useRef<(() => void) | null>(null);
  const playbackGeneration = useRef(0);
  const preloadGeneration = useRef(0);
  const [sampleStatus, setSampleStatus] = useState<AudioSampleStatus>("idle");
  const [sampleProgress, setSampleProgress] = useState({ loaded: 0, total: 0 });
  const [sampleAvailability, setSampleAvailability] = useState(INITIAL_AVAILABILITY);
  const [loadingTimbre, setLoadingTimbre] = useState<SampleTimbre | null>(null);
  const [loadedSampleCount, setLoadedSampleCount] = useState(0);

  const stop = useCallback(() => {
    playbackGeneration.current += 1;
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
    voiceStops.current.forEach((stopVoice) => stopVoice());
    voiceStops.current = [];
    instruments.current.forEach((instrument) => instrument.stop());
    toneSynths.current.forEach((synth) => {
      synth.releaseAll();
      synth.dispose();
    });
    toneSynths.current = [];
    completion.current?.();
    completion.current = null;
  }, []);

  const getContextAndLoader = useCallback(() => {
    if (!context.current) {
      context.current = new AudioContext({ latencyHint: "interactive" });
      let storage;
      try {
        storage = typeof caches === "undefined" ? undefined : SmplrCacheStorage("musicube-samples-v2");
      } catch {
        storage = undefined;
      }
      loader.current = SampleLoader(context.current, storage ? { storage } : undefined);
    }
    return { audioContext: context.current, sampleLoader: loader.current! };
  }, []);

  useEffect(() => {
    let unlocked = false;
    const unlockAudio = () => {
      if (unlocked) return;
      unlocked = true;
      const { audioContext } = getContextAndLoader();
      void audioContext.resume();
      void Tone.start();
      window.removeEventListener("pointerdown", unlockAudio, true);
      window.removeEventListener("keydown", unlockAudio, true);
    };
    window.addEventListener("pointerdown", unlockAudio, true);
    window.addEventListener("keydown", unlockAudio, true);
    return () => {
      window.removeEventListener("pointerdown", unlockAudio, true);
      window.removeEventListener("keydown", unlockAudio, true);
    };
  }, [getContextAndLoader]);

  useEffect(() => {
    const generation = ++preloadGeneration.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        const { audioContext, sampleLoader } = getContextAndLoader();
        let readyCount = 0;
        let errorCount = 0;
        setSampleStatus("loading");
        for (const nextTimbre of SAMPLE_TIMBRE_OPTIONS) {
          if (generation !== preloadGeneration.current) return;
          setLoadingTimbre(nextTimbre);
          setSampleProgress({ loaded: 0, total: 0 });
          setSampleAvailability((current) => ({ ...current, [nextTimbre]: "loading" }));
          const preloaded = createInstrument(audioContext, nextTimbre, sampleLoader, setSampleProgress);
          try {
            await preloaded.ready;
            if (generation !== preloadGeneration.current) {
              preloaded.dispose();
              return;
            }
            readyCount += 1;
            setLoadedSampleCount(readyCount);
            setSampleAvailability((current) => ({ ...current, [nextTimbre]: "ready" }));
          } catch {
            errorCount += 1;
            setSampleAvailability((current) => ({ ...current, [nextTimbre]: "error" }));
          } finally {
            preloaded.dispose();
          }
        }
        setLoadingTimbre(null);
        setSampleProgress({ loaded: 0, total: 0 });
        setSampleStatus(readyCount > 0 ? "ready" : errorCount > 0 ? "error" : "idle");
      })();
    }, 1200);
    return () => {
      window.clearTimeout(timer);
      preloadGeneration.current += 1;
    };
  }, [getContextAndLoader]);

  const ensureInstrument = useCallback(async (sampleTimbre: SampleTimbre) => {
    const ready = instruments.current.get(sampleTimbre);
    if (ready) return ready;
    const loading = instrumentPromises.current.get(sampleTimbre);
    if (loading) return loading;
    const { audioContext, sampleLoader } = getContextAndLoader();
    const nextInstrument = createInstrument(audioContext, sampleTimbre, sampleLoader);
    const promise = nextInstrument.ready.then(() => {
      instruments.current.set(sampleTimbre, nextInstrument);
      instrumentPromises.current.delete(sampleTimbre);
      return nextInstrument;
    }).catch((error) => {
      nextInstrument.dispose();
      instrumentPromises.current.delete(sampleTimbre);
      throw error;
    });
    instrumentPromises.current.set(sampleTimbre, promise);
    return promise;
  }, [getContextAndLoader]);

  useEffect(() => () => {
    preloadGeneration.current += 1;
    stop();
    instruments.current.forEach((instrument) => instrument.dispose());
    instruments.current.clear();
    instrumentPromises.current.clear();
    void context.current?.close();
    context.current = null;
    loader.current = null;
  }, [stop]);

  const finishPlayback = useCallback((motifLength: number, quarter: number, onEnd: () => void) => (
    new Promise<void>((resolve) => {
      completion.current = resolve;
      timers.current.push(window.setTimeout(() => {
        completion.current = null;
        onEnd();
        timers.current = [];
        voiceStops.current = [];
        resolve();
      }, (0.12 + motifLength * quarter) * 1000));
    })
  ), []);

  const play = useCallback(async (
    motif: MotifBeat[],
    bpm: number,
    melodyVolume: number,
    melodyTimbre: Timbre,
    harmony: HarmonyPlaybackOptions,
    onBeat: (index: number) => void,
    onEnd: () => void,
  ) => {
    stop();
    const generation = playbackGeneration.current;
    const quarter = 60 / bpm;
    const channels = playbackChannels(motif, melodyTimbre, melodyVolume, harmony);
    const sampleTimbres = [...new Set(channels.map((channel) => channel.timbre).filter(isSampleTimbre))];
    const usesTone = channels.some((channel) => !isSampleTimbre(channel.timbre));
    const { audioContext } = getContextAndLoader();

    await Promise.all([
      audioContext.resume(),
      usesTone ? Tone.start() : Promise.resolve(),
      ...sampleTimbres.map(ensureInstrument),
    ]);
    if (generation !== playbackGeneration.current) return;

    const audioStart = audioContext.currentTime + 0.08;
    const toneStart = Tone.now() + 0.08;
    channels.forEach((channel) => {
      if (isSampleTimbre(channel.timbre)) {
        const instrument = instruments.current.get(channel.timbre);
        if (!instrument) return;
        const midiVelocity = Math.round(channel.volume * 127);
        channel.notes.forEach((note) => {
          voiceStops.current.push(instrument.start({
            note: note.midi,
            velocity: midiVelocity,
            time: audioStart + note.offset * quarter,
            duration: note.duration * quarter,
            ampRelease: 0.16,
          }));
        });
      } else {
        const voiceCount = Math.max(1, ...motif.map((beat) => beat.voices?.[0]?.length ?? 1));
        const synth = createToneSynth(Math.max(24, voiceCount * 4));
        toneSynths.current.push(synth);
        channel.notes.forEach((note) => {
          synth.triggerAttackRelease(
            Tone.Frequency(note.midi, "midi").toFrequency(),
            Math.max(0.04, note.duration * quarter),
            toneStart + note.offset * quarter,
            channel.volume,
          );
        });
      }
    });

    motif.forEach((_, beatIndex) => {
      timers.current.push(window.setTimeout(() => onBeat(beatIndex), (0.06 + beatIndex * quarter) * 1000));
    });
    await finishPlayback(motif.length, quarter, onEnd);
  }, [ensureInstrument, finishPlayback, getContextAndLoader, stop]);

  const exportWav = useCallback(async (
    motif: MotifBeat[],
    bpm: number,
    melodyVolume: number,
    melodyTimbre: Timbre,
    harmony: HarmonyPlaybackOptions,
    filename: string,
  ) => {
    const { sampleLoader } = getContextAndLoader();
    const quarter = 60 / bpm;
    const duration = motif.length * quarter + 2.5;
    const channels = playbackChannels(motif, melodyTimbre, melodyVolume, harmony);
    const result = await renderOffline(async (offlineContext) => {
      const offlineScheduler = Scheduler(offlineContext, {
        lookaheadMs: (duration + 1) * 1000,
        intervalMs: 50,
      });
      const offlineInstruments = new Map<SampleTimbre, Smplr>();
      const sampleTimbres = [...new Set(channels.map((channel) => channel.timbre).filter(isSampleTimbre))];
      await Promise.all(sampleTimbres.map(async (sampleTimbre) => {
        const offlineInstrument = createInstrument(
          offlineContext,
          sampleTimbre,
          sampleLoader,
          undefined,
          offlineScheduler,
        );
        await offlineInstrument.ready;
        offlineInstruments.set(sampleTimbre, offlineInstrument);
      }));

      channels.forEach((channel) => {
        if (!isSampleTimbre(channel.timbre)) {
          scheduleOfflineOscillators(offlineContext, channel.notes, quarter, channel.volume);
          return;
        }
        const instrument = offlineInstruments.get(channel.timbre);
        if (!instrument) return;
        const midiVelocity = Math.round(channel.volume * 127);
        channel.notes.forEach((note) => {
          instrument.start({
            note: note.midi,
            velocity: midiVelocity,
            time: 0.08 + note.offset * quarter,
            duration: note.duration * quarter,
            ampRelease: 0.16,
          });
        });
      });
    }, { duration, sampleRate: 48_000, channels: 2 });
    result.downloadWav16(`${filename}.wav`);
  }, [getContextAndLoader]);

  return {
    play,
    stop,
    exportWav,
    sampleStatus,
    sampleProgress,
    sampleAvailability,
    loadingTimbre,
    loadedSampleCount,
  };
}
