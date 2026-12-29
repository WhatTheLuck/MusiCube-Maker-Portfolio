import { CaretDown } from "@phosphor-icons/react";
import { COLOR_META, QUALITY_OPTIONS, ROOT_OPTIONS } from "../music";
import type { ChordSpec, MotifBeat } from "../types";
import { StaffNotation, rhythmLabel } from "./StaffNotation";
import { textFor, type Language } from "../i18n";

interface MotifCellProps {
  beat: MotifBeat;
  index: number;
  active: boolean;
  language: Language;
  onChordChange: (index: number, chord: ChordSpec) => void;
}

export function MotifCell({ beat, index, active, language, onChordChange }: MotifCellProps) {
  const meta = COLOR_META[beat.color];
  return (
    <article
      className={`motif-cell${active ? " is-active" : ""}`}
      style={{ "--beat-color": meta.hex } as React.CSSProperties}
      aria-current={active ? "step" : undefined}
    >
      <div className="beat-index">
        <span>{String(index + 1).padStart(2, "0")}</span>
        <span className="beat-pulse" aria-hidden="true" />
      </div>
      <div className="notation-surface">
        <StaffNotation beat={beat} language={language} />
      </div>
      {beat.voices && <div className="combined-voices">{language === "zh" ? "组合和声" : "Combined harmony"} · {new Set(beat.voices.flat()).size}</div>}
      <div className="rhythm-name">{rhythmLabel(beat.rhythm, language)}</div>
      <div hidden={!!beat.voices} className="chord-editor" aria-label={textFor(language, "Chord for beat {count}", { count: index + 1 })}>
        <label>
          <span className="sr-only">{textFor(language, "Root")}</span>
          <select
            value={beat.chord.root}
            onChange={(event) => onChordChange(index, { ...beat.chord, root: event.target.value })}
            aria-label={textFor(language, "Root for beat {count}", { count: index + 1 })}
          >
            {ROOT_OPTIONS.map((root) => <option key={root} value={root}>{root}</option>)}
          </select>
          <CaretDown aria-hidden="true" weight="bold" />
        </label>
        <label>
          <span className="sr-only">{textFor(language, "Chord quality")}</span>
          <select
            value={beat.chord.quality}
            onChange={(event) => onChordChange(index, { ...beat.chord, quality: event.target.value as ChordSpec["quality"] })}
            aria-label={textFor(language, "Chord quality for beat {count}", { count: index + 1 })}
          >
            {QUALITY_OPTIONS.map((quality) => <option key={quality} value={quality}>{quality}</option>)}
          </select>
          <CaretDown aria-hidden="true" weight="bold" />
        </label>
      </div>
    </article>
  );
}
