"""Pass evaluation: interception risk, contextual xT gain and line-breaking."""
from dataclasses import dataclass

import numpy as np

from ..geometry import PITCH_LENGTH
from .pitch_control import MAX_SPEED, REACTION_TIME
from .xt import xt_at

BALL_SPEED = 15.0
INTERCEPT_SIGMA = 0.45
LINE_GAP = 7.0


@dataclass
class PassEval:
    p_success: float
    xt_start: float
    xt_end: float
    xt_gain: float
    lines_broken: int
    opponents_bypassed: int
    line_breaking_score: float


def success_probability(start, end, opp_pos: np.ndarray, opp_vel: np.ndarray) -> float:
    start = np.asarray(start, float)
    end = np.asarray(end, float)
    seg = end - start
    length = float(np.linalg.norm(seg))
    if length < 0.5 or len(opp_pos) == 0:
        return 0.98
    samples = np.linspace(0.1, 0.85, 12)
    points = start + samples[:, None] * seg
    t_ball = samples * length / BALL_SPEED
    origin = opp_pos + opp_vel * REACTION_TIME * 0.5
    d = np.linalg.norm(points[None, :, :] - origin[:, None, :], axis=2)
    t_opp = REACTION_TIME + np.maximum(d - 1.5, 0) / MAX_SPEED
    p_cut = 1 / (1 + np.exp(-(t_ball[None, :] - t_opp) / INTERCEPT_SIGMA))
    per_opp = p_cut.max(axis=1)
    distance_penalty = np.exp(-max(length - 30, 0) / 70)
    return float(np.clip(np.prod(1 - 0.7 * per_opp) * 0.97 * distance_penalty, 0.02, 0.98))


def defensive_lines(opp_pos: np.ndarray, attacking_right: bool) -> list[np.ndarray]:
    """Group outfield opponents into lines by depth (goalkeeper excluded upstream)."""
    if len(opp_pos) == 0:
        return []
    depth = opp_pos[:, 0] if attacking_right else PITCH_LENGTH - opp_pos[:, 0]
    order = np.argsort(depth)
    lines, current = [], [order[0]]
    for a, b in zip(order[:-1], order[1:]):
        if depth[b] - depth[a] > LINE_GAP:
            lines.append(opp_pos[current]); current = [b]
        else:
            current.append(b)
    lines.append(opp_pos[current])
    return [ln for ln in lines if len(ln) >= 2]


def lines_broken(start, end, lines: list[np.ndarray], attacking_right: bool) -> int:
    sign = 1 if attacking_right else -1
    count = 0
    for line in lines:
        lx = float(line[:, 0].mean())
        if sign * (start[0] - lx) < 0 < sign * (end[0] - lx):
            t = (lx - start[0]) / (end[0] - start[0])
            y_cross = start[1] + t * (end[1] - start[1])
            ys = line[:, 1]
            if ys.min() - 4 <= y_cross <= ys.max() + 4:
                count += 1
    return count


def bypassed(start, end, opp_pos: np.ndarray, attacking_right: bool) -> int:
    if len(opp_pos) == 0:
        return 0
    sign = 1 if attacking_right else -1
    xs = opp_pos[:, 0]
    return int(np.sum((sign * (xs - start[0]) > 0) & (sign * (end[0] - xs) > 0)))


def evaluate_pass(start, end, opp_pos, opp_vel, opp_outfield, attacking_right, control_start, control_end) -> PassEval:
    p = success_probability(start, end, opp_pos, opp_vel)
    xs = xt_at(start[0], start[1], attacking_right) * (0.55 + 0.45 * control_start)
    xe = xt_at(end[0], end[1], attacking_right) * (0.55 + 0.45 * control_end)
    mid = (np.asarray(start) + np.asarray(end)) / 2
    turnover_cost = 0.5 * xt_at(mid[0], mid[1], not attacking_right)
    gain = p * (xe - xs) - (1 - p) * turnover_cost
    lines = defensive_lines(opp_outfield, attacking_right)
    lb = lines_broken(start, end, lines, attacking_right)
    bp = bypassed(start, end, opp_outfield, attacking_right)
    score = p * (lb + 0.15 * bp)
    return PassEval(p, xs, xe, gain, lb, bp, score)
