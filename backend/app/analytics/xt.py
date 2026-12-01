"""Expected Threat surface built by value iteration over a 12x8 zone grid.

Coordinates are in metres on a 105x68 pitch with the attacking team moving
toward x = 105. Shot, goal and move probabilities come from smooth parametric
models so the surface is reproducible without an event dataset.
"""
from functools import lru_cache

import numpy as np

from ..geometry import GOAL_WIDTH, PITCH_LENGTH, PITCH_WIDTH, XT_COLS, XT_ROWS

CELL_W = PITCH_LENGTH / XT_COLS
CELL_H = PITCH_WIDTH / XT_ROWS


def _cell_centres() -> tuple[np.ndarray, np.ndarray]:
    xs = (np.arange(XT_COLS) + 0.5) * CELL_W
    ys = (np.arange(XT_ROWS) + 0.5) * CELL_H
    gx, gy = np.meshgrid(xs, ys)
    return gx, gy


def _goal_geometry(x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    dx = PITCH_LENGTH - x
    dy = y - PITCH_WIDTH / 2
    dist = np.hypot(dx, dy)
    half = GOAL_WIDTH / 2
    angle = np.abs(np.arctan2(dy + half, dx) - np.arctan2(dy - half, dx))
    return dist, angle


def shot_probability(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    dist, angle = _goal_geometry(x, y)
    return 0.62 / (1 + np.exp((dist - 17) / 4.5)) * np.clip(angle / 0.35, 0.15, 1.0)


def goal_probability(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    dist, angle = _goal_geometry(x, y)
    return 1 / (1 + np.exp(-(-1.35 + 1.9 * angle - 0.085 * dist)))


@lru_cache(maxsize=1)
def xt_grid() -> np.ndarray:
    """Return the (rows=8, cols=12) xT surface."""
    gx, gy = _cell_centres()
    px, py = gx.ravel(), gy.ravel()
    n = px.size

    s = shot_probability(px, py)
    g = goal_probability(px, py)
    m = 1 - s

    dx = px[None, :] - px[:, None]
    dy = py[None, :] - py[:, None]
    d = np.hypot(dx, dy)
    weight = np.exp(-d / 17.0) * (1 + 0.02 * np.clip(dx, -30, 30))
    weight[np.arange(n), np.arange(n)] *= 1.6
    transition = weight / weight.sum(axis=1, keepdims=True)
    success = 0.95 * np.exp(-d / 85.0) * (1 - 0.18 * (px[None, :] / PITCH_LENGTH) ** 2)
    move_matrix = transition * success

    xt = np.zeros(n)
    for _ in range(80):
        nxt = s * g + m * (move_matrix @ xt)
        if np.max(np.abs(nxt - xt)) < 1e-7:
            xt = nxt
            break
        xt = nxt
    return xt.reshape(XT_ROWS, XT_COLS)


def cell_of(x: float, y: float) -> tuple[int, int]:
    col = int(np.clip(x // CELL_W, 0, XT_COLS - 1))
    row = int(np.clip(y // CELL_H, 0, XT_ROWS - 1))
    return row, col


def xt_at(x: float, y: float, attacking_right: bool = True) -> float:
    if not attacking_right:
        x, y = PITCH_LENGTH - x, PITCH_WIDTH - y
    row, col = cell_of(x, y)
    return float(xt_grid()[row, col])


def oriented_grid(attacking_right: bool) -> np.ndarray:
    grid = xt_grid()
    return grid if attacking_right else grid[::-1, ::-1]
