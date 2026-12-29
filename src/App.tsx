import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowsOutCardinal,
  CaretLeft,
  CaretRight,
  Cube,
  FileAudio,
  FileCode,
  HandSwipeLeft,
  MagicWand,
  Pause,
  PianoKeys,
  Play,
  Shuffle,
  SlidersHorizontal,
  SpeakerHigh,
  SpinnerGap,
  Stop,
  Translate,
  Waveform,
} from "@phosphor-icons/react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FOLLOW_MELODY_TIMBRE,
  SAMPLE_TIMBRE_OPTIONS,
  TIMBRE_OPTIONS,
  TONE_FALLBACK,
  useAudioEngine,
  type HarmonyPlaybackOptions,
  type HarmonyTimbre,
  type Timbre,
} from "./audio";
import {
  appendPathMove,
  CUBE_TURN_DURATION_MS,
  applyMove,
  buildSolution,
  createScramble,
  createSolvedCube,
  getFaceCubies,
  getStickerColor,
  invertMove,
  makeMove,
  readMotifFace,
  stickerId,
} from "./cube";
import {
  advanceProgressionCursor,
  chordsForProgression,
  COLOR_META,
  eventsForBeat,
  EXPANDED_COLOR_RHYTHMS,
  generateMotif,
  NOTE_NAMES,
  PROGRESSIONS,
  type ChordBeatLength,
  type ProgressionName,
} from "./music";
import { HARMONY_RHYTHM_OPTIONS, type HarmonyRhythm } from "./harmony";
import {
  COLOR_LABELS_LOCALIZED,
  COLOR_NAMES_LOCALIZED,
  FACE_LABELS_LOCALIZED,
  harmonyRhythmLabel,
  progressionLabel,
  RHYTHM_LABELS_LOCALIZED,
  textFor,
  timbreLabel,
  type Language,
  type TranslationValues,
} from "./i18n";
import type { ChordSpec, FaceKey, MotifBeat, Move, MoveAnimation, RhythmKind, RhythmMode } from "./types";
import { CubeStateGraph } from "./components/CubeStateGraph";
import { FaceHarmonyPanel } from "./components/FaceHarmonyPanel";
import { generateFaceHarmony, stickerVoices, type HarmonyPreset, type StickerPitches } from "./faceHarmony";
import type { CubieState } from "./types";
import { CubeScene } from "./components/CubeScene";
import { MotifCell } from "./components/MotifCell";
import { downloadMidi, downloadMusicXml } from "./export";
import "./components/state-space.css";

const StateSpacePage = lazy(() => import("./components/StateSpacePage"));

const DEFAULT_PROGRESSION: ProgressionName = "Pop Loop · I V vi IV";
const FACES = Object.keys(FACE_LABELS_LOCALIZED.en) as FaceKey[];
const wait = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));
const TURN_DURATION_MS = CUBE_TURN_DURATION_MS;
type AutoSolveState = "idle" | "playing" | "paused";
const KEYBOARD_TURNS: Record<string, Move> = {
  R: makeMove("x", 1, 1),
  L: makeMove("x", -1, -1),
  U: makeMove("y", 1, 1),
  D: makeMove("y", -1, -1),
  F: makeMove("z", 1, -1),
  B: makeMove("z", -1, 1),
};

function App() {
  const [page, setPage] = useState(() => window.location.hash === "#state-space" ? "state-space" : "instrument");
  useEffect(() => {
    const navigate = () => setPage(window.location.hash === "#state-space" ? "state-space" : "instrument");
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const initialCube = useMemo(() => createSolvedCube(), []);
  const [cubies, setCubies] = useState(initialCube);
  const cubiesRef = useRef(initialCube);
  const pathRef = useRef<Move[]>([]);
  const solutionRef = useRef<Move[]>([]);
  const solutionIndexRef = useRef(0);
  const [solutionMoves, setSolutionMoves] = useState<Move[]>([]);
  const [solutionIndex, setSolutionIndex] = useState(0);
  const [cubeRevision, setCubeRevision] = useState(0);
  const cubeRevisionRef = useRef(0);
  const [animation, setAnimation] = useState<MoveAnimation | null>(null);
  const [selectedFace, setSelectedFace] = useState<FaceKey>("front");
  const [musicMode, setMusicMode] = useState<"melody" | "harmony">("melody");
  const [harmonyPreset, setHarmonyPreset] = useState<HarmonyPreset>("triads");
  const [stickerPitches, setStickerPitches] = useState<StickerPitches>({});
  const [faceRhythm, setFaceRhythm] = useState<RhythmKind>("quarter");
  const [rhythmMode, setRhythmMode] = useState<RhythmMode>("expanded");
  const [language, setLanguage] = useState<Language>("en");
  const languageRef = useRef<Language>("en");
  const [lastMove, setLastMove] = useState("Awaiting input");
  const [bpm, setBpm] = useState(112);
  const [progression, setProgression] = useState<ProgressionName>(DEFAULT_PROGRESSION);
  const [chordBeatLength, setChordBeatLength] = useState<ChordBeatLength>(2);
  const [keyName, setKeyName] = useState("C");
  const [velocity, setVelocity] = useState(0.72);
  const [timbre, setTimbre] = useState<Timbre>(TONE_FALLBACK);
  const [harmonyEnabled, setHarmonyEnabled] = useState(true);
  const [harmonyTimbre, setHarmonyTimbre] = useState<HarmonyTimbre>(FOLLOW_MELODY_TIMBRE);
  const [harmonyVolume, setHarmonyVolume] = useState(0.42);
  const [harmonyRhythm, setHarmonyRhythm] = useState<HarmonyRhythm>("block");
  const [intervalRange, setIntervalRange] = useState<[number, number]>([0, 7]);
  const [chords, setChords] = useState<ChordSpec[]>(() => chordsForProgression(DEFAULT_PROGRESSION, "C"));
  const chordsRef = useRef(chords);
  const progressionRef = useRef<ProgressionName>(DEFAULT_PROGRESSION);
  const chordBeatLengthRef = useRef<ChordBeatLength>(2);
  const keyNameRef = useRef("C");
  const progressionCursorRef = useRef(0);
  const [motif, setMotif] = useState<MotifBeat[]>(() => generateMotif(
    readMotifFace(initialCube, "front"),
    chordsForProgression(DEFAULT_PROGRESSION, "C"),
    [0, 7],
  ));
  const [activeBeat, setActiveBeat] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoSolveState, setAutoSolveState] = useState<AutoSolveState>("idle");
  const [isScrambling, setIsScrambling] = useState(false);
  const [isTurning, setIsTurning] = useState(false);
  const [isStepPlaying, setIsStepPlaying] = useState(false);
  const [spaceTravel, setSpaceTravel] = useState<{ done: number; total: number } | null>(null);
  const spaceTravelLock = useRef(false);
  const [audioError, setAudioError] = useState("");
  const [isExportingAudio, setIsExportingAudio] = useState(false);
  const [exportNotice, setExportNotice] = useState("");
  const operationToken = useRef(0);
  useEffect(() => {
    if (page !== "state-space" && spaceTravelLock.current) operationToken.current += 1;
  }, [page]);
  const animationCounter = useRef(0);
  const pendingAudition = useRef<{ resolve: () => void } | null>(null);
  const auditionCounter = useRef(0);
  const {
    play,
    stop,
    exportWav,
    sampleStatus,
    sampleProgress,
    sampleAvailability,
    loadingTimbre,
    loadedSampleCount,
  } = useAudioEngine();
  const busy = autoSolveState === "playing" || isScrambling || isTurning || isStepPlaying;
  const l = (english: string, values?: TranslationValues) => textFor(language, english, values);

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    document.title = l("MusiCube · Twist the cube into music");
    document.querySelector('meta[name="description"]')?.setAttribute(
      "content",
      l("MusiCube turns a playable 3D cube into an eight-beat musical motif."),
    );
  }, [language]);

  const harmonyPlayback = useMemo<HarmonyPlaybackOptions>(() => ({
    enabled: harmonyEnabled,
    timbre: harmonyTimbre,
    volume: harmonyVolume,
    rhythm: harmonyRhythm,
    chordBeatLength,
  }), [chordBeatLength, harmonyEnabled, harmonyRhythm, harmonyTimbre, harmonyVolume]);

  const faceData = useMemo(() => readMotifFace(cubies, selectedFace), [cubies, selectedFace]);
  const faceSignature = faceData.map((cell) => `${cell.cubieId}:${cell.color}`).join("|");
  const chordSignature = chords.map((chord) => `${chord.root}${chord.quality}`).join("|");

  const buildSequence = useCallback((cube: CubieState[], nextChords: ChordSpec[], revision: number) => musicMode === "harmony"
    ? generateFaceHarmony(cube, selectedFace, harmonyPreset, keyName, stickerPitches, faceRhythm, harmonyRhythm)
    : generateMotif(readMotifFace(cube, selectedFace), nextChords, intervalRange, revision, rhythmMode),
  [musicMode, selectedFace, harmonyPreset, keyName, stickerPitches, faceRhythm, harmonyRhythm, intervalRange, rhythmMode]);

  const beginPlayback = useCallback(async (sequence: MotifBeat[]) => {
    const audition = ++auditionCounter.current;
    setAudioError("");
    setIsPlaying(true);
    try {
      await play(sequence, bpm, velocity, timbre, harmonyPlayback, setActiveBeat, () => undefined);
    } catch {
      setAudioError(textFor(
        languageRef.current,
        "The sampled timbre failed to load. Check your connection, then press play again.",
      ));
    } finally {
      if (auditionCounter.current === audition) {
        setActiveBeat(-1);
        setIsPlaying(false);
      }
    }
  }, [bpm, harmonyPlayback, play, timbre, velocity]);

  useEffect(() => {
    const nextMotif = buildSequence(cubies, chords, cubeRevision);
    setMotif(nextMotif);
    const pending = pendingAudition.current;
    if (pending) {
      pendingAudition.current = null;
      void beginPlayback(nextMotif).finally(pending.resolve);
    }
  }, [cubeRevision, faceSignature, chordSignature, intervalRange[0], intervalRange[1], rhythmMode, beginPlayback, buildSequence]);

  const replanSolution = useCallback((nextPath: Move[]) => {
    pathRef.current = nextPath;
    const nextSolution = buildSolution(nextPath);
    solutionRef.current = nextSolution;
    solutionIndexRef.current = 0;
    setSolutionMoves(nextSolution);
    setSolutionIndex(0);
    return nextSolution;
  }, []);

  const transitionCube = useCallback((nextCube: typeof initialCube, move: Move, audition: boolean) => {
    pendingAudition.current?.resolve();
    pendingAudition.current = null;
    const playbackFinished = audition
      ? new Promise<void>((resolve) => { pendingAudition.current = { resolve }; })
      : wait(TURN_DURATION_MS);
    cubiesRef.current = nextCube;
    setIsTurning(true);
    setAnimation({ id: ++animationCounter.current, move });
    setCubies(nextCube);
    progressionCursorRef.current = advanceProgressionCursor(
      progressionRef.current,
      chordBeatLengthRef.current,
      progressionCursorRef.current,
    );
    const nextChords = chordsForProgression(
      progressionRef.current,
      keyNameRef.current,
      chordBeatLengthRef.current,
      progressionCursorRef.current,
    );
    chordsRef.current = nextChords;
    setChords(nextChords);
    cubeRevisionRef.current += 1;
    setCubeRevision(cubeRevisionRef.current);
    window.setTimeout(() => setIsTurning(false), TURN_DURATION_MS);
    return playbackFinished;
  }, []);

  const navigateSpace = useCallback(async (moves: Move[], mode: "walk" | "jump", expectedCube: CubieState[]) => {
    if (cubiesRef.current !== expectedCube) throw new Error(languageRef.current === "zh" ? "魔方已改变，请重新选择目标。" : "The cube changed. Select your target again.");
    if (busy || spaceTravelLock.current || !moves.length) return;
    spaceTravelLock.current = true;
    const token = ++operationToken.current;
    setIsStepPlaying(true);
    setAutoSolveState("idle");
    pendingAudition.current?.resolve();
    pendingAudition.current = null;
    stop(); setIsPlaying(false); setActiveBeat(-1);
    setSpaceTravel({ done: 0, total: moves.length });
    try {
      if (mode === "walk") {
        for (let index = 0; index < moves.length && operationToken.current === token; index++) {
          const move = moves[index];
          replanSolution(appendPathMove(pathRef.current, move));
          await transitionCube(applyMove(cubiesRef.current, move), move, false);
          setSpaceTravel({ done: index + 1, total: moves.length });
        }
      } else {
        let nextCube = cubiesRef.current, nextPath = pathRef.current;
        for (const move of moves) {
          nextCube = applyMove(nextCube, move);
          nextPath = appendPathMove(nextPath, move);
          progressionCursorRef.current = advanceProgressionCursor(progressionRef.current, chordBeatLengthRef.current, progressionCursorRef.current);
        }
        const nextChords = chordsForProgression(progressionRef.current, keyNameRef.current, chordBeatLengthRef.current, progressionCursorRef.current);
        chordsRef.current = nextChords; setChords(nextChords);
        replanSolution(nextPath);
        cubiesRef.current = nextCube; setCubies(nextCube); setAnimation(null);
        setCubeRevision(++cubeRevisionRef.current);
      }
      setLastMove(languageRef.current === "zh" ? "状态空间已同步" : "State space synchronized");
    } finally {
      spaceTravelLock.current = false;
      setIsStepPlaying(false); setSpaceTravel(null);
    }
  }, [busy, replanSolution, stop, transitionCube]);

  const commitMove = useCallback((move: Move) => {
    if (busy) return;
    operationToken.current += 1;
    setAutoSolveState("idle");
    stop();
    setIsPlaying(false);
    setActiveBeat(-1);
    const nextCube = applyMove(cubiesRef.current, move);
    const nextPath = appendPathMove(pathRef.current, move);
    const nextSolution = replanSolution(nextPath);
    setLastMove(textFor(languageRef.current, "{move} · {count} solve steps calculated", {
      move: move.label,
      count: nextSolution.length,
    }));
    void transitionCube(nextCube, move, true);
  }, [busy, replanSolution, stop, transitionCube]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.repeat
        || event.isComposing
        || event.ctrlKey
        || event.altKey
        || event.metaKey
        || target instanceof HTMLInputElement
        || target instanceof HTMLSelectElement
        || target instanceof HTMLTextAreaElement
        || (target instanceof HTMLElement && target.isContentEditable)
      ) return;
      const move = KEYBOARD_TURNS[event.key.toUpperCase()];
      if (!move) return;
      event.preventDefault();
      commitMove(move);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [commitMove]);

  const stepBackward = useCallback(async () => {
    if (busy || solutionIndexRef.current === 0) return;
    operationToken.current += 1;
    setAutoSolveState("paused");
    setIsStepPlaying(true);
    stop();
    const previousIndex = solutionIndexRef.current - 1;
    const move = invertMove(solutionRef.current[previousIndex]);
    const nextCube = applyMove(cubiesRef.current, move);
    pathRef.current = appendPathMove(pathRef.current, move);
    solutionIndexRef.current = previousIndex;
    setSolutionIndex(previousIndex);
    setLastMove(textFor(languageRef.current, "Solve step {current}/{total}", {
      current: previousIndex,
      total: solutionRef.current.length,
    }));
    await transitionCube(nextCube, move, true);
    setIsStepPlaying(false);
  }, [busy, stop, transitionCube]);

  const stepForward = useCallback(async () => {
    if (busy || solutionIndexRef.current >= solutionRef.current.length) return;
    operationToken.current += 1;
    setAutoSolveState("paused");
    setIsStepPlaying(true);
    stop();
    const currentIndex = solutionIndexRef.current;
    const move = solutionRef.current[currentIndex];
    const nextCube = applyMove(cubiesRef.current, move);
    pathRef.current = appendPathMove(pathRef.current, move);
    solutionIndexRef.current = currentIndex + 1;
    setSolutionIndex(currentIndex + 1);
    setLastMove(textFor(languageRef.current, "Solve step {current}/{total}", {
      current: currentIndex + 1,
      total: solutionRef.current.length,
    }));
    await transitionCube(nextCube, move, true);
    setIsStepPlaying(false);
  }, [busy, stop, transitionCube]);

  const scramble = useCallback(async () => {
    if (busy) return;
    const token = ++operationToken.current;
    setIsScrambling(true);
    setAutoSolveState("idle");
    stop();
    setIsPlaying(false);
    setActiveBeat(-1);
    const moves = createScramble(16);
    let nextCube = cubiesRef.current;
    let nextPath = pathRef.current;
    for (let index = 0; index < moves.length; index += 1) {
      if (operationToken.current !== token) break;
      const move = moves[index];
      nextCube = applyMove(nextCube, move);
      nextPath = appendPathMove(nextPath, move);
      pathRef.current = nextPath;
      setLastMove(textFor(languageRef.current, "Scrambling {current}/{total}", {
        current: index + 1,
        total: moves.length,
      }));
      await transitionCube(nextCube, move, false);
    }
    if (operationToken.current === token) {
      const nextSolution = replanSolution(nextPath);
      const finalMotif = buildSequence(nextCube, chordsRef.current, cubeRevisionRef.current);
      setMotif(finalMotif);
      setLastMove(textFor(languageRef.current, "Scramble complete · {count} solve steps", {
        count: nextSolution.length,
      }));
      setIsScrambling(false);
      void beginPlayback(finalMotif);
    }
  }, [beginPlayback, buildSequence, busy, replanSolution, stop, transitionCube]);

  const toggleSolve = useCallback(async () => {
    if (autoSolveState === "playing") {
      operationToken.current += 1;
      pendingAudition.current?.resolve();
      pendingAudition.current = null;
      stop();
      setIsPlaying(false);
      setActiveBeat(-1);
      setAutoSolveState("paused");
      setLastMove(textFor(languageRef.current, "Auto-solve paused"));
      return;
    }
    if (isScrambling || isTurning || isStepPlaying || solutionIndexRef.current >= solutionRef.current.length) return;
    const token = ++operationToken.current;
    setAutoSolveState("playing");
    let nextCube = cubiesRef.current;
    let nextPath = pathRef.current;
    let index = solutionIndexRef.current;
    while (index < solutionRef.current.length && operationToken.current === token) {
      const move = solutionRef.current[index];
      nextCube = applyMove(nextCube, move);
      nextPath = appendPathMove(nextPath, move);
      pathRef.current = nextPath;
      index += 1;
      solutionIndexRef.current = index;
      setSolutionIndex(index);
      setLastMove(textFor(languageRef.current, "Auto-solving {current}/{total}", {
        current: index,
        total: solutionRef.current.length,
      }));
      await transitionCube(nextCube, move, true);
    }
    if (operationToken.current === token) {
      setLastMove(textFor(languageRef.current, "Solve complete"));
      setAutoSolveState("idle");
    }
  }, [autoSolveState, isScrambling, isStepPlaying, isTurning, stop, transitionCube]);

  const togglePlayback = () => {
    if (isPlaying) {
      stop();
      setIsPlaying(false);
      setActiveBeat(-1);
      return;
    }
    void beginPlayback(motif);
  };

  const chooseFace = (face: FaceKey) => {
    if (busy) return;
    if (face === selectedFace) return;
    stop();
    pendingAudition.current = { resolve: () => undefined };
    setSelectedFace(face);
  };

  const editStickerPitch = (id: string, pitch: number | undefined) => {
    if (busy) return;
    stop();
    pendingAudition.current = { resolve: () => undefined };
    setStickerPitches((current) => {
      const next = { ...current };
      if (pitch === undefined) delete next[id]; else next[id] = pitch;
      return next;
    });
  };
  const cycleStickerPitch = (cubie: CubieState, face: FaceKey) => {
    editStickerPitch(stickerId(cubie, face), (stickerVoices(cubie, face, harmonyPreset, keyName, stickerPitches)[0] + 1) % 12);
  };
  const stickerPitchLabel = (cubie: CubieState, face: FaceKey) => stickerVoices(cubie, face, harmonyPreset, keyName, stickerPitches).map((midi) => NOTE_NAMES[midi % 12]).join(" ");

  const chooseRhythmMode = (next: RhythmMode) => {
    if (next === rhythmMode) return;
    stop();
    setIsPlaying(false);
    setActiveBeat(-1);
    setRhythmMode(next);
  };

  const chooseProgression = (next: ProgressionName) => {
    progressionRef.current = next;
    progressionCursorRef.current = 0;
    setProgression(next);
    const nextChords = chordsForProgression(next, keyNameRef.current, chordBeatLengthRef.current);
    chordsRef.current = nextChords;
    setChords(nextChords);
  };

  const chooseKey = (next: string) => {
    keyNameRef.current = next;
    progressionCursorRef.current = 0;
    setKeyName(next);
    const nextChords = chordsForProgression(progressionRef.current, next, chordBeatLengthRef.current);
    chordsRef.current = nextChords;
    setChords(nextChords);
  };

  const chooseChordBeatLength = (next: ChordBeatLength) => {
    chordBeatLengthRef.current = next;
    progressionCursorRef.current = 0;
    setChordBeatLength(next);
    const nextChords = chordsForProgression(progressionRef.current, keyNameRef.current, next);
    chordsRef.current = nextChords;
    setChords(nextChords);
  };

  const updateChord = (index: number, chord: ChordSpec) => {
    setChords((current) => {
      const nextChords = current.map((item, itemIndex) => itemIndex === index ? chord : item);
      chordsRef.current = nextChords;
      return nextChords;
    });
  };

  const rerollMotif = () => {
    const nextMotif = buildSequence(cubies, chords, cubeRevisionRef.current);
    setMotif(nextMotif);
    void beginPlayback(nextMotif);
  };

  const toggleLanguage = () => {
    const nextLanguage = language === "zh" ? "en" : "zh";
    languageRef.current = nextLanguage;
    setLanguage(nextLanguage);
    setLastMove(textFor(nextLanguage, "Awaiting input"));
    setAudioError("");
    setExportNotice("");
  };

  const exportBaseName = `MusiCube-${keyName}-${bpm}bpm`;
  const exportMidiFile = () => {
    downloadMidi(motif, bpm, velocity, timbre, exportBaseName);
    setExportNotice(textFor(languageRef.current, "MIDI exported"));
  };
  const exportScoreFile = () => {
    downloadMusicXml(motif, bpm, keyName, exportBaseName);
    setExportNotice(textFor(languageRef.current, "MusicXML score exported"));
  };
  const exportAudioFile = async () => {
    if (isExportingAudio) return;
    setIsExportingAudio(true);
    setExportNotice(textFor(languageRef.current, "Rendering WAV offline…"));
    setAudioError("");
    try {
      await exportWav(motif, bpm, velocity, timbre, harmonyPlayback, exportBaseName);
      setExportNotice(textFor(languageRef.current, "WAV audio exported"));
    } catch {
      setAudioError(textFor(
        languageRef.current,
        "WAV rendering failed. Check the sample connection and try again.",
      ));
      setExportNotice("");
    } finally {
      setIsExportingAudio(false);
    }
  };

  const facePreview = getFaceCubies(cubies, selectedFace);
  const activeCubieId = activeBeat >= 0 ? motif[activeBeat]?.cubieId ?? null : null;
  const stateStatus = autoSolveState === "playing"
    ? l("AUTO SOLVE")
    : autoSolveState === "paused"
      ? l("SOLVE PAUSED")
      : isScrambling
        ? l("SCRAMBLING")
        : isPlaying
          ? l("PLAYING")
          : l("READY");
  const sampleStatusLabel = sampleStatus === "loading"
    ? sampleProgress.total > 0
      ? l("First load {ready}/{total} · {loaded}/{loadTotal}", {
        ready: loadedSampleCount,
        total: SAMPLE_TIMBRE_OPTIONS.length,
        loaded: sampleProgress.loaded,
        loadTotal: sampleProgress.total,
      })
      : l("First load {ready}/{total}", {
        ready: loadedSampleCount,
        total: SAMPLE_TIMBRE_OPTIONS.length,
      })
    : sampleStatus === "ready"
      ? l("{ready}/{total} ready", { ready: loadedSampleCount, total: SAMPLE_TIMBRE_OPTIONS.length })
      : sampleStatus === "error"
        ? l("Load failed")
        : l("Tone.js ready now");
  const midiEvents = useMemo(() => motif.flatMap((beat, beatIndex) =>
    eventsForBeat(beat).flatMap((event, eventIndex) => (beat.voices?.[eventIndex] ?? [beat.midis[eventIndex]]).map((midi, voiceIndex) => {
      return {
        beatIndex,
        eventIndex: `${eventIndex}-${voiceIndex}`,
        midi,
        note: beat.notes[eventIndex],
        color: beat.color,
        x: 58 + (beatIndex + event.offset) * 704 / Math.max(1, motif.length),
        y: 10 + (84 - midi) * 4,
        width: Math.max(5, event.duration * 704 / Math.max(1, motif.length) - 2),
      };
    })),
  ), [motif]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#instrument" aria-label={l("MusiCube home")}>
          <span className="brand-mark"><Cube weight="duotone" /></span>
          <span>
            <strong>MusiCube</strong>
            <small>{l("Twist the cube into music")}</small>
          </span>
        </a>
        <div className="top-status" aria-live="polite">
          <span className={`status-light${busy || isPlaying ? " is-live" : ""}`} />
          <span>{stateStatus}</span>
          <span className="status-divider" />
          <span className="tabular">{bpm} BPM</span>
          <span>{keyName}</span>
        </div>
        <div className="transport transport--top">
          <button
            className="language-toggle"
            onClick={toggleLanguage}
            aria-label={language === "en" ? l("Switch to Chinese") : l("Switch to English")}
            title={language === "en" ? l("Switch to Chinese") : l("Switch to English")}
          >
            <Translate weight="bold" />
            <span>{language === "zh" ? "EN" : l("Chinese")}</span>
          </button>
          <button className="icon-button" onClick={() => void stepBackward()} disabled={busy || solutionIndex === 0} aria-label={l("Previous solve step")} title={l("Previous solve step")}>
            <CaretLeft weight="bold" />
          </button>
          <button className="primary-button" onClick={togglePlayback} disabled={autoSolveState === "playing" || isScrambling || isStepPlaying}>
            {isPlaying ? <Stop weight="fill" /> : <Play weight="fill" />}
            {isPlaying ? l("Stop") : musicMode === "harmony" ? (language === "zh" ? "演奏和声" : "Play harmony") : l("Play motif")}
          </button>
          <button className="icon-button" onClick={() => void stepForward()} disabled={busy || solutionIndex >= solutionMoves.length} aria-label={l("Next solve step")} title={l("Next solve step")}>
            <CaretRight weight="bold" />
          </button>
        </div>
      </header>

      <nav className="page-navigation" aria-label={language === "zh" ? "页面导航" : "Page navigation"}>
        <a href="#instrument" aria-current={page === "instrument" ? "page" : undefined}>{language === "zh" ? "音乐工作台" : "Music workbench"}</a>
        <a href="#state-space" aria-current={page === "state-space" ? "page" : undefined}>{language === "zh" ? "三维状态空间" : "3D state space"}</a>
      </nav>
      {page === "state-space" ? <Suspense fallback={<p className="space-page">{language === "zh" ? "正在加载状态空间…" : "Loading state space…"}</p>}>
        <StateSpacePage cubies={cubies} history={pathRef.current} language={language} busy={busy} animation={animation} travel={spaceTravel} onNavigate={navigateSpace} onCancel={() => { operationToken.current += 1; }} onScramble={() => void scramble()} cubeView={
          <CubeScene cubies={cubies} animation={animation} rhythmRevision={cubeRevision} rhythmMode={rhythmMode}
            activeCubieId={activeCubieId} selectedFace={selectedFace} busy={busy} onTurn={commitMove} onSelectFace={chooseFace}
            onEditSticker={musicMode === "harmony" ? cycleStickerPitch : undefined}
            pitchLabel={musicMode === "harmony" ? stickerPitchLabel : undefined} />
        } />
      </Suspense> : <section className="workspace" id="instrument">
        <section className="cube-bay" aria-labelledby="cube-heading">
          <div className="section-heading cube-heading-row">
            <div>
              <h1 id="cube-heading">{musicMode === "harmony" ? (language === "zh" ? "转动魔方，组合你的和声" : "Twist the cube, combine your harmony") : <>{l("Twist the cube, ")}<span>{l("generate an eight-beat motif")}</span></>}</h1>
              <p hidden={musicMode === "harmony"}>{l("Drag a colored sticker to turn a layer; drag the empty stage to orbit the view.")}</p>
            </div>
            <div className="move-readout">
              <strong>{lastMove}</strong>
            </div>
          </div>

          <div className="music-mode-switch" role="group" aria-label={language === "zh" ? "演奏模式" : "Performance mode"}>
            <button aria-pressed={musicMode === "melody"} disabled={busy} onClick={() => { stop(); setMusicMode("melody"); }}>{language === "zh" ? "旋律与节奏" : "Melody & rhythm"}</button>
            <button aria-pressed={musicMode === "harmony"} disabled={busy} onClick={() => { stop(); setMusicMode("harmony"); }}>{language === "zh" ? "和声模式" : "Face harmony"}</button>
          </div>
          <div className="linked-cube-views">
          <CubeStateGraph cubies={cubies} animation={animation} selectedFace={selectedFace} activeCubieId={activeCubieId} busy={busy} language={language} onTurn={commitMove} onSelectFace={chooseFace} onEdit={musicMode === "harmony" ? cycleStickerPitch : undefined} pitchLabel={musicMode === "harmony" ? stickerPitchLabel : undefined} />
          <div className="cube-stage">
            <div className="stage-grid" aria-hidden="true" />
            <CubeScene
              cubies={cubies}
              animation={animation}
              rhythmRevision={cubeRevision}
              rhythmMode={rhythmMode}
              activeCubieId={activeCubieId}
              selectedFace={selectedFace}
              busy={busy}
              onTurn={commitMove}
              onSelectFace={chooseFace}
              onEditSticker={musicMode === "harmony" ? cycleStickerPitch : undefined}
              pitchLabel={musicMode === "harmony" ? stickerPitchLabel : undefined}
            />
            <div className="gesture-key" aria-hidden="true">
              <span><HandSwipeLeft /> {musicMode === "harmony" ? (language === "zh" ? "点击改音高 · 拖动转层" : "Click: cycle pitch · drag: turn layer") : l("Sticker drag: turn layer")}</span>
              <span><ArrowsOutCardinal /> {l("Empty drag: orbit view")}</span>
            </div>
            <div className="face-monitor">
              <div className="face-monitor__head">
                <span>{l("Primary face")}</span>
                <strong>{FACE_LABELS_LOCALIZED[language][selectedFace]}</strong>
              </div>
              <div className="face-grid">
                {facePreview.map((cubie, index) => {
                  const color = getStickerColor(cubie, selectedFace);
                  return (
                    <span
                      key={cubie.id}
                      className={cubie.id === activeCubieId ? "is-active" : index === 4 && musicMode === "melody" ? "is-center" : ""}
                      style={{ "--sticker": COLOR_META[color].hex } as React.CSSProperties}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          </div>
          <div className="cube-actions">
            <div className="face-switcher" aria-label={l("Choose primary face")}>
              {FACES.map((face) => (
                <button key={face} disabled={busy} className={selectedFace === face ? "is-selected" : ""} onClick={() => chooseFace(face)}>
                  {FACE_LABELS_LOCALIZED[language][face]}
                </button>
              ))}
            </div>
            <div className="solve-controls">
              <button className="secondary-button" onClick={() => void stepBackward()} disabled={busy || solutionIndex === 0}>
                <ArrowCounterClockwise /> {l("Previous")}
              </button>
              <button className="secondary-button" onClick={() => void stepForward()} disabled={busy || solutionIndex >= solutionMoves.length}>
                <ArrowClockwise /> {l("Next")}
              </button>
              <button className="secondary-button" onClick={() => void scramble()} disabled={busy}>
                <Shuffle /> {l("Scramble")}
              </button>
              <button className="primary-button" onClick={() => void toggleSolve()} disabled={isScrambling || isStepPlaying || (autoSolveState !== "playing" && solutionIndex >= solutionMoves.length)}>
                {autoSolveState === "playing" ? <Pause weight="fill" /> : autoSolveState === "paused" ? <Play weight="fill" /> : <MagicWand weight="fill" />}
                {autoSolveState === "playing"
                  ? l("Pause solve")
                  : autoSolveState === "paused"
                    ? l("Resume solve")
                    : l("Auto-solve")}
              </button>
            </div>
          </div>


          {musicMode === "harmony" && <FaceHarmonyPanel cubies={cubies} face={selectedFace} preset={harmonyPreset} keyName={keyName} pitches={stickerPitches} rhythm={faceRhythm} language={language} busy={busy}
            onPreset={(next) => { stop(); setHarmonyPreset(next); }} onPitch={editStickerPitch} onRhythm={(next) => { stop(); setFaceRhythm(next); }} onReset={() => { stop(); setStickerPitches({}); }} />}
          {musicMode === "melody" && <section className="cube-mapping" aria-labelledby="mapping-heading">
            <div className="mapping-title">
              <Waveform />
              <h3 id="mapping-heading">{l("Color–rhythm mapping")}</h3>
              <div className="rhythm-mode-switch" role="group" aria-label={l("Rhythm mapping mode")}>
                <button type="button" className={rhythmMode === "original" ? "is-selected" : ""} aria-pressed={rhythmMode === "original"} disabled={busy} onClick={() => chooseRhythmMode("original")}>{l("Original rhythms")}</button>
                <button type="button" className={rhythmMode === "expanded" ? "is-selected" : ""} aria-pressed={rhythmMode === "expanded"} disabled={busy} onClick={() => chooseRhythmMode("expanded")}>{l("Expanded rhythms")}</button>
              </div>
            </div>
            <div className="mapping-items mapping-items--detailed">
              {rhythmMode === "original"
                ? (Object.entries(COLOR_META) as Array<[keyof typeof COLOR_META, (typeof COLOR_META)[keyof typeof COLOR_META]]>).map(([color, meta]) => (
                  <span key={color}>
                    <i style={{ background: meta.hex }} />
                    <strong>{COLOR_NAMES_LOCALIZED[language][color]}{language === "zh" ? "：" : ":"}</strong>
                    {COLOR_LABELS_LOCALIZED[language][color]}
                  </span>
                ))
                : (Object.entries(EXPANDED_COLOR_RHYTHMS) as Array<[keyof typeof COLOR_META, readonly RhythmKind[]]>).map(([color, rhythms]) => (
                  <span key={color}>
                    <i style={{ background: COLOR_META[color].hex }} />
                    <strong>{COLOR_NAMES_LOCALIZED[language][color]}{language === "zh" ? "：" : ":"}</strong>
                    {rhythms.map((rhythm) => RHYTHM_LABELS_LOCALIZED[language][rhythm]).join(" / ")}
                  </span>
                ))}
            </div>
          </section>}

          <div className="keyboard-turns">
            <span>{l("Keyboard turns")}</span>
            {Object.entries(KEYBOARD_TURNS).map(([label, move]) => (
              <button key={label} onClick={() => commitMove(move)} disabled={busy} aria-label={l("Turn layer with {key}", { key: label })}>{label}</button>
            ))}
          </div>
        </section>

        <section className={`music-bay${musicMode === "harmony" ? " is-face-harmony" : ""}`} aria-labelledby="motif-heading">
          <div className="music-heading section-heading">
            <div>
              <h2 id="motif-heading">{musicMode === "harmony" ? (language === "zh" ? "所选面组合和声" : "Selected-face harmony") : l("Eight-beat motif")}</h2>
              <p hidden={musicMode === "harmony"}>{l("Read the {face} face left to right, top to bottom; skip the center.", {
                face: FACE_LABELS_LOCALIZED[language][selectedFace].toLowerCase(),
              })}</p>
            </div>
            <div className="music-heading-tools">
              <div className="export-controls" aria-label={musicMode === "harmony" ? (language === "zh" ? "导出当前和声节奏型" : "Export current harmony pattern") : l("Export current eight-beat motif")}>
                <button onClick={exportMidiFile} title={l("Export a standard MIDI file")}><PianoKeys /> MIDI</button>
                <button onClick={exportScoreFile} title={l("Export a standard MusicXML 4.0 score")}><FileCode /> MusicXML</button>
                <button onClick={() => void exportAudioFile()} disabled={isExportingAudio} title={l("Render a WAV offline with the current melody and harmony settings")}>
                  {isExportingAudio ? <SpinnerGap className="is-spinning" /> : <FileAudio />} WAV
                </button>
              </div>
              <div className="history-meter" aria-label={l("Solve progress {current} of {total}", { current: solutionIndex, total: solutionMoves.length })}>
                <span>{l("SOLUTION")}</span>
                <strong className="tabular">{String(solutionIndex).padStart(2, "0")} / {String(solutionMoves.length).padStart(2, "0")}</strong>
                <div><i style={{ width: `${solutionMoves.length ? solutionIndex / solutionMoves.length * 100 : 0}%` }} /></div>
              </div>
            </div>
          </div>

          <div className="motif-viewport">
            <div className="playhead-track" aria-hidden="true">
              <span style={{ width: `${100 / Math.max(1, motif.length)}%`, transform: `translateX(${Math.max(0, activeBeat) * 100}%)`, opacity: activeBeat < 0 ? 0 : 1 }} />
            </div>
            <div className="motif-strip">
              {motif.map((beat, index) => (
                <MotifCell
                  key={`${beat.cubieId}-${index}`}
                  beat={beat}
                  index={index}
                  active={activeBeat === index}
                  language={language}
                  onChordChange={updateChord}
                />
              ))}
            </div>
          </div>

          <section className="parameter-rack" aria-labelledby="parameter-heading">
            <div className="rack-title">
              <SlidersHorizontal />
              <h3 id="parameter-heading">{l("Sound parameters")}</h3>
              <span>{l("Parameter changes regenerate pitch")}</span>
            </div>
            <div className="parameter-grid">
              <label className="control-group">
                <span>BPM</span>
                <div className="number-control">
                  <input type="range" min="60" max="180" value={bpm} onChange={(event) => setBpm(Number(event.target.value))} />
                  <input className="number-input" type="number" min="60" max="180" value={bpm} onChange={(event) => setBpm(Math.max(60, Math.min(180, Number(event.target.value))))} />
                </div>
              </label>

              <label className="control-group control-group--wide" hidden={musicMode === "harmony"}>
                <span>{l("Chord progression")} <b>{l("{count} chords", { count: PROGRESSIONS[progression].length })}</b></span>
                <select value={progression} onChange={(event) => chooseProgression(event.target.value as ProgressionName)}>
                  {(Object.keys(PROGRESSIONS) as ProgressionName[]).map((name) => (
                    <option key={name} value={name}>{progressionLabel(name, language)}</option>
                  ))}
                </select>
              </label>

              <label className="control-group" hidden={musicMode === "harmony"}>
                <span>{l("Chord duration")} <b>{l("{count} beats", { count: chordBeatLength })}</b></span>
                <select
                  value={chordBeatLength}
                  onChange={(event) => chooseChordBeatLength(Number(event.target.value) as ChordBeatLength)}
                  aria-label={l("Beats per chord")}
                >
                  <option value={1}>{l("1 beat / chord")}</option>
                  <option value={2}>{l("2 beats / chord")}</option>
                  <option value={4}>{l("4 beats / chord")}</option>
                </select>
              </label>

              <label className="control-group">
                <span>{l("Velocity")} <b>{Math.round(velocity * 127)}</b></span>
                <input type="range" min="0.2" max="1" step="0.01" value={velocity} onChange={(event) => setVelocity(Number(event.target.value))} />
              </label>

              <label className="control-group">
                <span>{l("Timbre")} <b>{sampleStatusLabel}</b></span>
                <select aria-label={l("Melody timbre")} value={timbre} onChange={(event) => setTimbre(event.target.value as Timbre)}>
                  {TIMBRE_OPTIONS.map((name) => {
                    const availability = name === TONE_FALLBACK ? "ready" : sampleAvailability[name];
                    const suffix = availability === "loading"
                      ? l(" (first load)")
                      : availability === "queued"
                        ? l(" (queued)")
                        : availability === "error"
                          ? l(" (load failed)")
                          : "";
                    return <option key={name} value={name} disabled={availability !== "ready"}>{timbreLabel(name, language)}{suffix}</option>;
                  })}
                </select>
              </label>

              <label className="control-group">
                <span>{language === "zh" ? "调性" : "Key"}</span>
                <select value={keyName} onChange={(event) => chooseKey(event.target.value)}>
                  {NOTE_NAMES.map((note) => <option key={note} value={note}>{note}</option>)}
                </select>
              </label>

              <fieldset className="control-group interval-control">
                <legend>{l("Adjacent-note interval")}</legend>
                <label>
                  <span>{l("Min")}</span>
                  <input type="number" min="0" max={intervalRange[1]} value={intervalRange[0]} onChange={(event) => setIntervalRange([Math.max(0, Math.min(intervalRange[1], Number(event.target.value))), intervalRange[1]])} />
                </label>
                <i>{l("to")}</i>
                <label>
                  <span>{l("Max")}</span>
                  <input type="number" min={intervalRange[0]} max="24" value={intervalRange[1]} onChange={(event) => setIntervalRange([intervalRange[0], Math.max(intervalRange[0], Math.min(24, Number(event.target.value)))])} />
                </label>
                <em>{l("semitones")}</em>
              </fieldset>
            </div>
            <div className={`harmony-strip${harmonyEnabled || musicMode === "harmony" ? "" : " is-disabled"}`}>
              <label className="harmony-toggle" hidden={musicMode === "harmony"}>
                <input
                  type="checkbox"
                  role="switch"
                  checked={harmonyEnabled}
                  onChange={(event) => setHarmonyEnabled(event.target.checked)}
                />
                <span>
                  <strong>{l("Harmony playback")}</strong>
                  <small>{l("Follows progression and chord duration")}</small>
                </span>
                <b>{harmonyEnabled ? "ON" : "OFF"}</b>
              </label>

              <label className="harmony-control" hidden={musicMode === "harmony"}>
                <span>{l("Harmony timbre")}</span>
                <select
                  aria-label={l("Harmony timbre")}
                  value={harmonyTimbre}
                  disabled={!harmonyEnabled}
                  onChange={(event) => setHarmonyTimbre(event.target.value as HarmonyTimbre)}
                >
                  <option value={FOLLOW_MELODY_TIMBRE}>{timbreLabel(FOLLOW_MELODY_TIMBRE, language)}</option>
                  {TIMBRE_OPTIONS.map((name) => {
                    const availability = name === TONE_FALLBACK ? "ready" : sampleAvailability[name];
                    const suffix = availability === "loading"
                      ? l(" (first load)")
                      : availability === "queued"
                        ? l(" (queued)")
                        : availability === "error"
                          ? l(" (load failed)")
                          : "";
                    return <option key={name} value={name} disabled={availability !== "ready"}>{timbreLabel(name, language)}{suffix}</option>;
                  })}
                </select>
              </label>

              <label className="harmony-control harmony-control--volume" hidden={musicMode === "harmony"}>
                <span>{l("Harmony volume")} <b>{Math.round(harmonyVolume * 127)}</b></span>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.01"
                  value={harmonyVolume}
                  disabled={!harmonyEnabled}
                  onChange={(event) => setHarmonyVolume(Number(event.target.value))}
                />
              </label>

              <label className="harmony-control">
                <span>{l("Harmony rhythm")}</span>
                <select
                  value={harmonyRhythm}
                  aria-label={l("Harmony rhythm")}
                  disabled={musicMode === "harmony" ? busy : !harmonyEnabled}
                  onChange={(event) => setHarmonyRhythm(event.target.value as HarmonyRhythm)}
                >
                  {HARMONY_RHYTHM_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{harmonyRhythmLabel(option.value, option.label, language)}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="midi-monitor" aria-labelledby="midi-heading">
            <div className="midi-monitor__head">
              <div>
                <h3 id="midi-heading">{l("MIDI window")}</h3>
                <p hidden={musicMode === "harmony"}>{l("Each block shows pitch and true duration; adjacent notes prefer a {min}–{max} semitone range.", {
                  min: intervalRange[0],
                  max: intervalRange[1],
                })}</p>
              </div>
              <span>1/16 GRID · C3–C6</span>
            </div>
            <div className="midi-roll">
              <svg viewBox="0 0 800 170" role="img" aria-label={musicMode === "harmony" ? (language === "zh" ? "当前和声节奏型的 MIDI 钢琴卷帘" : "MIDI piano roll for the current harmony pattern") : l("MIDI piano roll for the current eight-beat motif")}>
                <rect x="0" y="10" width="56" height="148" className="midi-keyboard" />
                {Array.from({ length: 37 }, (_, index) => {
                  const midi = 84 - index;
                  const pitchClass = midi % 12;
                  const isBlack = [1, 3, 6, 8, 10].includes(pitchClass);
                  return (
                    <g key={midi}>
                      <rect x="0" y={10 + index * 4} width="760" height="4" className={`midi-row${isBlack ? " is-black" : ""}`} />
                      {pitchClass === 0 && <text x="48" y={13 + index * 4} textAnchor="end">C{Math.floor(midi / 12) - 1}</text>}
                    </g>
                  );
                })}
                {activeBeat >= 0 && <rect x={58 + activeBeat * 704 / motif.length} y="10" width={704 / motif.length} height="148" className="midi-active-beat" />}
                {Array.from({ length: motif.length + 1 }, (_, index) => (
                  <line key={index} x1={58 + index * 704 / motif.length} x2={58 + index * 704 / motif.length} y1="10" y2="158" className={index % 4 === 0 ? "midi-bar-line" : "midi-beat-line"} />
                ))}
                {midiEvents.map((event) => (
                  <g key={`${event.beatIndex}-${event.eventIndex}-midi`} className={activeBeat === event.beatIndex ? "is-active" : ""}>
                    <rect
                      x={event.x}
                      y={event.y + 0.3}
                      width={event.width}
                      height="3.4"
                      rx="1.4"
                      fill={COLOR_META[event.color].hex}
                      className="midi-note"
                    />
                  </g>
                ))}
                {motif.map((_, index) => <text key={`beat-label-${index}`} x={58 + (index + .5) * 704 / motif.length} y="168" textAnchor="middle">{index + 1}</text>)}
              </svg>
              <aside>
                <span>{activeBeat >= 0 ? l("BEAT {count}", { count: activeBeat + 1 }) : l("MOTIF READY")}</span>
                <strong>{motif[Math.max(activeBeat, 0)]?.notes.join(" · ")}</strong>
                <small hidden={musicMode === "harmony"}>{motif[Math.max(activeBeat, 0)]?.chord.root}{motif[Math.max(activeBeat, 0)]?.chord.quality}</small>
              </aside>
            </div>
          </section>

          <footer className="session-footer">
            <div>
              <SpeakerHigh />
              <span>{audioError || exportNotice || (loadingTimbre
                ? l("Tone.js is ready now. {timbre} needs a first-time load and will unlock when ready.", {
                  timbre: timbreLabel(loadingTimbre, language).split(" · ")[0],
                })
                : l("Tone.js is ready now; sampled timbres unlock after loading. Each completed turn auditions the current motif."))}</span>
            </div>
            <button className="text-button" onClick={rerollMotif}>
              {musicMode === "harmony" ? (language === "zh" ? "演奏和声" : "Play harmony") : l("Reroll pitches")}
            </button>
          </footer>
        </section>
      </section>
      }
    </main>
  );
}

export default App;
