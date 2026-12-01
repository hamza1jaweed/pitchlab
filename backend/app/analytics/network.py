"""Pass networks from a scenario's frames plus a reproducible synthetic possession log.

Tactical frames hold only the key passes of a phase, so each team's network is
filled out with passes sampled around the players' average positions: the
probability of a pass decays with distance and leans toward forward options.
"""
import zlib
from collections import Counter, defaultdict

import numpy as np

from ..geometry import PITCH_LENGTH, PITCH_WIDTH, is_keeper
from ..schemas import Frame, NetworkEdge, NetworkNode, Team, TeamNetwork
from .xt import xt_at

SYNTHETIC_PASSES = 150
FRAME_PASS_WEIGHT = 3
MIN_EDGE_COUNT = 3


def _goal_distance(x: float, y: float, attacking_right: bool) -> float:
    gx = PITCH_LENGTH if attacking_right else 0.0
    return float(np.hypot(gx - x, PITCH_WIDTH / 2 - y))


def is_progressive(start, end, attacking_right: bool) -> bool:
    d0 = _goal_distance(*start, attacking_right)
    d1 = _goal_distance(*end, attacking_right)
    return d1 <= 0.75 * d0 and abs(end[0] - start[0]) >= 8


def team_network(frames: list[Frame], team: Team, seed_key: str) -> TeamNetwork:
    attacking_right = team == "home"
    sums: dict[str, np.ndarray] = defaultdict(lambda: np.zeros(2))
    seen: Counter = Counter()
    meta: dict[str, tuple[int, str, str]] = {}
    for frame in frames:
        for p in frame.players:
            if p.team != team:
                continue
            sums[p.id] += (p.x, p.y)
            seen[p.id] += 1
            meta[p.id] = (p.number, p.role, p.name)
    ids = sorted(sums, key=lambda pid: meta[pid][0])
    if len(ids) < 2:
        return TeamNetwork(team=team, nodes=[], edges=[], total_passes=0, progressive_passes=0, xt_added=0.0)
    avg = {pid: sums[pid] / seen[pid] for pid in ids}

    events: list[tuple[str, str, tuple, tuple]] = []
    for frame in frames:
        pos = {p.id: (p.x, p.y) for p in frame.players}
        for arrow in frame.passes:
            if arrow.from_id in avg and arrow.to_id in avg:
                events.extend(
                    [(arrow.from_id, arrow.to_id, pos[arrow.from_id], pos[arrow.to_id])] * FRAME_PASS_WEIGHT
                )

    rng = np.random.default_rng(zlib.crc32(f"{seed_key}:{team}".encode()))
    coords = np.array([avg[pid] for pid in ids])
    direction = 1 if attacking_right else -1
    dx = (coords[None, :, 0] - coords[:, None, 0]) * direction
    dist = np.linalg.norm(coords[None, :, :] - coords[:, None, :], axis=2)
    weights = np.exp(-dist / 17.0) * (1 + 0.025 * np.clip(dx, -20, 25))
    np.fill_diagonal(weights, 0)
    weights /= weights.sum(axis=1, keepdims=True)
    centroid = coords.mean(axis=0)
    involvement = 1 / (1 + np.linalg.norm(coords - centroid, axis=1) / 20)
    keepers = np.array([is_keeper(meta[pid][1]) for pid in ids])
    involvement[keepers] *= 0.35
    involvement /= involvement.sum()
    for _ in range(SYNTHETIC_PASSES):
        i = rng.choice(len(ids), p=involvement)
        j = rng.choice(len(ids), p=weights[i])
        a = np.clip(coords[i] + rng.normal(0, 3.5, 2), [0, 0], [PITCH_LENGTH, PITCH_WIDTH])
        b = np.clip(coords[j] + rng.normal(0, 3.5, 2), [0, 0], [PITCH_LENGTH, PITCH_WIDTH])
        events.append((ids[i], ids[j], tuple(a), tuple(b)))

    made: Counter = Counter()
    received: Counter = Counter()
    pair: Counter = Counter()
    progressive: Counter = Counter()
    xt_added: defaultdict = defaultdict(float)
    for src, dst, a, b in events:
        made[src] += 1
        received[dst] += 1
        pair[tuple(sorted((src, dst)))] += 1
        if is_progressive(a, b, attacking_right):
            progressive[src] += 1
        xt_added[src] += max(0.0, xt_at(*b, attacking_right) - xt_at(*a, attacking_right))

    nodes = [
        NetworkNode(
            player_id=pid, number=meta[pid][0], role=meta[pid][1], name=meta[pid][2],
            x=round(float(avg[pid][0]), 2), y=round(float(avg[pid][1]), 2),
            touches=made[pid] + received[pid], passes_made=made[pid],
            progressive=progressive[pid], xt_added=round(xt_added[pid], 4),
        )
        for pid in ids
    ]
    edges = [
        NetworkEdge(source=a, target=b, count=c) for (a, b), c in pair.most_common() if c >= MIN_EDGE_COUNT
    ]
    return TeamNetwork(
        team=team, nodes=nodes, edges=edges, total_passes=len(events),
        progressive_passes=sum(progressive.values()), xt_added=round(sum(xt_added.values()), 4),
    )
