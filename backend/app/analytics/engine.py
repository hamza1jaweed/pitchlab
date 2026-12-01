"""Frame-level analysis that ties xT, pitch control and pass evaluation together."""
import numpy as np

from ..geometry import XT_COLS, XT_ROWS, is_keeper
from ..schemas import (
    AnalyzeResponse, Ball, ControlSurface, Frame, Lane, Metrics, PassArrow, PassResult,
    Player, SequencePoint, Team, VoronoiCell,
)
from . import pitch_control as pc
from .passing import evaluate_pass
from .xt import oriented_grid, xt_at

DANGER_MIN_REWARD = 0.008
DANGER_MIN_P = 0.35


def _arrays(players: list[Player]) -> tuple[np.ndarray, np.ndarray]:
    if not players:
        return np.zeros((0, 2)), np.zeros((0, 2))
    pos = np.array([[p.x, p.y] for p in players], float)
    vel = np.array([[p.vx, p.vy] for p in players], float)
    return pos, vel


def _is_keeper(p: Player) -> bool:
    return is_keeper(p.role)


def resolve_attacking_team(players: list[Player], ball: Ball, requested: Team | None) -> Team:
    by_id = {p.id: p for p in players}
    if ball.owner_id in by_id:
        return by_id[ball.owner_id].team
    if requested:
        return requested
    if players:
        nearest = min(players, key=lambda p: (p.x - ball.x) ** 2 + (p.y - ball.y) ** 2)
        return nearest.team
    return "home"


def _ball_carrier(players: list[Player], ball: Ball, team: Team) -> Player | None:
    mates = [p for p in players if p.team == team]
    if not mates:
        return None
    for p in mates:
        if p.id == ball.owner_id:
            return p
    return min(mates, key=lambda p: (p.x - ball.x) ** 2 + (p.y - ball.y) ** 2)


def analyze(
    players: list[Player], ball: Ball, passes: list[PassArrow], requested: Team | None = None
) -> AnalyzeResponse:
    attacking = resolve_attacking_team(players, ball, requested)
    attacking_right = attacking == "home"
    home = [p for p in players if p.team == "home"]
    away = [p for p in players if p.team == "away"]
    home_pos, home_vel = _arrays(home)
    away_pos, away_vel = _arrays(away)

    grid = pc.control_grid(home_pos, home_vel, away_pos, away_vel)
    attack_grid = grid if attacking == "home" else 1 - grid

    attackers = home if attacking == "home" else away
    defenders = away if attacking == "home" else home
    opp_pos, opp_vel = _arrays(defenders)
    opp_outfield, _ = _arrays([p for p in defenders if not _is_keeper(p)])

    base = oriented_grid(attacking_right)
    rows_idx = ((np.arange(XT_ROWS) + 0.5) * pc.GRID_ROWS / XT_ROWS).astype(int)
    cols_idx = ((np.arange(XT_COLS) + 0.5) * pc.GRID_COLS / XT_COLS).astype(int)
    context = base * (0.55 + 0.45 * attack_grid[np.ix_(rows_idx, cols_idx)])

    all_pos, all_vel = _arrays(players)
    cells = pc.bounded_voronoi(pc.projected(all_pos, all_vel, pc.VORONOI_HORIZON)) if players else []
    voronoi = [
        VoronoiCell(player_id=p.id, team=p.team, polygon=poly, area=round(pc.polygon_area(poly), 1))
        for p, poly in zip(players, cells)
    ]
    home_area = sum(c.area for c in voronoi if c.team == "home")
    total_area = sum(c.area for c in voronoi) or 1.0

    by_id = {p.id: p for p in players}

    def run(start, end):
        return evaluate_pass(
            start, end, opp_pos, opp_vel, opp_outfield, attacking_right,
            pc.control_at(attack_grid, start[0], start[1]), pc.control_at(attack_grid, end[0], end[1]),
        )

    pass_results = []
    for arrow in passes:
        src = by_id.get(arrow.from_id)
        if src is None:
            continue
        dst = by_id.get(arrow.to_id) if arrow.to_id else None
        if dst is not None:
            end = (dst.x, dst.y)
        elif arrow.x2 is not None and arrow.y2 is not None:
            end = (arrow.x2, arrow.y2)
        else:
            continue
        start = (src.x, src.y)
        ev = run(start, end)
        pass_results.append(PassResult(
            id=arrow.id, from_id=arrow.from_id, to_id=arrow.to_id,
            start=[round(v, 2) for v in start], end=[round(v, 2) for v in end],
            p_success=round(ev.p_success, 3), xt_start=round(ev.xt_start, 4),
            xt_end=round(ev.xt_end, 4), xt_gain=round(ev.xt_gain, 4),
            lines_broken=ev.lines_broken, opponents_bypassed=ev.opponents_bypassed,
            line_breaking_score=round(ev.line_breaking_score, 3),
        ))

    lanes: list[Lane] = []
    carrier = _ball_carrier(players, ball, attacking)
    if carrier is not None:
        for mate in attackers:
            if mate.id == carrier.id:
                continue
            ev = run((carrier.x, carrier.y), (mate.x, mate.y))
            lanes.append(Lane(
                from_id=carrier.id, to_id=mate.id, p_success=round(ev.p_success, 3),
                xt_gain=round(ev.xt_gain, 4), xt_if_completed=round(ev.xt_end - ev.xt_start, 4),
                lines_broken=ev.lines_broken,
                dangerous=(ev.xt_end - ev.xt_start) >= DANGER_MIN_REWARD and ev.p_success >= DANGER_MIN_P,
            ))
        lanes.sort(key=lambda ln: ln.xt_gain, reverse=True)

    metrics = Metrics(
        net_xt_gain=round(sum(p.xt_gain for p in pass_results), 4),
        line_breaking_score=round(sum(p.line_breaking_score for p in pass_results), 3),
        home_control=round(float(grid.mean()), 4),
        home_voronoi_share=round(home_area / total_area, 4),
        dangerous_lanes=sum(1 for ln in lanes if ln.dangerous),
        ball_xt=round(xt_at(ball.x, ball.y, attacking_right), 4),
    )
    return AnalyzeResponse(
        attacking_team=attacking,
        xt_grid=np.round(base, 4).tolist(),
        xt_context=np.round(context, 4).tolist(),
        control=ControlSurface(cols=pc.GRID_COLS, rows=pc.GRID_ROWS, home=np.round(grid, 3).tolist()),
        voronoi=voronoi,
        passes=pass_results,
        lanes=lanes,
        metrics=metrics,
    )


def with_velocities(frames: list[Frame]) -> list[list[Player]]:
    """Derive velocity vectors from the displacement to the next frame when none are set."""
    out = []
    for i, frame in enumerate(frames):
        nxt = {p.id: p for p in frames[i + 1].players} if i + 1 < len(frames) else {}
        dt = max(frame.duration_ms / 1000, 0.2)
        players = []
        for p in frame.players:
            if (p.vx or p.vy) or p.id not in nxt:
                players.append(p)
                continue
            q = nxt[p.id]
            vx = float(np.clip((q.x - p.x) / dt, -9, 9))
            vy = float(np.clip((q.y - p.y) / dt, -9, 9))
            players.append(p.model_copy(update={"vx": round(vx, 2), "vy": round(vy, 2)}))
        out.append(players)
    return out


def analyze_sequence(frames: list[Frame]) -> list[SequencePoint]:
    points = []
    for i, (frame, players) in enumerate(zip(frames, with_velocities(frames))):
        res = analyze(players, frame.ball, frame.passes)
        points.append(SequencePoint(
            index=i, label=frame.label or f"Frame {i + 1}", attacking_team=res.attacking_team,
            net_xt_gain=res.metrics.net_xt_gain, line_breaking_score=res.metrics.line_breaking_score,
            home_control=res.metrics.home_control, ball_xt=res.metrics.ball_xt,
        ))
    return points
