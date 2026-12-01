import { ArrowUpRight, Eraser, Footprints, type LucideIcon, Move, Square, Zap } from "lucide-react";
import type { Layers, PitchView, Tool } from "../lib/types";

interface Props {
  tool: Tool;
  onTool: (t: Tool) => void;
  layers: Layers;
  onLayers: (l: Layers) => void;
  view: PitchView;
  onView: (v: PitchView) => void;
  editable: boolean;
  hint: string;
}

const TOOLS: { id: Tool; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "move", label: "Move", hint: "Drag players or the ball. Click a player to edit it.", icon: Move },
  { id: "pass", label: "Pass", hint: "Drag from a player to a teammate or into space.", icon: ArrowUpRight },
  { id: "press", label: "Press", hint: "Drag to draw a pressing trigger.", icon: Zap },
  { id: "run", label: "Run", hint: "Drag to draw an off-ball run.", icon: Footprints },
  { id: "zone", label: "Zone", hint: "Drag to shade a zone.", icon: Square },
  { id: "erase", label: "Erase", hint: "Click a pass, arrow or zone to remove it.", icon: Eraser },
];

const LAYERS: { key: keyof Layers; label: string; swatch: string }[] = [
  { key: "xt", label: "xT", swatch: "bg-[var(--color-threat)]" },
  { key: "control", label: "Control", swatch: "bg-gradient-to-r from-[var(--color-cobalt)] to-[var(--color-saffron)]" },
  { key: "voronoi", label: "Voronoi", swatch: "border border-[var(--color-ink-soft)]" },
  { key: "lanes", label: "Lanes", swatch: "bg-[var(--color-threat)]/55" },
];

export const toolHint = (tool: Tool) => TOOLS.find((t) => t.id === tool)?.hint ?? "";

export default function Toolbar(p: Props) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] bg-[var(--color-panel)] p-1.5">
        <div role="radiogroup" aria-label="Board tool" className="flex flex-wrap gap-0.5">
          {TOOLS.map(({ id, label, hint, icon: Icon }) => (
            <button
              key={id}
              role="radio"
              aria-checked={p.tool === id}
              aria-label={label}
              title={hint}
              disabled={!p.editable}
              data-testid={`tool-${id}`}
              onClick={() => p.onTool(id)}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-40 ${
                p.tool === id ? "bg-[var(--color-ink)] text-[var(--color-chalk)]" : "text-[var(--color-ink-soft)] hover:bg-white"
              }`}
            >
              <Icon size={15} aria-hidden />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        <span className="hidden h-6 w-px bg-[var(--color-line)] md:block" aria-hidden />

        <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="Overlays">
          {LAYERS.map(({ key, label, swatch }) => (
            <button
              key={key}
              aria-pressed={p.layers[key]}
              data-testid={`layer-${key}`}
              onClick={() => p.onLayers({ ...p.layers, [key]: !p.layers[key] })}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                p.layers[key] ? "bg-white text-[var(--color-ink)] shadow-sm" : "text-[var(--color-ink-muted)] hover:bg-white/70"
              }`}
            >
              <span className={`inline-block h-2 w-3.5 rounded-sm ${swatch} ${p.layers[key] ? "" : "opacity-35"}`} aria-hidden />
              {label}
            </button>
          ))}
        </div>

        <div role="radiogroup" aria-label="Pitch view" className="ml-auto flex rounded-md bg-[var(--color-paper)] p-0.5 text-xs font-medium">
          {(["full", "half"] as PitchView[]).map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={p.view === v}
              onClick={() => p.onView(v)}
              data-testid={`view-${v}`}
              className={`rounded px-2.5 py-1 ${p.view === v ? "bg-white shadow-sm text-[var(--color-ink)]" : "text-[var(--color-ink-muted)]"}`}
            >
              {v === "full" ? "Full" : "Half"}
            </button>
          ))}
        </div>
      </div>
      <p className="px-1 text-xs text-[var(--color-ink-muted)]" aria-live="polite" data-testid="tool-hint">{p.hint}</p>
    </div>
  );
}
