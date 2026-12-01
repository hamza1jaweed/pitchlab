import { ArrowUpRight, CircleDot, Footprints, X, Zap } from "lucide-react";
import { useEffect, useRef } from "react";
import { TEAM_FILL, TEAM_INK } from "../lib/pitch";
import type { Player } from "../lib/types";

export type ArmKind = "pass" | "press" | "run";

interface Props {
  player: Player;
  anchor: { x: number; y: number; w: number; h: number };
  teamLabel: string;
  hasBall: boolean;
  onChange: (patch: Partial<Pick<Player, "number" | "name" | "role">>) => void;
  onArm: (kind: ArmKind) => void;
  onGiveBall: () => void;
  onClose: () => void;
}

const ROLE_IDEAS = [
  "GK", "Sweeper Keeper", "CB", "Ball-playing CB", "FB", "Invert FB", "Wing-back", "DM", "Regista",
  "Box-to-Box", "Mezzala", "AM", "Shadow 10", "Winger", "Inside Forward", "False 9", "Target 9", "ST",
];

const WIDTH = 264;

export default function PlayerEditor({ player, anchor, teamLabel, hasBall, onChange, onArm, onGiveBall, onClose }: Props) {
  const firstField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstField.current?.focus({ preventScroll: true });
  }, [player.id]);

  const right = anchor.x + 26 + WIDTH <= anchor.w;
  const left = right ? anchor.x + 26 : Math.max(0, anchor.x - 26 - WIDTH);
  const top = Math.max(4, Math.min(anchor.y - 48, anchor.h - 236));
  const arms: { kind: ArmKind; label: string; icon: typeof ArrowUpRight }[] = [
    { kind: "pass", label: "Pass", icon: ArrowUpRight },
    { kind: "press", label: "Press", icon: Zap },
    { kind: "run", label: "Run", icon: Footprints },
  ];

  return (
    <div
      role="dialog"
      aria-label={`Edit ${teamLabel} number ${player.number}`}
      data-testid="player-editor"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="absolute z-20 rounded-xl bg-white p-3 shadow-[0_12px_32px_rgba(27,46,34,0.28)] ring-1 ring-[var(--color-line)]"
      style={{ left, top, width: Math.min(WIDTH, anchor.w) }}
    >
      <div className="flex items-center gap-2">
        <span
          className="flex size-7 items-center justify-center rounded-full font-display text-[15px] font-bold"
          style={{ background: TEAM_FILL[player.team], color: TEAM_INK[player.team] }}
          aria-hidden
        >
          {player.number}
        </span>
        <span className="text-[13px] font-semibold">{teamLabel}</span>
        <button onClick={onClose} aria-label="Close player editor" className="ml-auto rounded p-1 text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)]">
          <X size={15} />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-[4.25rem_1fr] gap-2">
        <label className="text-[11px] text-[var(--color-ink-muted)]">
          Number
          <input
            ref={firstField}
            type="number"
            min={1}
            max={99}
            value={player.number}
            data-testid="edit-number"
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              if (n >= 1 && n <= 99) onChange({ number: n });
            }}
            className="mt-0.5 w-full rounded-md border border-[var(--color-line)] px-2 py-1 text-[14px] text-[var(--color-ink)] tabular"
          />
        </label>
        <label className="text-[11px] text-[var(--color-ink-muted)]">
          Short name
          <input
            value={player.name ?? ""}
            maxLength={20}
            placeholder="Shown under the token"
            data-testid="edit-name"
            onChange={(e) => onChange({ name: e.target.value })}
            className="mt-0.5 w-full rounded-md border border-[var(--color-line)] px-2 py-1 text-[14px] text-[var(--color-ink)]"
          />
        </label>
      </div>
      <label className="mt-2 block text-[11px] text-[var(--color-ink-muted)]">
        Role
        <input
          value={player.role}
          maxLength={24}
          list="role-ideas"
          placeholder="e.g. Invert FB, False 9"
          data-testid="edit-role"
          onChange={(e) => onChange({ role: e.target.value })}
          className="mt-0.5 w-full rounded-md border border-[var(--color-line)] px-2 py-1 text-[14px] text-[var(--color-ink)]"
        />
        <datalist id="role-ideas">
          {ROLE_IDEAS.map((r) => <option key={r} value={r} />)}
        </datalist>
      </label>

      <p className="mt-3 mb-1 text-[11px] text-[var(--color-ink-muted)]">Draw from this player, then click the target</p>
      <div className="grid grid-cols-4 gap-1">
        {arms.map(({ kind, label, icon: Icon }) => (
          <button
            key={kind}
            onClick={() => onArm(kind)}
            data-testid={`arm-${kind}`}
            className="flex flex-col items-center gap-0.5 rounded-md bg-[var(--color-panel)] py-1.5 text-[11px] font-medium hover:bg-[var(--color-paper)]"
          >
            <Icon size={15} aria-hidden />
            {label}
          </button>
        ))}
        <button
          onClick={onGiveBall}
          disabled={hasBall}
          data-testid="give-ball"
          className="flex flex-col items-center gap-0.5 rounded-md bg-[var(--color-panel)] py-1.5 text-[11px] font-medium hover:bg-[var(--color-paper)] disabled:opacity-40"
        >
          <CircleDot size={15} aria-hidden />
          {hasBall ? "On ball" : "Give ball"}
        </button>
      </div>
    </div>
  );
}
