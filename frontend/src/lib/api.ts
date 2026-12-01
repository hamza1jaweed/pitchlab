import type {
  Analysis, Ball, FormationTemplate, Frame, PassArrow, PassNetwork, Player, Scenario, ScenarioSummary, SequencePoint, TacticDetails,
} from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  listScenarios: () => request<ScenarioSummary[]>("/scenarios"),
  getScenario: (id: number) => request<Scenario>(`/scenarios/${id}`),
  createScenario: (body: TacticDetails & { frames: Frame[] }) =>
    request<Scenario>("/scenarios", { method: "POST", body: JSON.stringify(body) }),
  updateScenario: (id: number, body: TacticDetails & { frames: Frame[] }) =>
    request<Scenario>(`/scenarios/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  formations: () => request<FormationTemplate[]>("/formations"),
  lineup: (home: string, away: string) =>
    request<Frame>("/formations/lineup", { method: "POST", body: JSON.stringify({ home, away }) }),
  saveFrames: (id: number, frames: Frame[]) =>
    request<Scenario>(`/scenarios/${id}/frames`, { method: "PUT", body: JSON.stringify({ frames }) }),
  deleteScenario: (id: number) => request<void>(`/scenarios/${id}`, { method: "DELETE" }),
  exportPlaybook: (id: number) => request<unknown>(`/scenarios/${id}/export`),
  analyze: (players: Player[], ball: Ball, passes: PassArrow[], signal?: AbortSignal) =>
    request<Analysis>("/analyze", { method: "POST", body: JSON.stringify({ players, ball, passes }), signal }),
  sequence: (frames: Frame[], signal?: AbortSignal) =>
    request<SequencePoint[]>("/analyze/sequence", { method: "POST", body: JSON.stringify({ frames }), signal }),
  network: (frames: Frame[], scenarioId: number, seedKey: string, signal?: AbortSignal) =>
    request<PassNetwork>(`/network?scenario_id=${scenarioId}&seed_key=${encodeURIComponent(seedKey)}`, {
      method: "POST",
      body: JSON.stringify({ frames }),
      signal,
    }),
};
