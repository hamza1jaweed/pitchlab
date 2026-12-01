PITCH_LENGTH = 105.0
PITCH_WIDTH = 68.0
GOAL_WIDTH = 7.32
XT_COLS = 12
XT_ROWS = 8

KEEPER_ROLES = {"GK", "KEEPER", "GOALKEEPER", "SWEEPER KEEPER"}


def is_keeper(role: str) -> bool:
    return role.strip().upper() in KEEPER_ROLES
