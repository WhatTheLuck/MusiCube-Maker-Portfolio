import type { MotifBeat, RhythmKind } from "../types";
import { COLOR_META, eventsForBeat } from "../music";
import { RHYTHM_LABELS_LOCALIZED, type Language } from "../i18n";

interface StaffNotationProps {
  beat: MotifBeat;
  compact?: boolean;
  language?: Language;
}

function noteY(midi: number) {
  return Math.max(13, Math.min(47, 41 - (midi - 60) * 1.18));
}

function rhythmLabel(rhythm: RhythmKind, language: Language = "en") {
  return RHYTHM_LABELS_LOCALIZED[language][rhythm];
}

export function StaffNotation({ beat, compact = false, language = "en" }: StaffNotationProps) {
  const pitchY = beat.voices ? (midi: number) => {
    const step = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][midi % 12];
    return 40 - ((Math.floor(midi / 12) - 1) * 7 + step - 30) * 2.5;
  } : noteY;
  const events = eventsForBeat(beat);
  const ink = COLOR_META[beat.color].ink;
  const xs = events.map((event, index) => events.length > 3
    ? 19 + index * 83 / (events.length - 1)
    : 24 + event.offset * 76);
  const ys = beat.midis.map(pitchY);
  const hasBeam = events.length > 1;
  const dotIndex = beat.rhythmEvents && events.length !== 2 ? -1 : beat.rhythm === "dotted-front" ? 0 : beat.rhythm === "dotted-back" ? 1 : -1;
  const firstBeamY = beat.voices ? Math.min(...beat.voices[0].map(pitchY)) - 13 : (ys[0] ?? 30) - 19;
  const lastBeamY = beat.voices ? Math.min(...beat.voices[beat.voices.length - 1].map(pitchY)) - 13 : (ys[ys.length - 1] ?? 30) - 19;
  const beamY = (index: number) => {
    if (xs.length <= 1) return firstBeamY;
    return firstBeamY + (lastBeamY - firstBeamY) * (index / (xs.length - 1));
  };
  const secondaryBeams: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (let index = 0; index < events.length; index += 1) {
    if (events[index].duration > 0.25) continue;
    const x1 = xs[index] + 4.5;
    const y1 = beamY(index) + 5;
    if (events[index + 1]?.duration <= 0.25) {
      secondaryBeams.push({ x1, y1, x2: xs[index + 1] + 4.5, y2: beamY(index + 1) + 5 });
    } else if (events[index - 1]?.duration <= 0.25) {
      continue;
    } else if (index === xs.length - 1) {
      secondaryBeams.push({ x1, y1, x2: x1 - 13, y2: y1 });
    } else {
      secondaryBeams.push({ x1, y1, x2: x1 + 13, y2: y1 });
    }
  }

  return (
    <svg
      className={compact ? "staff staff--compact" : "staff"}
      viewBox={beat.voices ? "0 -8 120 94" : "0 0 120 62"}
      role="img"
      aria-label={`${beat.notes.join(language === "zh" ? "\u3001" : ", ")}${language === "zh" ? "\uff0c" : ", "}${rhythmLabel(beat.rhythm, language)}`}
    >
      {[20, 25, 30, 35, 40].map((lineY) => (
        <line key={lineY} x1="7" x2="113" y1={lineY} y2={lineY} stroke={ink} strokeOpacity="0.34" strokeWidth="1" />
      ))}
      {xs.map((x, index) => {
        const y = ys[index] ?? 30;
        const stemTop = hasBeam ? beamY(index) : beat.voices ? firstBeamY : y - 19;
        return (
          <g key={`${x}-${index}`}>
            {!beat.voices && beat.notes[index]?.includes("#") && (
              <text x={x - 12} y={y + 4} fill={ink} fontSize="10" fontWeight="700">♯</text>
            )}
            {beat.voices?.[index]?.map((midi) => <g key={midi}>
              {[0, 5, 10, 15, 45, 50, 55, 60, 65].filter((lineY) => lineY <= 15 ? pitchY(midi) <= lineY : pitchY(midi) >= lineY).map((lineY) => <line key={lineY} x1={x - 8} x2={x + 8} y1={lineY} y2={lineY} stroke={ink} strokeWidth="1" />)}
              {[1, 3, 6, 8, 10].includes(midi % 12) && <text x={x - 12} y={pitchY(midi) + 3} fill={ink} fontSize="8">♯</text>}
              <ellipse cx={x} cy={pitchY(midi)} rx="5.1" ry="3" fill={ink} transform={`rotate(-18 ${x} ${pitchY(midi)})`} />
            </g>)}
            {!beat.voices && <ellipse cx={x} cy={y} rx="5.1" ry="3.7" fill={ink} transform={`rotate(-18 ${x} ${y})`} />}
            <line x1={x + 4.5} x2={x + 4.5} y1={y} y2={stemTop} stroke={ink} strokeWidth="2" strokeLinecap="round" />
            {dotIndex === index && <circle cx={x + 10} cy={y - 1} r="1.7" fill={ink} />}
          </g>
        );
      })}
      {hasBeam && xs.length >= 2 && (
        <>
          <path
            d={`M ${xs[0] + 4} ${firstBeamY} L ${xs[xs.length - 1] + 4} ${lastBeamY} L ${xs[xs.length - 1] + 4} ${lastBeamY + 3.5} L ${xs[0] + 4} ${firstBeamY + 3.5} Z`}
            fill={ink}
          />
          {secondaryBeams.map((beam, index) => (
            <line
              key={`${beam.x1}-${index}`}
              x1={beam.x1}
              y1={beam.y1}
              x2={beam.x2}
              y2={beam.y2}
              stroke={ink}
              strokeWidth="3.2"
              strokeLinecap="square"
            />
          ))}
        </>
      )}
      {(beat.rhythm === "triplet" || beat.rhythm === "quintuplet" || beat.rhythm === "sextuplet") && (
        <text x="60" y="10" textAnchor="middle" fill={ink} fontSize="9" fontWeight="800">
          {beat.rhythm === "triplet" ? 3 : beat.rhythm === "quintuplet" ? 5 : 6}
        </text>
      )}
      {!compact && (
        <text x="60" y={beat.voices ? 82 : 58} textAnchor="middle" fill={ink} fontSize={beat.notes.length > 7 ? "4.2" : beat.notes.length > 4 ? "5.2" : beat.notes.length > 3 ? "6.3" : "7.2"} fontWeight="750" letterSpacing="0.02em">
          {beat.notes.join(" · ")}
        </text>
      )}
    </svg>
  );
}

export { rhythmLabel };
