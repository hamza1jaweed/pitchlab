import re
import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .analytics.engine import analyze, analyze_sequence
from .analytics.network import team_network
from .analytics.xt import xt_grid
from .formations import SHAPES, lineup, templates
from .db import Base, SessionLocal, engine, get_session
from .geometry import PITCH_LENGTH, PITCH_WIDTH, XT_COLS, XT_ROWS
from .models import FrameRow, Scenario
from .schemas import (
    AnalyzeRequest, AnalyzeResponse, FormationTemplate, Frame, FramesUpdate, LineupRequest, PassNetworkResponse,
    ScenarioCreate,
    ScenarioOut, ScenarioSummary, SequencePoint, SequenceRequest,
)
from .seed import seed


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    with SessionLocal() as session:
        seed(session)
    yield


app = FastAPI(
    title="PitchLab API",
    version="1.0.0",
    description="Tactical scenarios, Expected Threat, pitch control and pass networks.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _load(session: Session, scenario_id: int) -> Scenario:
    scenario = session.scalar(
        select(Scenario).options(selectinload(Scenario.frames)).where(Scenario.id == scenario_id)
    )
    if scenario is None:
        raise HTTPException(404, f"Scenario {scenario_id} not found")
    return scenario


def _frames(scenario: Scenario) -> list[Frame]:
    return [
        Frame(label=f.label, duration_ms=f.duration_ms, players=f.players, ball=f.ball,
              passes=f.passes, annotations=f.annotations)
        for f in scenario.frames
    ]


def _out(scenario: Scenario) -> ScenarioOut:
    summary = ScenarioSummary.model_validate(scenario)
    return ScenarioOut(**summary.model_dump(), frames=_frames(scenario))


def _frame_rows(frames: list[Frame]) -> list[FrameRow]:
    return [FrameRow(index=i, **frame.model_dump()) for i, frame in enumerate(frames)]


def _slugify(title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:60] or "scenario"
    return f"{base}-{secrets.token_hex(3)}"


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "time": datetime.now(timezone.utc).isoformat()}


@app.get("/api/scenarios", response_model=list[ScenarioSummary])
def list_scenarios(session: Session = Depends(get_session)):
    rows = session.scalars(
        select(Scenario).options(selectinload(Scenario.frames))
        .order_by(Scenario.is_seed.desc(), Scenario.updated_at.desc(), Scenario.id)
    ).all()
    return [ScenarioSummary.model_validate(r) for r in rows]


@app.get("/api/scenarios/{scenario_id}", response_model=ScenarioOut)
def get_scenario(scenario_id: int, session: Session = Depends(get_session)):
    return _out(_load(session, scenario_id))


@app.post("/api/scenarios", response_model=ScenarioOut, status_code=201)
def create_scenario(body: ScenarioCreate, session: Session = Depends(get_session)):
    scenario = Scenario(
        slug=_slugify(body.title), title=body.title, description=body.description,
        home_label=body.home_label, away_label=body.away_label,
        home_formation=body.home_formation, away_formation=body.away_formation, is_seed=False,
    )
    scenario.frames = _frame_rows(body.frames)
    session.add(scenario)
    session.commit()
    return _out(_load(session, scenario.id))


@app.put("/api/scenarios/{scenario_id}", response_model=ScenarioOut)
def update_scenario(scenario_id: int, body: ScenarioCreate, session: Session = Depends(get_session)):
    scenario = _load(session, scenario_id)
    if scenario.is_seed:
        raise HTTPException(409, "Built-in scenarios are read-only. Save your changes as a new scenario.")
    for field in ("title", "description", "home_label", "away_label", "home_formation", "away_formation"):
        setattr(scenario, field, getattr(body, field))
    scenario.frames = _frame_rows(body.frames)
    scenario.updated_at = datetime.now(timezone.utc)
    session.commit()
    return _out(_load(session, scenario_id))


@app.put("/api/scenarios/{scenario_id}/frames", response_model=ScenarioOut)
def save_frames(scenario_id: int, body: FramesUpdate, session: Session = Depends(get_session)):
    scenario = _load(session, scenario_id)
    if scenario.is_seed:
        raise HTTPException(409, "Built-in scenarios are read-only. Save your changes as a new scenario.")
    scenario.frames = _frame_rows(body.frames)
    scenario.updated_at = datetime.now(timezone.utc)
    session.commit()
    return _out(_load(session, scenario_id))


@app.delete("/api/scenarios/{scenario_id}", status_code=204)
def delete_scenario(scenario_id: int, session: Session = Depends(get_session)):
    scenario = _load(session, scenario_id)
    if scenario.is_seed:
        raise HTTPException(409, "Built-in scenarios can't be deleted.")
    session.delete(scenario)
    session.commit()
    return Response(status_code=204)


@app.get("/api/scenarios/{scenario_id}/network", response_model=PassNetworkResponse)
def pass_network(scenario_id: int, session: Session = Depends(get_session)):
    scenario = _load(session, scenario_id)
    frames = _frames(scenario)
    return PassNetworkResponse(
        scenario_id=scenario.id,
        home=team_network(frames, "home", scenario.slug),
        away=team_network(frames, "away", scenario.slug),
    )


@app.get("/api/scenarios/{scenario_id}/export")
def export_playbook(scenario_id: int, session: Session = Depends(get_session)):
    scenario = _load(session, scenario_id)
    frames = _frames(scenario)
    return {
        "format": "pitchlab.playbook/v1",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "pitch": {"length": PITCH_LENGTH, "width": PITCH_WIDTH, "home_attacks": "right"},
        "scenario": _out(scenario).model_dump(mode="json"),
        "sequence": [p.model_dump() for p in analyze_sequence(frames)],
    }


@app.post("/api/network", response_model=PassNetworkResponse)
def pass_network_for_frames(body: SequenceRequest, scenario_id: int = 0, seed_key: str = "custom"):
    return PassNetworkResponse(
        scenario_id=scenario_id,
        home=team_network(body.frames, "home", seed_key),
        away=team_network(body.frames, "away", seed_key),
    )


@app.get("/api/formations", response_model=list[FormationTemplate])
def list_formations():
    return templates()


@app.post("/api/formations/lineup", response_model=Frame)
def build_lineup(body: LineupRequest):
    unknown = [k for k in (body.home, body.away) if k not in SHAPES]
    if unknown:
        raise HTTPException(422, f"Unknown formation: {', '.join(unknown)}. Use one of {', '.join(SHAPES)}.")
    return lineup(body.home, body.away)


@app.get("/api/xt/grid")
def get_xt_grid() -> dict:
    return {"cols": XT_COLS, "rows": XT_ROWS, "values": xt_grid().round(4).tolist()}


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze_frame(body: AnalyzeRequest):
    return analyze(body.players, body.ball, body.passes, body.attacking_team)


@app.post("/api/analyze/sequence", response_model=list[SequencePoint])
def analyze_frames(body: SequenceRequest):
    return analyze_sequence(body.frames)
