import { CHART_TEAM, COLORS, fmtPct, fmtXt } from "../lib/pitch";
import type { Analysis, Player, ScenarioSummary } from "../lib/types";

interface Props {
  analysis: Analysis | null;
  players: Player[];
  scenario: ScenarioSummary | null;
  error: string | null;
}

function who(byId: Map<string, Player>, id: string | null) {
  if (!id) return "space";
  const p = byId.get(id);
  if (!p) return id;
  return `${p.number} ${p.name || p.role}`.trim();
}

export default function AnalyticsPanel({ analysis, players, scenario, error }: Props) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const m = analysis?.metrics;
  const attacking = analysis?.attacking_team ?? "home";
  const homeLabel = scenario?.home_label ?? "Home";
  const awayLabel = scenario?.away_label ?? "Away";
  const attackLabel = attacking === "home" ? homeLabel : awayLabel;
  const topLanes = [...(analysis?.lanes ?? [])].sort((a, b) => b.xt_gain - a.xt_gain).slice(0, 5);
  const hasPasses = Boolean(analysis?.passes.length);
  const control = m?.home_control ?? 0.5;

  return (
    <aside className="flex flex-col gap-5 lg:w-[20rem] shrink-0" aria-label="Live analysis">
      {error && (
        <p role="alert" className="rounded-md bg-[var(--color-threat)]/10 px-3 py-2 text-xs text-[var(--color-threat)]">
          Analysis unavailable: {error}. Check that the API is running on port 8000.
        </p>
      )}

      <section className="rounded-xl bg-[var(--color-panel)] p-4">
        <p className="flex items-center gap-1.5 text-xs text-[var(--color-ink-muted)]">
          <span className="inline-block size-2 rounded-full" style={{ background: CHART_TEAM[attacking] }} aria-hidden />
          {attackLabel} in possession
        </p>
        <h2 className="mt-3 text-[13px] font-medium text-[var(--color-ink-soft)]">Net xT gain</h2>
        <p
          data-testid="metric-net-xt"
          className={`font-display text-[56px] font-bold leading-[0.95] tabular ${m && m.net_xt_gain > 0 ? "text-[var(--color-threat)]" : "text-[var(--color-ink)]"}`}
        >
          {m ? (hasPasses ? fmtXt(m.net_xt_gain) : "0.000") : "–"}
        </p>
        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
          {analysis?.passes.length
            ? `From ${analysis.passes.length} drawn ${analysis.passes.length === 1 ? "pass" : "passes"}, weighted by completion odds`
            : "Draw a pass to measure the threat it adds"}
        </p>

        <div className="mt-5 flex items-baseline justify-between">
          <h2 className="text-[13px] font-medium text-[var(--color-ink-soft)]">Pitch control</h2>
          <p className="text-xs text-[var(--color-ink-muted)]">{m ? `Voronoi ${fmtPct(m.home_voronoi_share)}` : ""}</p>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between font-display font-bold tabular">
          <span className="text-[34px] leading-none" style={{ color: CHART_TEAM.home }} data-testid="metric-control">{m ? fmtPct(control) : "–"}</span>
          <span className="text-[22px] leading-none" style={{ color: CHART_TEAM.away }}>{m ? fmtPct(1 - control) : ""}</span>
        </div>
        <div className="mt-2 flex h-2 overflow-hidden rounded-full" role="img" aria-label={`${homeLabel} controls ${fmtPct(control)} of the pitch`}>
          <span style={{ width: `${control * 100}%`, background: COLORS.home }} />
          <span className="ml-0.5 flex-1" style={{ background: COLORS.away }} />
        </div>
        <div className="mt-1 flex justify-between text-xs text-[var(--color-ink-muted)]">
          <span>{homeLabel}</span>
          <span>{awayLabel}</span>
        </div>
      </section>

      <section>
        <div className="mb-1.5 flex items-baseline justify-between px-1">
          <h2 className="text-[13px] font-medium text-[var(--color-ink-soft)]">Top passing lanes</h2>
          <span className="flex gap-3 text-[11px] text-[var(--color-ink-muted)]" aria-hidden>
            <span className="w-9 text-right">Odds</span>
            <span className="w-12 text-right">+xT</span>
          </span>
        </div>
        <ol className="flex flex-col rounded-xl bg-[var(--color-panel)] py-1" data-testid="lane-list">
          {topLanes.map((l) => (
            <li key={l.to_id} className="flex items-center gap-2.5 px-3 py-1.5 text-[13px]">
              <span
                className={`inline-block h-1.5 w-5 shrink-0 rounded-full ${l.dangerous ? "bg-[var(--color-threat)]" : "bg-[var(--color-line)]"}`}
                aria-hidden
              />
              <span className="flex-1 truncate">
                {who(byId, l.to_id)}
                {l.dangerous && <span className="sr-only"> (dangerous lane)</span>}
              </span>
              <span className="w-9 text-right text-xs tabular text-[var(--color-ink-muted)]">{fmtPct(l.p_success)}</span>
              <span className="w-12 text-right font-semibold tabular">{fmtXt(l.xt_if_completed)}</span>
            </li>
          ))}
          {topLanes.length === 0 && <li className="px-3 py-2 text-xs text-[var(--color-ink-muted)]">Give a player the ball to rank their passing options.</li>}
        </ol>
        <p className="mt-1.5 px-1 text-[11px] leading-snug text-[var(--color-ink-muted)]">
          Ranked by risk-weighted gain. +xT is the threat added if the pass arrives.
          {topLanes.some((l) => l.dangerous) && (
            <span className="mt-1 flex items-center gap-1.5">
              <span className="inline-block h-1.5 w-4 rounded-full bg-[var(--color-threat)]" aria-hidden />
              Dangerous: adds 0.008+ xT and arrives at least 35% of the time
            </span>
          )}
        </p>
      </section>

      {analysis && analysis.passes.length > 0 && (
        <section>
          <h2 className="mb-1.5 px-1 text-[13px] font-medium text-[var(--color-ink-soft)]">Drawn passes</h2>
          <ul className="flex flex-col divide-y divide-[var(--color-line)] rounded-xl bg-[var(--color-panel)]" data-testid="pass-list">
            {analysis.passes.map((p) => (
              <li key={p.id} className="grid grid-cols-[1fr_auto] gap-x-3 px-3 py-2">
                <span className="truncate text-[13px] font-medium">{who(byId, p.from_id)} to {who(byId, p.to_id)}</span>
                <span className={`text-right font-display text-lg font-semibold leading-tight tabular ${p.xt_gain > 0 ? "text-[var(--color-threat)]" : "text-[var(--color-ink-muted)]"}`}>
                  {fmtXt(p.xt_gain)}
                </span>
                <span className="col-span-2 text-xs text-[var(--color-ink-muted)]">
                  {fmtPct(p.p_success)} completion{p.lines_broken > 0 ? `, breaks ${p.lines_broken} ${p.lines_broken === 1 ? "line" : "lines"}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
