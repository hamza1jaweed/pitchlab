"""Space control: velocity-projected Voronoi cells and a time-to-intercept grid."""
import numpy as np
from scipy.spatial import Voronoi

from ..geometry import PITCH_LENGTH, PITCH_WIDTH

REACTION_TIME = 0.7
MAX_SPEED = 7.8
CONTROL_SIGMA = 0.45
VORONOI_HORIZON = 0.5
GRID_COLS = 42
GRID_ROWS = 27


def projected(positions: np.ndarray, velocities: np.ndarray, horizon: float) -> np.ndarray:
    pts = positions + velocities * horizon
    pts[:, 0] = np.clip(pts[:, 0], 0.01, PITCH_LENGTH - 0.01)
    pts[:, 1] = np.clip(pts[:, 1], 0.01, PITCH_WIDTH - 0.01)
    return pts


def _dedupe(points: np.ndarray) -> np.ndarray:
    out = points.copy()
    seen: dict[tuple[float, float], int] = {}
    for i, (x, y) in enumerate(out):
        key = (round(float(x), 2), round(float(y), 2))
        if key in seen:
            seen[key] += 1
            out[i] += 0.05 * seen[key]
        else:
            seen[key] = 0
    return out


def bounded_voronoi(points: np.ndarray) -> list[list[list[float]]]:
    """Exact Voronoi cells clipped to the pitch, via reflection across each touchline."""
    if len(points) == 0:
        return []
    if len(points) == 1:
        return [[[0, 0], [PITCH_LENGTH, 0], [PITCH_LENGTH, PITCH_WIDTH], [0, PITCH_WIDTH]]]
    pts = _dedupe(points)
    left = pts.copy(); left[:, 0] = -left[:, 0]
    right = pts.copy(); right[:, 0] = 2 * PITCH_LENGTH - right[:, 0]
    top = pts.copy(); top[:, 1] = -top[:, 1]
    bottom = pts.copy(); bottom[:, 1] = 2 * PITCH_WIDTH - bottom[:, 1]
    vor = Voronoi(np.vstack([pts, left, right, top, bottom]))
    cells = []
    for i in range(len(pts)):
        region = vor.regions[vor.point_region[i]]
        verts = vor.vertices[[v for v in region if v >= 0]]
        verts[:, 0] = np.clip(verts[:, 0], 0, PITCH_LENGTH)
        verts[:, 1] = np.clip(verts[:, 1], 0, PITCH_WIDTH)
        centre = verts.mean(axis=0)
        order = np.argsort(np.arctan2(verts[:, 1] - centre[1], verts[:, 0] - centre[0]))
        cells.append(np.round(verts[order], 2).tolist())
    return cells


def polygon_area(poly: list[list[float]]) -> float:
    if len(poly) < 3:
        return 0.0
    arr = np.asarray(poly)
    x, y = arr[:, 0], arr[:, 1]
    return float(0.5 * abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))))


def arrival_times(positions: np.ndarray, velocities: np.ndarray, targets: np.ndarray) -> np.ndarray:
    """Seconds for each player (rows) to reach each target (cols)."""
    start = positions + velocities * REACTION_TIME
    d = np.linalg.norm(targets[None, :, :] - start[:, None, :], axis=2)
    return REACTION_TIME + d / MAX_SPEED


def control_probability(t_home: np.ndarray, t_away: np.ndarray) -> np.ndarray:
    """Probability the home side controls a point, from each side's fastest arrival."""
    k = np.pi / np.sqrt(3) / CONTROL_SIGMA
    return 1 / (1 + np.exp(-k * (t_away - t_home)))


def control_grid(home_pos, home_vel, away_pos, away_vel) -> np.ndarray:
    xs = (np.arange(GRID_COLS) + 0.5) * PITCH_LENGTH / GRID_COLS
    ys = (np.arange(GRID_ROWS) + 0.5) * PITCH_WIDTH / GRID_ROWS
    gx, gy = np.meshgrid(xs, ys)
    targets = np.column_stack([gx.ravel(), gy.ravel()])
    big = np.full(len(targets), 99.0)
    t_home = arrival_times(home_pos, home_vel, targets).min(axis=0) if len(home_pos) else big
    t_away = arrival_times(away_pos, away_vel, targets).min(axis=0) if len(away_pos) else big
    return control_probability(t_home, t_away).reshape(GRID_ROWS, GRID_COLS)


def control_at(grid: np.ndarray, x: float, y: float) -> float:
    col = int(np.clip(x / PITCH_LENGTH * GRID_COLS, 0, GRID_COLS - 1))
    row = int(np.clip(y / PITCH_WIDTH * GRID_ROWS, 0, GRID_ROWS - 1))
    return float(grid[row, col])
