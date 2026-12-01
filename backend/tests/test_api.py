import os
import tempfile

import pytest

os.environ["PITCHLAB_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.analytics.xt import xt_grid  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_xt_grid_increases_toward_goal():
    grid = xt_grid()
    assert grid.shape == (8, 12)
    assert grid[3, 11] > grid[3, 6] > grid[3, 0]
    assert grid[3, 11] > grid[0, 11]


def test_seeded_scenarios(client):
    rows = client.get("/api/scenarios").json()
    assert len(rows) == 3
    assert all(r["is_seed"] and r["frame_count"] >= 5 for r in rows)


def test_analyze_frame(client):
    scenario = client.get("/api/scenarios/1").json()
    frame = scenario["frames"][1]
    res = client.post("/api/analyze", json={"players": frame["players"], "ball": frame["ball"],
                                             "passes": frame["passes"]})
    assert res.status_code == 200
    body = res.json()
    assert body["attacking_team"] == "home"
    assert len(body["voronoi"]) == 22
    assert abs(sum(c["area"] for c in body["voronoi"]) - 105 * 68) < 5
    assert len(body["lanes"]) == 10
    assert body["passes"][0]["lines_broken"] >= 1


def test_moving_receiver_changes_xt(client):
    frame = client.get("/api/scenarios/1").json()["frames"][1]
    base = client.post("/api/analyze", json={"players": frame["players"], "ball": frame["ball"],
                                              "passes": frame["passes"]}).json()
    moved = [dict(p, x=80.0, y=36.0) if p["id"] == "H17" else p for p in frame["players"]]
    after = client.post("/api/analyze", json={"players": moved, "ball": frame["ball"],
                                               "passes": frame["passes"]}).json()
    assert after["passes"][0]["xt_end"] > base["passes"][0]["xt_end"]


def test_sequence_and_network(client):
    scenario = client.get("/api/scenarios/2").json()
    seq = client.post("/api/analyze/sequence", json={"frames": scenario["frames"]}).json()
    assert len(seq) == len(scenario["frames"])
    net = client.get("/api/scenarios/2/network").json()
    assert len(net["home"]["nodes"]) == 11 and net["home"]["edges"]


def test_custom_scenario_lifecycle(client):
    frames = client.get("/api/scenarios/3").json()["frames"][:2]
    created = client.post("/api/scenarios", json={"title": "My block", "frames": frames})
    assert created.status_code == 201
    sid = created.json()["id"]
    saved = client.put(f"/api/scenarios/{sid}/frames", json={"frames": frames[:1]})
    assert saved.json()["frame_count"] == 1
    assert client.put("/api/scenarios/1/frames", json={"frames": frames}).status_code == 409
    exported = client.get(f"/api/scenarios/{sid}/export").json()
    assert exported["format"] == "pitchlab.playbook/v1"
    assert client.delete(f"/api/scenarios/{sid}").status_code == 204


def test_formation_templates_and_lineup(client):
    shapes = client.get("/api/formations").json()
    assert {s["key"] for s in shapes} == {"4-3-3", "4-2-3-1", "3-5-2", "4-4-2", "3-4-3", "blank"}
    assert all(len(s["players"]) == 11 for s in shapes)
    frame = client.post("/api/formations/lineup", json={"home": "4-2-3-1", "away": "3-5-2"}).json()
    assert len(frame["players"]) == 22
    assert all(p["x"] < 52.5 for p in frame["players"] if p["team"] == "home")
    assert all(p["x"] > 52.5 for p in frame["players"] if p["team"] == "away")
    assert frame["ball"]["owner_id"].startswith("H")
    assert client.post("/api/formations/lineup", json={"home": "2-3-5"}).status_code == 422
    analysis = client.post("/api/analyze", json={"players": frame["players"], "ball": frame["ball"]}).json()
    assert len(analysis["voronoi"]) == 22 and analysis["lanes"]


def test_custom_tactic_update_persists_names_and_notes(client):
    frame = client.post("/api/formations/lineup", json={"home": "blank", "away": "4-4-2"}).json()
    frame["players"][3].update(name="Cancelo", role="Invert FB", number=27, x=40.0, y=20.0)
    created = client.post("/api/scenarios", json={
        "title": "Inverted full-back", "home_formation": "3-2-5", "away_formation": "4-4-2", "frames": [frame],
    }).json()
    second = dict(frame, label="Full-back steps inside")
    updated = client.put(f"/api/scenarios/{created['id']}", json={
        "title": "Inverted full-back v2", "description": "Left-back steps into midfield.",
        "home_formation": "3-2-5", "away_formation": "4-4-2", "frames": [frame, second],
    })
    assert updated.status_code == 200
    reloaded = client.get(f"/api/scenarios/{created['id']}").json()
    assert reloaded["title"] == "Inverted full-back v2" and reloaded["frame_count"] == 2
    assert reloaded["description"] == "Left-back steps into midfield."
    player = reloaded["frames"][0]["players"][3]
    assert (player["name"], player["role"], player["number"]) == ("Cancelo", "Invert FB", 27)
    assert client.put("/api/scenarios/1", json={"title": "x", "frames": [frame]}).status_code == 409
    seq = client.post("/api/analyze/sequence", json={"frames": reloaded["frames"]}).json()
    assert len(seq) == 2
    assert client.delete(f"/api/scenarios/{created['id']}").status_code == 204
