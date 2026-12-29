import { getFaceCubies, getStickerColor, stickerId } from "../cube";
import { colorVoices, HARMONY_COLORS, stickerVoices, type HarmonyPreset, type StickerPitches } from "../faceHarmony";
import { COLOR_META, midiToNote, NOTE_NAMES } from "../music";
import { COLOR_NAMES_LOCALIZED, type Language } from "../i18n";
import type { CubieState, FaceKey, RhythmKind } from "../types";
import { RHYTHM_LABELS_LOCALIZED } from "../i18n";

export function FaceHarmonyPanel({ cubies, face, preset, keyName, pitches, rhythm, language, busy, onPreset, onPitch, onRhythm, onReset }: {
  cubies: CubieState[]; face: FaceKey; preset: HarmonyPreset; keyName: string; pitches: StickerPitches; rhythm: RhythmKind; language: Language; busy: boolean;
  onPreset: (preset: HarmonyPreset) => void; onPitch: (id: string, pitch: number | undefined) => void; onRhythm: (rhythm: RhythmKind) => void; onReset: () => void;
}) {
  const zh = language === "zh";
  return <section className="face-harmony-panel">
    <div className="harmony-mode-fields">
      <label>{zh ? "和声预设" : "Harmony preset"}<select value={preset} disabled={busy} onChange={(e) => onPreset(e.target.value as HarmonyPreset)}>
        <option value="triads">{zh ? "I–vi 级三和弦" : "Degrees I–vi · triads"}</option>
        <option value="scale">{zh ? "固定音高 · 大调六音" : "Fixed pitches · major scale"}</option>
        <option value="pentatonic">{zh ? "固定音高 · 五声音阶" : "Fixed pitches · pentatonic"}</option>
      </select></label>
      <label>{zh ? "和声节奏型" : "Face harmony rhythm"}<select disabled={busy} value={rhythm} onChange={(e) => onRhythm(e.target.value as RhythmKind)}>
        {(["quarter", "two-eighths", "dotted-front", "syncopation", "four-sixteenths", "triplet"] as RhythmKind[]).map((item) => <option key={item} value={item}>{RHYTHM_LABELS_LOCALIZED[language][item]}</option>)}
      </select></label>
    </div>
    <div className="harmony-color-key">{HARMONY_COLORS.map((color, index) => <span key={color}><i style={{ background: COLOR_META[color].hex }} /><b>{COLOR_NAMES_LOCALIZED[language][color]} · {preset === "triads" ? ["I", "ii", "iii", "IV", "V", "vi"][index] : ""}</b>{colorVoices(color, preset, keyName).map(midiToNote).join(" ")}</span>)}</div>
    <p>{zh ? "选中面全部 9 块的音合并为和声，重复音只演奏一次。点击三维贴纸或图上交点循环音高，也可在下方直接选择。" : "All 9 stickers combine into one harmony; duplicate pitches sound once. Click a 3D sticker or graph node to cycle pitch, or choose below."}</p>
    <div className="sticker-pitch-grid">{getFaceCubies(cubies, face).map((cell, index) => {
      const id = stickerId(cell, face), color = getStickerColor(cell, face);
      return <label key={id} style={{ "--sticker": COLOR_META[color].hex } as React.CSSProperties}>
        <span title={stickerVoices(cell, face, preset, keyName, pitches).map(midiToNote).join(" ")}>{index + 1} · {stickerVoices(cell, face, preset, keyName, pitches).map(midiToNote).join(" ")}</span>
        <select aria-label={`${zh ? "小块音高" : "Sticker pitch"} ${index + 1}`} disabled={busy} value={pitches[id] ?? "auto"} onChange={(e) => onPitch(id, e.target.value === "auto" ? undefined : Number(e.target.value))}>
          <option value="auto">{zh ? "跟随颜色" : "Follow color"}</option>{NOTE_NAMES.map((note, i) => <option key={note} value={i}>{note}</option>)}
        </select>
      </label>;
    })}</div>
    <button className="text-button" disabled={busy} onClick={onReset}>{zh ? "重置全部贴纸音高" : "Reset all sticker pitches"}</button>
  </section>;
}
