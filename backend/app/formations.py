"""Starting shapes for custom tactics.

Shapes are written for the home side attacking toward x = 105 and sit in their
own half, like a kick-off. The away side is the point mirror through the
centre spot, so both teams face each other.
"""
from .geometry import PITCH_LENGTH, PITCH_WIDTH
from .schemas import Ball, Frame, FormationTemplate, Player, Team

Shape = list[tuple[int, str, float, float]]

_BACK_FOUR: Shape = [(1, "GK", 5, 34), (3, "LB", 21, 9), (5, "LCB", 17, 25), (4, "RCB", 17, 43), (2, "RB", 21, 59)]
_BACK_THREE: Shape = [(1, "GK", 5, 34), (4, "LCB", 17, 19), (5, "CB", 15, 34), (6, "RCB", 17, 49)]

SHAPES: dict[str, tuple[str, str, Shape]] = {
    "4-3-3": ("4-3-3", "Single pivot, two eights, wide front three", _BACK_FOUR + [
        (6, "DM", 28, 34), (8, "LCM", 36, 23), (10, "RCM", 36, 45),
        (11, "LW", 47, 9), (9, "ST", 50, 34), (7, "RW", 47, 59),
    ]),
    "4-2-3-1": ("4-2-3-1", "Double pivot under a number 10", _BACK_FOUR + [
        (6, "LDM", 28, 27), (8, "RDM", 28, 41),
        (11, "LAM", 40, 12), (10, "CAM", 41, 34), (7, "RAM", 40, 56), (9, "ST", 50, 34),
    ]),
    "3-5-2": ("3-5-2", "Wing-backs and a strike partnership", _BACK_THREE + [
        (3, "LWB", 33, 6), (8, "LCM", 34, 23), (14, "DM", 28, 34), (10, "RCM", 34, 45), (2, "RWB", 33, 62),
        (9, "LST", 49, 28), (11, "RST", 49, 40),
    ]),
    "4-4-2": ("4-4-2", "Two banks of four, front two", _BACK_FOUR + [
        (11, "LM", 36, 9), (8, "LCM", 32, 27), (6, "RCM", 32, 41), (7, "RM", 36, 59),
        (10, "LST", 48, 29), (9, "RST", 48, 39),
    ]),
    "3-4-3": ("3-4-3", "Back three, flat midfield four, front three", _BACK_THREE + [
        (3, "LWB", 32, 7), (8, "LCM", 30, 27), (10, "RCM", 30, 41), (2, "RWB", 32, 61),
        (11, "LW", 46, 15), (9, "ST", 50, 34), (7, "RW", 46, 53),
    ]),
    "blank": ("Blank pitch", "Keeper in goal, ten players on the touchline to place yourself", [(1, "GK", 5, 34)] + [
        (n, "", 9 + 4 * i, 65.5) for i, n in enumerate(range(2, 12))
    ]),
}


def _players(team: Team, shape: Shape) -> list[Player]:
    prefix = "H" if team == "home" else "A"
    out = []
    for number, role, x, y in shape:
        if team == "away":
            x, y = PITCH_LENGTH - x, PITCH_WIDTH - y
        out.append(Player(id=f"{prefix}{number}", team=team, number=number, role=role, x=x, y=y))
    return out


def templates() -> list[FormationTemplate]:
    return [
        FormationTemplate(key=key, label=label, description=desc, players=_players("home", shape))
        for key, (label, desc, shape) in SHAPES.items()
    ]


def lineup(home: str, away: str) -> Frame:
    home_players = _players("home", SHAPES[home][2])
    away_players = _players("away", SHAPES[away][2])
    outfield = [p for p in home_players if p.role and p.role != "GK" and p.y < 62]
    owner = min(outfield, key=lambda p: (p.x - 16) ** 2 + (p.y - 34) ** 2) if outfield else home_players[0]
    return Frame(
        label="Starting shape",
        players=home_players + away_players,
        ball=Ball(x=owner.x, y=owner.y, owner_id=owner.id),
    )
