import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_TEAM, COLORS, PITCH_LENGTH, PITCH_WIDTH, TEAM_FILL, TEAM_INK } from "../lib/pitch";
import type { PassNetwork, ScenarioSummary, TeamNetwork } from "../lib/types";

interface Props {
  network: PassNetwork | null;
  scenario: ScenarioSummary | null;
  loading: boolean;
}

function PitchLines() {
  const c = PITCH_WIDTH / 2;
  return (
    <g fill="none" stroke="rgba(244,247,242,0.8)" strokeWidth={0.3}>
      <rect x={0} y={0} width={PITCH_LENGTH} height={PITCH_WIDTH} />
      <line x1={PITCH_LENGTH / 2} y1={0} x2={PITCH_LENGTH / 2} y2={PITCH_WIDTH} />
      <circle cx={PITCH_LENGTH / 2} cy={c} r={9.15} />
      <rect x={0} y={c - 20.16} width={16.5} height={40.32} />
      <rect x={PITCH_LENGTH - 16.5} y={c - 20.16} width={16.5} height={40.32} />
      <rect x={0} y={c - 9.16} width={5.5} height={18.32} />
      <rect x={PITCH_LENGTH - 5.5} y={c - 9.16} width={5.5} height={18.32} />
    </g>
  );
}

function NetworkPitch({ net, label }: { net: TeamNetwork; label: string }) {
  const pos = new Map(net.nodes.map((n) => [n.player_id, n]));
  const maxTouches = Math.max(...net.nodes.map((n) => n.touches), 1);
  const maxEdge = Math.max(...net.edges.map((e) => e.count), 1);
  const fill = TEAM_FILL[net.team];
  return (
    <figure className="min-w-0">
      <svg
        viewBox={`-3 -3 ${PITCH_LENGTH + 6} ${PITCH_WIDTH + 6}`}
        className="w-full rounded-[10px] bg-[var(--color-turf)]"
        role="img"
        aria-label={`${label} pass network: ${net.nodes.length} players, ${net.edges.length} passing links`}
        data-testid={`network-${net.team}`}
      >
        <PitchLines />
        {net.edges.map((e) => {
          const a = pos.get(e.source);
          const b = pos.get(e.target);
          if (!a || !b) return null;
          const w = 0.25 + 1.6 * (e.count / maxEdge);
          return (
            <line key={`${e.source}-${e.target}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={COLORS.chalk} strokeOpacity={0.25 + 0.6 * (e.count / maxEdge)} strokeWidth={w} strokeLinecap="round">
              <title>{`${a.number} and ${b.number}: ${e.count} passes`}</title>
            </line>
          );
        })}
        {net.nodes.map((n) => {
          const r = 1.4 + 2.2 * Math.sqrt(n.touches / maxTouches);
          return (
            <g key={n.player_id}>
              <circle data-node={n.player_id} cx={n.x} cy={n.y} r={r} fill={fill} stroke={net.team === "home" ? "#fff" : COLORS.ink} strokeWidth={0.3}>
                <title>{`${n.number} ${n.name || n.role}: ${n.touches} touches, ${n.progressive} progressive passes`}</title>
              </circle>
              <text x={n.x} y={n.y + 0.1} textAnchor="middle" dominantBaseline="middle" fontSize={2.2} fontWeight={700} fill={TEAM_INK[net.team]} style={{ fontFamily: "var(--font-display)", pointerEvents: "none" }}>
                {n.number}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="font-display text-lg font-semibold">{label}</span>
        <span className="text-xs text-[var(--color-ink-muted)] tabular">
          {net.total_passes} passes, {net.progressive_passes} progressive, xT added {net.xt_added.toFixed(2)}
        </span>
      </figcaption>
    </figure>
  );
}

function ProgressiveChart({ net, label }: { net: TeamNetwork; label: string }) {
  const data = [...net.nodes]
    .sort((a, b) => b.progressive - a.progressive)
    .slice(0, 8)
    .map((n) => ({ name: `${n.number} ${n.name || n.role}`.trim(), progressive: n.progressive, xt: n.xt_added }));
  return (
    <div className="rounded-lg bg-[var(--color-panel)] p-3">
      <h3 className="text-xs text-[var(--color-ink-muted)] mb-1">{label}: progressive passes by player</h3>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 4 }}>
            <CartesianGrid horizontal={false} stroke="#dde2d9" />
            <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6b7b70" }} />
            <YAxis type="category" dataKey="name" width={64} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#1b2e22" }} />
            <Tooltip
              cursor={{ fill: "rgba(27,46,34,0.06)" }}
              contentStyle={{ borderRadius: 8, border: "1px solid #cfd6cb", fontSize: 12 }}
              formatter={(v: number, _n, item) => [`${v} (xT added ${item.payload.xt.toFixed(3)})`, "Progressive passes"]}
            />
            <Bar dataKey="progressive" fill={CHART_TEAM[net.team]} radius={[0, 4, 4, 0]} barSize={12} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default function PassNetworkView({ network, scenario, loading }: Props) {
  if (!network) {
    return <p className="py-20 text-center text-[var(--color-ink-muted)]">{loading ? "Building pass networks…" : "Pick a scenario to see its pass networks."}</p>;
  }
  const home = scenario?.home_label ?? "Home";
  const away = scenario?.away_label ?? "Away";
  return (
    <div className="flex flex-col gap-5" data-testid="pass-network-view">
      <p className="text-[13px] text-[var(--color-ink-soft)] max-w-[70ch]">
        Nodes sit at each player's average position across the sequence and grow with touches. Links thicken with
        pass volume. Home attacks left to right, away right to left. The key passes from the frames are combined
        with a simulated possession log, so the networks change as you edit the board.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <NetworkPitch net={network.home} label={home} />
        <NetworkPitch net={network.away} label={away} />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <ProgressiveChart net={network.home} label={home} />
        <ProgressiveChart net={network.away} label={away} />
      </div>
    </div>
  );
}
