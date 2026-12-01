import { expect, test } from "@playwright/test";

const API = process.env.PITCHLAB_API ?? "http://127.0.0.1:8000";

test("OpenAPI docs are served", async ({ request }) => {
  expect((await request.get(`${API}/docs`)).status()).toBe(200);
  const spec = await (await request.get(`${API}/openapi.json`)).json();
  for (const path of ["/api/scenarios", "/api/analyze", "/api/analyze/sequence", "/api/scenarios/{scenario_id}/frames", "/api/network"]) {
    expect(Object.keys(spec.paths)).toContain(path);
  }
});

test("three seeded scenarios load with full frames", async ({ request }) => {
  const list = await (await request.get(`${API}/api/scenarios`)).json();
  const seeds = list.filter((s: { is_seed: boolean }) => s.is_seed);
  expect(seeds).toHaveLength(3);
  for (const s of seeds) {
    const full = await (await request.get(`${API}/api/scenarios/${s.id}`)).json();
    expect(full.frames.length).toBeGreaterThanOrEqual(5);
    expect(full.frames[0].players).toHaveLength(22);
  }
});

test("xT and Voronoi analysis responds to player movement", async ({ request }) => {
  const scenario = await (await request.get(`${API}/api/scenarios/1`)).json();
  const frame = scenario.frames[1];
  const run = async (players: unknown[]) =>
    (await request.post(`${API}/api/analyze`, { data: { players, ball: frame.ball, passes: frame.passes } })).json();
  const before = await run(frame.players);
  expect(before.xt_grid).toHaveLength(8);
  expect(before.xt_grid[0]).toHaveLength(12);
  expect(before.voronoi).toHaveLength(22);
  const moved = frame.players.map((p: { id: string }) => (p.id === "H17" ? { ...p, x: 82, y: 36 } : p));
  const after = await run(moved);
  expect(after.metrics.net_xt_gain).not.toBe(before.metrics.net_xt_gain);
});

test("custom frames save, export and delete", async ({ request }) => {
  const frames = (await (await request.get(`${API}/api/scenarios/3`)).json()).frames;
  const created = await (await request.post(`${API}/api/scenarios`, { data: { title: "E2E board", frames } })).json();
  const edited = structuredClone(frames.slice(0, 2));
  edited[0].label = "Edited by e2e";
  const saved = await request.put(`${API}/api/scenarios/${created.id}/frames`, { data: { frames: edited } });
  expect(saved.status()).toBe(200);
  expect((await saved.json()).frames[0].label).toBe("Edited by e2e");
  const exported = await (await request.get(`${API}/api/scenarios/${created.id}/export`)).json();
  expect(exported.format).toBe("pitchlab.playbook/v1");
  expect((await request.put(`${API}/api/scenarios/1/frames`, { data: { frames: edited } })).status()).toBe(409);
  expect((await request.delete(`${API}/api/scenarios/${created.id}`)).status()).toBe(204);
});

test("formation templates build a lineup that saves with tags and notes", async ({ request }) => {
  const shapes = await (await request.get(`${API}/api/formations`)).json();
  expect(shapes.map((s: { key: string }) => s.key)).toEqual(["4-3-3", "4-2-3-1", "3-5-2", "4-4-2", "3-4-3", "blank"]);
  const frame = await (await request.post(`${API}/api/formations/lineup`, { data: { home: "3-4-3", away: "4-3-3" } })).json();
  expect(frame.players).toHaveLength(22);
  frame.players[5] = { ...frame.players[5], name: "Pivot", role: "Regista", number: 16 };
  const created = await (await request.post(`${API}/api/scenarios`, {
    data: { title: "E2E formation", home_formation: "3-4-3", description: "Notes", frames: [frame] },
  })).json();
  const updated = await request.put(`${API}/api/scenarios/${created.id}`, {
    data: { title: "E2E formation v2", home_formation: "3-2-5", description: "More notes", frames: [frame, frame] },
  });
  expect(updated.status()).toBe(200);
  const body = await updated.json();
  expect([body.title, body.home_formation, body.description, body.frame_count]).toEqual(["E2E formation v2", "3-2-5", "More notes", 2]);
  expect(body.frames[1].players[5]).toMatchObject({ name: "Pivot", role: "Regista", number: 16 });
  const analysis = await (await request.post(`${API}/api/analyze`, { data: { players: frame.players, ball: frame.ball } })).json();
  expect(analysis.voronoi).toHaveLength(22);
  expect((await request.delete(`${API}/api/scenarios/${created.id}`)).status()).toBe(204);
});
