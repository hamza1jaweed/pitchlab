import { Pause, Play, Plus, SkipBack, Trash2 } from "lucide-react";
import type { Speed } from "../hooks/usePlayback";
import { fmtXt } from "../lib/pitch";
import type { Frame, Interpolation, SequencePoint } from "../lib/types";

interface Props {
  frames: Frame[];
  sequence: SequencePoint[] | null;
  position: number;
  playing: boolean;
  speed: Speed;
  interpolation: Interpolation;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (pos: number) => void;
  onSpeed: (s: Speed) => void;
  onInterpolation: (m: Interpolation) => void;
  onDuplicate: () => void;
  onDeleteFrame: () => void;
  onRename: (label: string) => void;
}

const SPEEDS: Speed[] = [0.5, 1, 2];

export default function Timeline(p: Props) {
  const last = p.frames.length - 1;
  const current = Math.round(p.position);
  const atFrame = Math.abs(p.position - current) < 1e-6;
  const frame = p.frames[current];

  return (
    <div className="rounded-[10px] bg-[var(--color-ink)] text-[var(--color-chalk)] px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <button
          onClick={() => p.onSeek(0)}
          aria-label="Back to first frame"
          className="rounded-md p-2 hover:bg-white/10"
        >
          <SkipBack size={16} />
        </button>
        <button
          onClick={p.playing ? p.onPause : p.onPlay}
          disabled={last < 1}
          data-testid="play-toggle"
          aria-label={p.playing ? "Pause sequence" : "Play sequence"}
          className="flex size-10 items-center justify-center rounded-full bg-[var(--color-chalk)] text-[var(--color-ink)] disabled:opacity-40"
        >
          {p.playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
        </button>

        <div role="radiogroup" aria-label="Playback speed" className="flex rounded-md bg-white/10 p-0.5 text-xs font-semibold">
          {SPEEDS.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={p.speed === s}
              data-testid={`speed-${s}`}
              onClick={() => p.onSpeed(s)}
              className={`rounded px-2.5 py-1 tabular ${p.speed === s ? "bg-[var(--color-chalk)] text-[var(--color-ink)]" : "text-white/70"}`}
            >
              {s}×
            </button>
          ))}
        </div>

        <div role="radiogroup" aria-label="Interpolation" className="flex rounded-md bg-white/10 p-0.5 text-xs font-semibold">
          {(["linear", "cubic"] as Interpolation[]).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={p.interpolation === m}
              onClick={() => p.onInterpolation(m)}
              className={`rounded px-2.5 py-1 ${p.interpolation === m ? "bg-[var(--color-chalk)] text-[var(--color-ink)]" : "text-white/70"}`}
            >
              {m === "cubic" ? "Curved" : "Linear"}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={p.onDuplicate}
            disabled={p.playing}
            data-testid="add-frame"
            title="Copies the current frame so you can move players into the next moment"
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium hover:bg-white/10 disabled:opacity-40"
          >
            <Plus size={14} /> Add frame
          </button>
          <button
            onClick={p.onDeleteFrame}
            disabled={p.playing || last < 1}
            aria-label="Delete current frame"
            className="rounded-md p-2 hover:bg-white/10 disabled:opacity-40"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="mt-3 flex items-stretch gap-1" role="tablist" aria-label="Frames">
        {p.frames.map((f, i) => {
          const fill = Math.max(0, Math.min(1, p.position - i));
          const active = atFrame && i === current;
          const gain = p.sequence?.[i]?.net_xt_gain;
          return (
            <button
              key={i}
              role="tab"
              aria-selected={active}
              data-testid={`frame-${i}`}
              onClick={() => p.onSeek(i)}
              title={f.label}
              className={`relative flex-1 min-w-0 overflow-hidden rounded-md px-2 py-1.5 text-left transition-colors ${
                active ? "bg-[var(--color-chalk)] text-[var(--color-ink)]" : "bg-white/8 hover:bg-white/15"
              }`}
            >
              {i < last && (
                <span
                  aria-hidden
                  className="absolute bottom-0 left-0 h-[3px] bg-[var(--color-threat)]"
                  style={{ width: `${fill * 100}%` }}
                />
              )}
              <span className="flex items-baseline gap-1.5">
                <span className="font-display text-sm font-semibold tabular">{i + 1}</span>
                <span className="hidden truncate text-xs opacity-75 md:inline">{f.label}</span>
                {gain !== undefined && Math.abs(gain) >= 0.0005 && (
                  <span
                    className={`ml-auto hidden shrink-0 text-[11px] font-semibold tabular sm:inline ${gain > 0 ? (active ? "text-[var(--color-threat)]" : "text-[#ff8fb0]") : "opacity-60"}`}
                    title="Net xT gain in this frame"
                  >
                    {fmtXt(gain)}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {last < 1 && (
        <p className="mt-2 text-xs text-white/60">Add a frame, move players into the next moment, then press play to animate between them.</p>
      )}
      {frame && atFrame && !p.playing && (
        <label className="mt-2.5 flex items-center gap-2 text-xs text-white/60">
          <span className="shrink-0">Frame {current + 1} caption</span>
          <input
            value={frame.label}
            onChange={(e) => p.onRename(e.target.value)}
            className="w-full rounded bg-white/10 px-2 py-1 text-[13px] text-[var(--color-chalk)] placeholder:text-white/40"
            placeholder="Describe this moment"
          />
        </label>
      )}
    </div>
  );
}
