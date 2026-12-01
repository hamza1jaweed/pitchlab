from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

Team = Literal["home", "away"]


class Player(BaseModel):
    id: str
    team: Team
    number: int = Field(ge=1, le=99)
    role: str = Field(default="", max_length=24)
    name: str = Field(default="", max_length=20)
    x: float = Field(ge=-5, le=110)
    y: float = Field(ge=-5, le=73)
    vx: float = 0.0
    vy: float = 0.0


class Ball(BaseModel):
    x: float
    y: float
    owner_id: Optional[str] = None


class PassArrow(BaseModel):
    id: str
    from_id: str
    to_id: Optional[str] = None
    x2: Optional[float] = None
    y2: Optional[float] = None


class Annotation(BaseModel):
    id: str
    kind: Literal["press", "run", "zone"]
    team: Team = "home"
    points: list[float] = Field(min_length=4, max_length=4)


class Frame(BaseModel):
    label: str = ""
    duration_ms: int = Field(default=1400, ge=200, le=10000)
    players: list[Player]
    ball: Ball
    passes: list[PassArrow] = []
    annotations: list[Annotation] = []


class ScenarioSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    slug: str
    title: str
    description: str
    home_label: str
    away_label: str
    home_formation: str
    away_formation: str
    is_seed: bool
    frame_count: int
    updated_at: datetime


class ScenarioOut(ScenarioSummary):
    frames: list[Frame]


class ScenarioCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    home_label: str = Field(default="Home", max_length=60)
    away_label: str = Field(default="Away", max_length=60)
    home_formation: str = Field(default="", max_length=30)
    away_formation: str = Field(default="", max_length=30)
    frames: list[Frame] = Field(min_length=1)


class FormationTemplate(BaseModel):
    key: str
    label: str
    description: str
    players: list[Player]


class LineupRequest(BaseModel):
    home: str = "4-3-3"
    away: str = "4-4-2"


class FramesUpdate(BaseModel):
    frames: list[Frame] = Field(min_length=1)


class AnalyzeRequest(BaseModel):
    players: list[Player]
    ball: Ball
    passes: list[PassArrow] = []
    attacking_team: Optional[Team] = None


class PassResult(BaseModel):
    id: str
    from_id: str
    to_id: Optional[str]
    start: list[float]
    end: list[float]
    p_success: float
    xt_start: float
    xt_end: float
    xt_gain: float
    lines_broken: int
    opponents_bypassed: int
    line_breaking_score: float


class Lane(BaseModel):
    from_id: str
    to_id: str
    p_success: float
    xt_gain: float
    xt_if_completed: float
    lines_broken: int
    dangerous: bool


class VoronoiCell(BaseModel):
    player_id: str
    team: Team
    polygon: list[list[float]]
    area: float


class ControlSurface(BaseModel):
    cols: int
    rows: int
    home: list[list[float]]


class Metrics(BaseModel):
    net_xt_gain: float
    line_breaking_score: float
    home_control: float
    home_voronoi_share: float
    dangerous_lanes: int
    ball_xt: float


class AnalyzeResponse(BaseModel):
    attacking_team: Team
    xt_grid: list[list[float]]
    xt_context: list[list[float]]
    control: ControlSurface
    voronoi: list[VoronoiCell]
    passes: list[PassResult]
    lanes: list[Lane]
    metrics: Metrics


class SequenceRequest(BaseModel):
    frames: list[Frame] = Field(min_length=1)


class SequencePoint(BaseModel):
    index: int
    label: str
    attacking_team: Team
    net_xt_gain: float
    line_breaking_score: float
    home_control: float
    ball_xt: float


class NetworkNode(BaseModel):
    player_id: str
    number: int
    role: str
    name: str = ""
    x: float
    y: float
    touches: int
    passes_made: int
    progressive: int
    xt_added: float


class NetworkEdge(BaseModel):
    source: str
    target: str
    count: int


class TeamNetwork(BaseModel):
    team: Team
    nodes: list[NetworkNode]
    edges: list[NetworkEdge]
    total_passes: int
    progressive_passes: int
    xt_added: float


class PassNetworkResponse(BaseModel):
    scenario_id: int
    home: TeamNetwork
    away: TeamNetwork
