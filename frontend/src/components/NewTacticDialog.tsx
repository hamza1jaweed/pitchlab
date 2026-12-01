import { useState } from "react";
import { COLORS, TEAM_FILL } from "../lib/pitch";
import type { FormationTemplate, Team } from "../lib/types";
import Modal, { btnPrimary, btnQuiet, fieldClass } from "./Modal";

export interface NewTacticChoice {
  home: string;
  away: string;
  homeLabel: string;
  awayLabel: string;
}

interface Props {
  formations: FormationTemplate[] | null;
  error: string | null;
  busy: boolean;
  onCreate: (choice: NewTacticChoice) => void;
  onClose: () => void;
}

function ShapePreview({ shape, team }: { shape: FormationTemplate; team: Team }) {
  return (
    <svg viewBox="-2 -2 58 72" className="h-[58px] w-full rounded-[5px]" aria-hidden>
      <rect x="-2" y="-2" width="58" height="72" fill={COLORS.turf} />
      <g transform={team === "away" ? "translate(54 68) scale(-1 -1)" : undefined}>
      <g fill="none" stroke="rgba(244,247,242,0.55)" strokeWidth="0.7">
        <rect x="0" y="0" width="54" height="68" />
        <rect x="0" y="13.84" width="16.5" height="40.32" />
        <path d="M52.5 0V68" />
        <path d="M52.5 24.85a9.15 9.15 0 0 0 0 18.3" />
      </g>
      {shape.players.map((p) => (
        <circle key={p.id} cx={p.x} cy={p.y} r="2.6" fill={TEAM_FILL[team]} stroke={team === "home" ? "#fff" : COLORS.ink} strokeWidth="0.6" />
      ))}
      </g>
    </svg>
  );
}

function ShapePicker({ team, title, formations, value, onChange }: {
  team: Team; title: string; formations: FormationTemplate[]; value: string; onChange: (key: string) => void;
}) {
  const selected = formations.find((f) => f.key === value);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
        <span className="inline-block size-2.5 rounded-full" style={{ background: TEAM_FILL[team] }} aria-hidden />
        {title}
      </legend>
      <div role="radiogroup" aria-label={`${title} starting shape`} className="grid grid-cols-3 gap-1.5">
        {formations.map((f) => {
          const active = f.key === value;
          return (
            <button
              key={f.key}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`shape-${team}-${f.key}`}
              onClick={() => onChange(f.key)}
              className={`rounded-lg p-1 text-left transition-shadow ${active ? "bg-white ring-2 ring-[var(--color-ink)]" : "bg-white/60 ring-1 ring-[var(--color-line)] hover:ring-[var(--color-ink-muted)]"}`}
            >
              <ShapePreview shape={f} team={team} />
              <span className="mt-1 block px-0.5 font-display text-[15px] font-semibold leading-tight">{f.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 min-h-[2.6em] text-xs text-[var(--color-ink-muted)]">{selected?.description}</p>
    </fieldset>
  );
}

export default function NewTacticDialog({ formations, error, busy, onCreate, onClose }: Props) {
  const [home, setHome] = useState("4-3-3");
  const [away, setAway] = useState("4-4-2");
  const [homeLabel, setHomeLabel] = useState("My team");
  const [awayLabel, setAwayLabel] = useState("Opponent");

  return (
    <Modal
      title="New custom tactic"
      testId="new-tactic-dialog"
      wide
      onClose={onClose}
      footer={
        <>
          <button className={btnQuiet} onClick={onClose}>Cancel</button>
          <button
            className={btnPrimary}
            disabled={!formations || busy}
            data-testid="create-tactic"
            onClick={() => onCreate({ home, away, homeLabel: homeLabel.trim() || "My team", awayLabel: awayLabel.trim() || "Opponent" })}
          >
            {busy ? "Setting up…" : "Start building"}
          </button>
        </>
      }
    >
      <p className="mb-4 text-[13px] text-[var(--color-ink-soft)]">
        Pick a starting shape for each side. Everything is editable on the board: drag players anywhere and click one to rename it or change its role.
      </p>
      {error && <p role="alert" className="mb-3 rounded-md bg-[var(--color-threat)]/10 px-3 py-2 text-xs text-[var(--color-threat)]">Couldn't load the formations: {error}</p>}
      {!formations && !error && <p className="py-8 text-center text-[13px] text-[var(--color-ink-muted)]">Loading formations…</p>}
      {formations && (
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <ShapePicker team="home" title="Your team, attacking right" formations={formations} value={home} onChange={setHome} />
            <label className="block text-xs text-[var(--color-ink-muted)]">
              Team name
              <input className={fieldClass} value={homeLabel} maxLength={60} onChange={(e) => setHomeLabel(e.target.value)} data-testid="home-label" />
            </label>
          </div>
          <div>
            <ShapePicker team="away" title="Opponent" formations={formations} value={away} onChange={setAway} />
            <label className="block text-xs text-[var(--color-ink-muted)]">
              Team name
              <input className={fieldClass} value={awayLabel} maxLength={60} onChange={(e) => setAwayLabel(e.target.value)} />
            </label>
          </div>
        </div>
      )}
    </Modal>
  );
}
