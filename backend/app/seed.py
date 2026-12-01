"""Three pre-built tactical phases loaded on first boot.

Pitch is 105 x 68 m. Home always attacks toward x = 105; y = 0 is the top
touchline, which is the home side's left.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import FrameRow, Scenario

Roster = list[tuple[int, str, float, float]]
Positions = dict[str, tuple[float, float]]


def _ids(prefix: str, roster: Roster) -> Positions:
    return {f"{prefix}{num}": (x, y) for num, _, x, y in roster}


def _step(prev: Positions, moves: Positions) -> Positions:
    nxt = dict(prev)
    nxt.update(moves)
    return nxt


def _players(home: Roster, away: Roster, pos: Positions) -> list[dict]:
    out = []
    for team, prefix, roster in (("home", "H", home), ("away", "A", away)):
        for num, role, _, _ in roster:
            pid = f"{prefix}{num}"
            x, y = pos[pid]
            out.append({"id": pid, "team": team, "number": num, "role": role, "x": x, "y": y, "vx": 0.0, "vy": 0.0})
    return out


def _frame(home, away, pos, label, owner, passes=(), annotations=(), duration=1500) -> dict:
    bx, by = pos[owner]
    return {
        "label": label,
        "duration_ms": duration,
        "players": _players(home, away, pos),
        "ball": {"x": bx, "y": by, "owner_id": owner},
        "passes": [
            {"id": f"p{i}", "from_id": a, "to_id": b, "x2": None, "y2": None} for i, (a, b) in enumerate(passes)
        ],
        "annotations": [
            {"id": f"n{i}", "kind": kind, "team": team, "points": list(pts)}
            for i, (kind, team, pts) in enumerate(annotations)
        ],
    }


def _box_build_up() -> dict:
    home: Roster = [
        (1, "GK", 5, 34), (5, "LCB", 16, 14), (4, "CB", 13, 34), (2, "RCB", 16, 54),
        (6, "LDM", 27, 27), (8, "RDM", 27, 41), (10, "LAM", 43, 24), (17, "RAM", 43, 45),
        (11, "LW", 52, 4), (9, "ST", 58, 34), (7, "RW", 52, 64),
    ]
    away: Roster = [
        (1, "GK", 100, 34), (2, "RB", 68, 9), (5, "RCB", 74, 25), (4, "LCB", 74, 43), (3, "LB", 68, 59),
        (6, "DM", 56, 34), (8, "RCM", 44, 22), (10, "LCM", 44, 46),
        (7, "RW", 25, 15), (9, "ST", 20, 31), (11, "LW", 25, 53),
    ]
    f1 = {**_ids("H", home), **_ids("A", away)}
    f2 = _step(f1, {
        "H6": (29, 28), "H4": (14, 34), "H17": (42, 40), "H10": (46, 22), "H9": (60, 33),
        "A9": (18, 33), "A8": (34, 26), "A7": (21, 18), "A11": (23, 50), "A6": (53, 33), "A10": (37, 47),
        "A2": (66, 10), "A5": (72, 25), "A4": (72, 42), "A3": (66, 57),
    })
    f3 = _step(f2, {
        "H17": (46, 40), "H9": (64, 34), "H7": (70, 64), "H10": (55, 22), "H11": (62, 5),
        "H8": (33, 42), "H6": (31, 30), "H5": (22, 15), "H2": (22, 52),
        "A6": (51, 37), "A2": (66, 11), "A5": (70, 26), "A4": (69, 41), "A3": (64, 53),
        "A8": (37, 28), "A10": (40, 46), "A9": (25, 34), "A7": (28, 18), "A11": (30, 50),
    })
    f4 = _step(f3, {
        "H7": (80, 60), "H9": (90, 40), "H10": (80, 24), "H17": (66, 44), "H11": (76, 8),
        "H8": (45, 42), "H6": (42, 30),
        "A3": (78, 57), "A4": (86, 45), "A5": (86, 30), "A2": (84, 14), "A6": (68, 42),
        "A10": (60, 48), "A8": (55, 30), "A1": (101, 36), "A9": (40, 34), "A7": (44, 20), "A11": (46, 52),
    })
    f5 = _step(f4, {
        "H9": (93, 38), "H7": (84, 58), "H10": (86, 26), "H17": (74, 42),
        "A4": (91, 43), "A5": (90, 32), "A3": (84, 56), "A1": (102, 35),
    })
    frames = [
        _frame(home, away, f1, "Centre-back on the ball, 4-3-3 press triggers", "H4",
               passes=[("H4", "H6")],
               annotations=[("press", "away", (20, 31, 15, 33)), ("press", "away", (25, 15, 18, 15)),
                            ("press", "away", (44, 22, 32, 26))]),
        _frame(home, away, f2, "Pivot receives on the half-turn", "H6",
               passes=[("H6", "H17")],
               annotations=[("press", "away", (34, 26, 30, 28)), ("zone", "home", (36, 16, 56, 50))]),
        _frame(home, away, f3, "Box midfielder breaks the second line", "H17",
               passes=[("H17", "H7")],
               annotations=[("run", "home", (64, 34, 86, 38)), ("run", "home", (70, 64, 80, 60))]),
        _frame(home, away, f4, "Winger drives at the full-back", "H7",
               passes=[("H7", "H9")],
               annotations=[("run", "home", (80, 24, 86, 26))]),
        _frame(home, away, f5, "Striker finishes inside the box", "H9", duration=1200),
    ]
    return {
        "slug": "high-press-vs-box-build-up",
        "title": "4-3-3 High Press vs. 3-2-5 Box Midfield Build-Up",
        "description": "A 4-3-3 presses with curved runs from the front three while a 3-2-5 uses its "
                       "box midfield to find the free man between the lines.",
        "home_label": "Box build-up", "away_label": "High press",
        "home_formation": "3-2-5", "away_formation": "4-3-3",
        "frames": frames,
    }


def _diamond_counter() -> dict:
    home: Roster = [
        (1, "GK", 5, 34), (23, "LB", 20, 10), (4, "LCB", 15, 27), (22, "RCB", 15, 42), (2, "RB", 20, 58),
        (18, "DM", 27, 33), (8, "LCM", 30, 18), (15, "RCM", 32, 50), (5, "CAM", 40, 34),
        (7, "LS", 50, 22), (11, "RS", 50, 46),
    ]
    away: Roster = [
        (1, "GK", 92, 34), (4, "RCB", 58, 22), (5, "LCB", 58, 46), (2, "RB", 34, 6), (3, "LB", 32, 62),
        (6, "DM", 48, 34), (8, "RCM", 36, 24), (10, "LCM", 31, 41),
        (7, "RW", 22, 13), (9, "ST", 18, 31), (11, "LW", 24, 55),
    ]
    f1 = {**_ids("H", home), **_ids("A", away)}
    f2 = _step(f1, {
        "H18": (28, 33), "H5": (44, 36), "H7": (62, 19), "H11": (64, 48), "H8": (38, 20), "H15": (40, 52),
        "A6": (50, 30), "A4": (63, 25), "A5": (63, 44), "A8": (40, 28), "A10": (36, 40),
        "A9": (24, 32), "A7": (28, 14), "A11": (30, 54), "A2": (40, 8), "A3": (38, 60), "A1": (96, 34),
    })
    f3 = _step(f2, {
        "H11": (72, 46), "H7": (82, 18), "H5": (60, 36), "H15": (56, 54), "H8": (50, 22), "H18": (36, 33),
        "A4": (72, 32), "A5": (76, 42), "A6": (60, 32), "A3": (60, 60), "A2": (52, 10),
        "A8": (50, 28), "A10": (48, 42), "A9": (34, 32), "A1": (99, 34),
    })
    f4 = _step(f3, {
        "H7": (88, 22), "H11": (92, 44), "H5": (89, 34), "H15": (72, 52), "H8": (66, 22),
        "A4": (93, 24), "A5": (94, 41), "A6": (72, 34), "A3": (76, 58), "A2": (68, 12),
        "A8": (62, 28), "A10": (62, 42), "A1": (100, 33),
    })
    f5 = _step(f4, {
        "H5": (90, 35), "H7": (92, 24), "H11": (95, 43),
        "A4": (92, 29), "A5": (95, 40), "A6": (78, 35), "A1": (101, 34),
    })
    frames = [
        _frame(home, away, f1, "Regista wins it back in front of the defence", "H18",
               passes=[("H18", "H5")],
               annotations=[("run", "home", (50, 22, 62, 19)), ("run", "home", (50, 46, 64, 48))]),
        _frame(home, away, f2, "Strikers split the centre-backs", "H5",
               passes=[("H5", "H11")],
               annotations=[("run", "home", (62, 19, 82, 18)), ("run", "home", (44, 36, 60, 36))]),
        _frame(home, away, f3, "Diagonal ball in behind the high line", "H11",
               passes=[("H11", "H7")],
               annotations=[("run", "home", (60, 36, 80, 36)), ("run", "home", (72, 46, 90, 42))]),
        _frame(home, away, f4, "Cut-back for the arriving number ten", "H7",
               passes=[("H7", "H5")]),
        _frame(home, away, f5, "First-time finish from the penalty spot", "H5", duration=1200),
    ]
    return {
        "slug": "real-madrid-diamond-counter",
        "title": "Real Madrid 4-3-1-2 Diamond Quick Transition",
        "description": "The diamond regains possession centrally and goes vertical in four passes, "
                       "with both strikers splitting wide to stretch a committed back line.",
        "home_label": "Real Madrid diamond", "away_label": "Possession side",
        "home_formation": "4-3-1-2", "away_formation": "2-3-5",
        "frames": frames,
    }


def _low_block() -> dict:
    home: Roster = [
        (1, "GK", 30, 34), (4, "LCB", 50, 22), (5, "RCB", 50, 46),
        (3, "LB", 60, 24), (6, "DM", 58, 34), (2, "RB", 60, 44),
        (11, "LW", 80, 4), (10, "LHS", 80, 21), (9, "ST", 86, 34), (8, "RHS", 80, 47), (7, "RW", 80, 64),
    ]
    away: Roster = [
        (1, "GK", 101, 34), (2, "RWB", 90, 9), (5, "RCB", 93, 23), (4, "CB", 94, 34), (15, "LCB", 93, 45),
        (3, "LWB", 90, 59), (7, "RM", 79, 13), (8, "RCM", 81, 28), (6, "LCM", 81, 40), (11, "LM", 79, 55),
        (9, "ST", 66, 34),
    ]
    f1 = {**_ids("H", home), **_ids("A", away)}
    f2 = _step(f1, {
        "H3": (63, 22), "H6": (60, 32), "H11": (82, 5), "H10": (84, 20),
        "A7": (75, 13), "A8": (79, 25), "A6": (80, 37), "A11": (79, 50), "A9": (66, 28),
        "A2": (89, 8), "A5": (92, 20), "A4": (94, 31), "A15": (93, 42), "A3": (91, 54),
    })
    f3 = _step(f2, {
        "H11": (84, 6), "H10": (89, 19), "H3": (66, 20), "H9": (88, 32),
        "A2": (86, 9), "A8": (86, 22), "A7": (78, 10), "A5": (92, 19), "A4": (93, 29),
        "A6": (82, 33), "A9": (69, 24),
    })
    f4 = _step(f3, {
        "H11": (82, 6), "H10": (86, 20), "H3": (66, 20), "H2": (62, 46), "H8": (82, 48), "H7": (84, 63),
        "A2": (88, 9), "A8": (83, 25), "A9": (66, 26), "A11": (80, 52), "A6": (81, 38),
    })
    f5 = _step(f4, {
        "H2": (64, 46), "H7": (86, 63), "H8": (88, 47), "H9": (90, 36), "H3": (62, 24),
        "A3": (88, 60), "A11": (82, 56), "A6": (84, 44), "A15": (93, 46), "A4": (94, 36),
        "A8": (81, 30), "A7": (80, 16), "A5": (93, 25), "A2": (90, 12), "A9": (70, 34),
    })
    half_spaces = [("zone", "away", (82, 14, 98, 26)), ("zone", "away", (82, 42, 98, 54))]
    frames = [
        _frame(home, away, f1, "5-4-1 sets its block, half-spaces screened", "H6",
               passes=[("H6", "H3")],
               annotations=[*half_spaces, ("press", "away", (66, 34, 64, 30))]),
        _frame(home, away, f2, "Ball goes wide; block shifts as a unit", "H3",
               passes=[("H3", "H11")], annotations=half_spaces),
        _frame(home, away, f3, "Wing-back jumps, central midfielder drops into the channel", "H11",
               passes=[("H11", "H3")],
               annotations=[*half_spaces, ("press", "away", (88, 8, 85, 6)), ("press", "away", (79, 25, 86, 22)),
                            ("run", "home", (84, 20, 90, 18))]),
        _frame(home, away, f4, "Recycle and switch to the far side", "H3",
               passes=[("H3", "H2")], annotations=half_spaces),
        _frame(home, away, f5, "Far-side wing-back steps out to close the cross", "H2",
               passes=[("H2", "H7")],
               annotations=[*half_spaces, ("press", "away", (90, 59, 88, 61))]),
    ]
    return {
        "slug": "low-block-541-half-spaces",
        "title": "Low-Block 5-4-1 Defending Half-Spaces",
        "description": "A deep 5-4-1 protects the half-spaces: wing-backs jump to wide receivers "
                       "while the nearest central midfielder drops into the channel behind them.",
        "home_label": "2-3-5 attack", "away_label": "5-4-1 low block",
        "home_formation": "2-3-5", "away_formation": "5-4-1",
        "frames": frames,
    }


SEED_SCENARIOS = (_box_build_up, _diamond_counter, _low_block)


def build_scenario(data: dict, is_seed: bool) -> Scenario:
    scenario = Scenario(
        slug=data["slug"], title=data["title"], description=data["description"],
        home_label=data["home_label"], away_label=data["away_label"],
        home_formation=data["home_formation"], away_formation=data["away_formation"], is_seed=is_seed,
    )
    scenario.frames = [FrameRow(index=i, **frame) for i, frame in enumerate(data["frames"])]
    return scenario


def seed(session: Session) -> int:
    added = 0
    for factory in SEED_SCENARIOS:
        data = factory()
        if session.scalar(select(Scenario).where(Scenario.slug == data["slug"])) is None:
            session.add(build_scenario(data, is_seed=True))
            added += 1
    session.commit()
    return added
