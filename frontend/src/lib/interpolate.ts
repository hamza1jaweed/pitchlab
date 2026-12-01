import type { Frame, Interpolation, Player } from "./types";

const catmullRom = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
};

type Point = { x: number; y: number };

function blend(a: Point[], t: number, mode: Interpolation): Point {
  const [p0, p1, p2, p3] = a;
  if (mode === "linear") return { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t };
  return { x: catmullRom(p0.x, p1.x, p2.x, p3.x, t), y: catmullRom(p0.y, p1.y, p2.y, p3.y, t) };
}

function pointOf(frame: Frame, id: string): Point | null {
  if (id === "__ball__") return frame.ball;
  return frame.players.find((p) => p.id === id) ?? null;
}

/** Frame at continuous position `pos` (0 .. frames.length - 1). Passes and annotations come from the frame being left. */
export function frameAt(frames: Frame[], pos: number, mode: Interpolation): Frame {
  const last = frames.length - 1;
  const clamped = Math.max(0, Math.min(last, pos));
  const i = Math.min(Math.floor(clamped), Math.max(last - 1, 0));
  const t = last === 0 ? 0 : clamped - i;
  const f1 = frames[i];
  if (t <= 0 || last === 0) return f1;
  const f0 = frames[Math.max(i - 1, 0)];
  const f2 = frames[Math.min(i + 1, last)];
  const f3 = frames[Math.min(i + 2, last)];

  const track = (id: string, fallback: Point): Point => {
    const pts = [f0, f1, f2, f3].map((f) => pointOf(f, id) ?? fallback);
    return blend(pts, t, mode);
  };

  const players: Player[] = f1.players.map((p) => {
    const { x, y } = track(p.id, p);
    return { ...p, x, y };
  });
  const ball = { ...track("__ball__", f1.ball), owner_id: t < 0.5 ? f1.ball.owner_id : f2.ball.owner_id };
  return { ...f1, players, ball, passes: t < 0.5 ? f1.passes : [], annotations: t < 0.5 ? f1.annotations : [] };
}

/** Velocity vectors (m/s): central difference along the sequence when playing, or toward the next frame when paused. */
export function withVelocities(frames: Frame[], rawPos: number, mode: Interpolation): Player[] {
  const last = frames.length - 1;
  const pos = Math.max(0, Math.min(last, rawPos));
  const current = frameAt(frames, pos, mode);
  if (last === 0) return current.players;
  const i = Math.max(0, Math.min(Math.floor(pos), last - 1));
  const seconds = frames[i].duration_ms / 1000;
  const h = 0.08;
  const ahead = frameAt(frames, Math.min(pos + h, last), mode);
  const span = Math.min(pos + h, last) - pos;
  if (span <= 0) return current.players.map((p) => ({ ...p, vx: 0, vy: 0 }));
  const byId = new Map(ahead.players.map((p) => [p.id, p]));
  const clamp = (v: number) => Math.max(-9, Math.min(9, v));
  return current.players.map((p) => {
    const q = byId.get(p.id);
    if (!q) return p;
    return {
      ...p,
      vx: clamp((q.x - p.x) / (span * seconds)),
      vy: clamp((q.y - p.y) / (span * seconds)),
    };
  });
}
