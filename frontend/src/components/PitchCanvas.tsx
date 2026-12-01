import { type ReactNode, forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  COLORS, PITCH_LENGTH, PITCH_WIDTH, PLAYER_RADIUS, TEAM_FILL, TEAM_INK, type Transform,
  clampX, clampY, distToSegment, makeTransform, viewBox,
} from "../lib/pitch";
import type { Analysis, Annotation, AnnotationKind, Frame, Layers, PitchView, Player, Team, Tool } from "../lib/types";

export interface PitchCanvasHandle {
  canvas: HTMLCanvasElement | null;
}

interface Props {
  frame: Frame;
  analysis: Analysis | null;
  layers: Layers;
  view: PitchView;
  tool: Tool;
  editable: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMovePlayer: (id: string, x: number, y: number) => void;
  onMoveBall: (x: number, y: number, ownerId: string | null) => void;
  onAddPass: (fromId: string, toId: string | null, x: number, y: number) => void;
  onAddAnnotation: (kind: AnnotationKind, team: Team, points: [number, number, number, number]) => void;
  onErase: (target: { type: "pass" | "annotation"; id: string }) => void;
  armedFrom: string | null;
  onArmedDone: () => void;
  onEditPlayer: (id: string | null) => void;
  overlay?: (player: Player, anchor: { x: number; y: number; w: number; h: number }) => ReactNode;
  overlayFor: string | null;
}

type Drag =
  | { type: "player"; id: string; moved: boolean; x0: number; y0: number }
  | { type: "ball" }
  | { type: "draw"; tool: Exclude<Tool, "move" | "erase">; fromId: string | null; team: Team; x1: number; y1: number; x2: number; y2: number };

const OWNER_SNAP = 2.6;

function drawPitch(ctx: CanvasRenderingContext2D, t: Transform) {
  const s = t.scale;
  const [x0, y0] = t.toPx(-3.5, -3.5);
  const [x1, y1] = t.toPx(PITCH_LENGTH + 3.5, PITCH_WIDTH + 3.5);
  ctx.fillStyle = COLORS.turf;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = COLORS.turfStripe;
  const stripe = PITCH_LENGTH / 14;
  for (let i = 0; i < 14; i += 2) {
    const [sx] = t.toPx(i * stripe, 0);
    ctx.fillRect(sx, y0, stripe * s, y1 - y0);
  }

  ctx.strokeStyle = "rgba(244,247,242,0.92)";
  ctx.lineWidth = Math.max(1.2, 0.14 * s);
  const rect = (x: number, y: number, w: number, h: number) => {
    const [px, py] = t.toPx(x, y);
    ctx.strokeRect(px, py, w * s, h * s);
  };
  const circle = (x: number, y: number, r: number, a0 = 0, a1 = Math.PI * 2, fill = false) => {
    const [px, py] = t.toPx(x, y);
    ctx.beginPath();
    ctx.arc(px, py, r * s, a0, a1);
    if (fill) {
      ctx.fillStyle = "rgba(244,247,242,0.92)";
      ctx.fill();
    } else ctx.stroke();
  };
  rect(0, 0, PITCH_LENGTH, PITCH_WIDTH);
  const [mx, my0] = t.toPx(PITCH_LENGTH / 2, 0);
  const [, my1] = t.toPx(PITCH_LENGTH / 2, PITCH_WIDTH);
  ctx.beginPath();
  ctx.moveTo(mx, my0);
  ctx.lineTo(mx, my1);
  ctx.stroke();
  circle(PITCH_LENGTH / 2, PITCH_WIDTH / 2, 9.15);
  circle(PITCH_LENGTH / 2, PITCH_WIDTH / 2, 0.35, 0, Math.PI * 2, true);
  const cy = PITCH_WIDTH / 2;
  rect(0, cy - 20.16, 16.5, 40.32);
  rect(PITCH_LENGTH - 16.5, cy - 20.16, 16.5, 40.32);
  rect(0, cy - 9.16, 5.5, 18.32);
  rect(PITCH_LENGTH - 5.5, cy - 9.16, 5.5, 18.32);
  rect(-1.6, cy - 3.66, 1.6, 7.32);
  rect(PITCH_LENGTH, cy - 3.66, 1.6, 7.32);
  circle(11, cy, 0.35, 0, Math.PI * 2, true);
  circle(PITCH_LENGTH - 11, cy, 0.35, 0, Math.PI * 2, true);
  const arc = Math.acos(5.5 / 9.15);
  circle(11, cy, 9.15, -arc, arc);
  circle(PITCH_LENGTH - 11, cy, 9.15, Math.PI - arc, Math.PI + arc);
  for (const [cx, cyy, a0] of [[0, 0, 0], [PITCH_LENGTH, 0, Math.PI / 2], [PITCH_LENGTH, PITCH_WIDTH, Math.PI], [0, PITCH_WIDTH, -Math.PI / 2]]) {
    circle(cx, cyy, 1, a0, a0 + Math.PI / 2);
  }
}

function drawXt(ctx: CanvasRenderingContext2D, t: Transform, grid: number[][]) {
  const rows = grid.length;
  const cols = grid[0].length;
  const max = Math.max(...grid.flat(), 1e-6);
  const cw = PITCH_LENGTH / cols;
  const ch = PITCH_WIDTH / rows;
  ctx.save();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = Math.sqrt(grid[r][c] / max);
      const [px, py] = t.toPx(c * cw, r * ch);
      ctx.fillStyle = `rgba(196,45,91,${(0.06 + v * 0.62).toFixed(3)})`;
      ctx.fillRect(px + 0.5, py + 0.5, cw * t.scale - 1, ch * t.scale - 1);
    }
  }
  ctx.restore();
}

function drawControl(ctx: CanvasRenderingContext2D, t: Transform, a: Analysis) {
  const { rows, cols, home } = a.control;
  const cw = PITCH_LENGTH / cols;
  const ch = PITCH_WIDTH / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = home[r][c];
      const strength = Math.abs(p - 0.5) * 2;
      const color = p >= 0.5 ? "36,73,201" : "242,178,51";
      const [px, py] = t.toPx(c * cw, r * ch);
      ctx.fillStyle = `rgba(${color},${(strength * 0.42).toFixed(3)})`;
      ctx.fillRect(px, py, cw * t.scale + 0.6, ch * t.scale + 0.6);
    }
  }
}

function drawVoronoi(ctx: CanvasRenderingContext2D, t: Transform, a: Analysis) {
  ctx.save();
  ctx.lineWidth = 1;
  for (const cell of a.voronoi) {
    if (cell.polygon.length < 3) continue;
    ctx.beginPath();
    cell.polygon.forEach(([x, y], i) => {
      const [px, py] = t.toPx(x, y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = cell.team === "home" ? "rgba(36,73,201,0.16)" : "rgba(242,178,51,0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(244,247,242,0.55)";
    ctx.stroke();
  }
  ctx.restore();
}

function arrowHead(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, size: number) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(ang - 0.42), y2 - size * Math.sin(ang - 0.42));
  ctx.lineTo(x2 - size * Math.cos(ang + 0.42), y2 - size * Math.sin(ang + 0.42));
  ctx.closePath();
  ctx.fill();
}

function shorten(x1: number, y1: number, x2: number, y2: number, by: number): [number, number] {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len <= by) return [x2, y2];
  return [x2 - ((x2 - x1) / len) * by, y2 - ((y2 - y1) / len) * by];
}

function drawAnnotation(ctx: CanvasRenderingContext2D, t: Transform, a: Pick<Annotation, "kind" | "team" | "points">, preview = false) {
  const [x1, y1, x2, y2] = a.points;
  const [p1x, p1y] = t.toPx(x1, y1);
  const [p2x, p2y] = t.toPx(x2, y2);
  const s = t.scale;
  ctx.save();
  if (preview) ctx.globalAlpha = 0.75;
  if (a.kind === "zone") {
    const color = a.team === "home" ? "36,73,201" : "242,178,51";
    ctx.fillStyle = `rgba(${color},0.22)`;
    ctx.strokeStyle = `rgba(${color},0.95)`;
    ctx.setLineDash([0.9 * s, 0.6 * s]);
    ctx.lineWidth = Math.max(1.2, 0.2 * s);
    const x = Math.min(p1x, p2x);
    const y = Math.min(p1y, p2y);
    ctx.fillRect(x, y, Math.abs(p2x - p1x), Math.abs(p2y - p1y));
    ctx.strokeRect(x, y, Math.abs(p2x - p1x), Math.abs(p2y - p1y));
  } else if (a.kind === "press") {
    ctx.strokeStyle = COLORS.press;
    ctx.fillStyle = COLORS.press;
    ctx.lineWidth = Math.max(2, 0.36 * s);
    ctx.setLineDash([0.7 * s, 0.45 * s]);
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.stroke();
    ctx.setLineDash([]);
    arrowHead(ctx, p1x, p1y, p2x, p2y, 1.3 * s);
    ctx.beginPath();
    ctx.arc(p2x, p2y, 2.2 * s, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, 0.16 * s);
    ctx.stroke();
  } else {
    const color = a.team === "home" ? "#9FB6FF" : "#FFD98A";
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.8, 0.28 * s);
    const mx = (p1x + p2x) / 2 - (p2y - p1y) * 0.18;
    const my = (p1y + p2y) / 2 + (p2x - p1x) * 0.18;
    ctx.setLineDash([0.25 * s, 0.5 * s]);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.quadraticCurveTo(mx, my, p2x, p2y);
    ctx.stroke();
    ctx.setLineDash([]);
    arrowHead(ctx, mx, my, p2x, p2y, 1.2 * s);
  }
  ctx.restore();
}

function drawPassLabel(ctx: CanvasRenderingContext2D, t: Transform, sx: number, sy: number, ex: number, ey: number, label: string) {
  const s = t.scale;
  const [a, b] = t.toPx(sx, sy);
  const [c, d] = t.toPx(ex, ey);
  const lx = (a + c) / 2;
  const ly = (b + d) / 2 - 1.6 * s;
  ctx.save();
  ctx.font = `600 ${Math.max(11, 1.7 * s)}px "Barlow Condensed", sans-serif`;
  const w = ctx.measureText(label).width + 10;
  const h = Math.max(16, 2.3 * s);
  ctx.fillStyle = "rgba(27,46,34,0.9)";
  ctx.beginPath();
  ctx.roundRect(lx - w / 2, ly - h / 2, w, h, 4);
  ctx.fill();
  ctx.fillStyle = COLORS.chalk;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, lx, ly + 1);
  ctx.restore();
}

function drawPassLine(ctx: CanvasRenderingContext2D, t: Transform, sx: number, sy: number, ex: number, ey: number, preview = false) {
  const s = t.scale;
  const [a, b] = t.toPx(sx, sy);
  const [c0, d0] = t.toPx(ex, ey);
  const [c, d] = shorten(a, b, c0, d0, PLAYER_RADIUS * s * 1.1);
  ctx.save();
  ctx.strokeStyle = COLORS.chalk;
  ctx.fillStyle = COLORS.chalk;
  ctx.lineWidth = Math.max(2, 0.34 * s);
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 4;
  if (preview) ctx.setLineDash([0.8 * s, 0.5 * s]);
  ctx.beginPath();
  ctx.moveTo(a, b);
  ctx.lineTo(c, d);
  ctx.stroke();
  ctx.setLineDash([]);
  arrowHead(ctx, a, b, c, d, 1.5 * s);
  ctx.restore();
}

function drawLanes(ctx: CanvasRenderingContext2D, t: Transform, a: Analysis, byId: Map<string, Player>) {
  const s = t.scale;
  const maxGain = Math.max(...a.lanes.map((l) => l.xt_if_completed), 0.001);
  ctx.save();
  ctx.lineCap = "round";
  for (const lane of a.lanes) {
    const from = byId.get(lane.from_id);
    const to = byId.get(lane.to_id);
    if (!from || !to) continue;
    const [x1, y1] = t.toPx(from.x, from.y);
    const [x2, y2] = t.toPx(to.x, to.y);
    if (lane.dangerous) {
      const w = 0.25 + 0.75 * Math.max(0, lane.xt_if_completed / maxGain);
      ctx.strokeStyle = `rgba(196,45,91,${0.55 + 0.4 * lane.p_success})`;
      ctx.lineWidth = Math.max(2, (0.3 + 0.7 * w) * s);
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = "rgba(244,247,242,0.28)";
      ctx.lineWidth = Math.max(1, 0.14 * s);
      ctx.setLineDash([0.5 * s, 0.6 * s]);
    }
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPlayer(ctx: CanvasRenderingContext2D, t: Transform, p: Player, opts: { selected: boolean; carrier: boolean; showVelocity: boolean }) {
  const s = t.scale;
  const [x, y] = t.toPx(p.x, p.y);
  const r = PLAYER_RADIUS * s;
  ctx.save();
  if (opts.showVelocity && Math.hypot(p.vx, p.vy) > 0.6) {
    const [vx, vy] = t.toPx(p.x + p.vx * 0.7, p.y + p.vy * 0.7);
    ctx.strokeStyle = "rgba(244,247,242,0.7)";
    ctx.fillStyle = "rgba(244,247,242,0.7)";
    ctx.lineWidth = Math.max(1, 0.16 * s);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(vx, vy);
    ctx.stroke();
    arrowHead(ctx, x, y, vx, vy, 0.8 * s);
  }
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = TEAM_FILL[p.team];
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(1.4, 0.22 * s);
  ctx.strokeStyle = p.team === "home" ? "rgba(255,255,255,0.9)" : "rgba(27,46,34,0.85)";
  ctx.stroke();
  if (opts.carrier || opts.selected) {
    ctx.beginPath();
    ctx.arc(x, y, r + 0.55 * s, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(2, 0.3 * s);
    ctx.strokeStyle = opts.selected ? "#FFFFFF" : COLORS.threat;
    ctx.stroke();
  }
  ctx.fillStyle = TEAM_INK[p.team];
  ctx.font = `700 ${Math.max(10, 1.9 * s)}px "Barlow Condensed", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(p.number), x, y + 0.08 * s);
  if (p.name) {
    ctx.font = `600 ${Math.max(10, 1.45 * s)}px "Public Sans", sans-serif`;
    ctx.textBaseline = "top";
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(27,46,34,0.85)";
    ctx.strokeText(p.name, x, y + r + 0.45 * s);
    ctx.fillStyle = COLORS.chalk;
    ctx.fillText(p.name, x, y + r + 0.45 * s);
  }
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, t: Transform, bx: number, by: number) {
  const s = t.scale;
  const [x, y] = t.toPx(bx, by);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.arc(x, y, 0.85 * s, 0, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(1.2, 0.18 * s);
  ctx.strokeStyle = COLORS.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 0.32 * s, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.ink;
  ctx.fill();
  ctx.restore();
}

const PitchCanvas = forwardRef<PitchCanvasHandle, Props>(function PitchCanvas(props, ref) {
  const {
    frame, analysis, layers, view, tool, editable, selectedId,
    onSelect, onMovePlayer, onMoveBall, onAddPass, onAddAnnotation, onErase,
    armedFrom, onArmedDone, onEditPlayer, overlay, overlayFor,
  } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 520 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [cursorAt, setCursorAt] = useState<[number, number] | null>(null);
  const armedPlayer = armedFrom ? frame.players.find((p) => p.id === armedFrom) ?? null : null;
  const armedTool = armedPlayer && (tool === "pass" || tool === "press" || tool === "run") ? tool : null;

  useImperativeHandle(ref, () => ({ get canvas() { return canvasRef.current; } }), []);

  const attackingRight = (analysis?.attacking_team ?? "home") === "home";
  const vb = viewBox(view, attackingRight);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.max(280, entry.contentRect.width);
      const aspect = vb.w / vb.h;
      const maxH = Math.max(260, window.innerHeight - 390);
      const h = Math.min(w / aspect, maxH);
      setSize({ w: Math.round(w), h: Math.round(h) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [vb.w, vb.h]);

  const transform = makeTransform(vb, size.w, size.h);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    const t = transform;
    drawPitch(ctx, t);
    if (analysis) {
      if (layers.control) drawControl(ctx, t, analysis);
      if (layers.xt) drawXt(ctx, t, analysis.xt_context);
      if (layers.voronoi) drawVoronoi(ctx, t, analysis);
    }
    for (const a of frame.annotations) if (a.kind === "zone") drawAnnotation(ctx, t, a);
    const byId = new Map(frame.players.map((p) => [p.id, p]));
    if (analysis && layers.lanes) drawLanes(ctx, t, analysis, byId);
    for (const a of frame.annotations) if (a.kind !== "zone") drawAnnotation(ctx, t, a);
    const evals = new Map(analysis?.passes.map((p) => [p.id, p]));
    const labels: [number, number, number, number, string][] = [];
    for (const pass of frame.passes) {
      const from = byId.get(pass.from_id);
      const to = pass.to_id ? byId.get(pass.to_id) : null;
      if (!from) continue;
      const ex = to ? to.x : pass.x2;
      const ey = to ? to.y : pass.y2;
      if (ex == null || ey == null) continue;
      const ev = evals.get(pass.id);
      if (ev) labels.push([from.x, from.y, ex, ey, `xT ${ev.xt_gain >= 0 ? "+" : "−"}${Math.abs(ev.xt_gain).toFixed(3)}, ${Math.round(ev.p_success * 100)}%`]);
      drawPassLine(ctx, t, from.x, from.y, ex, ey);
    }
    if (!drag && armedPlayer && armedTool && cursorAt) {
      if (armedTool === "pass") drawPassLine(ctx, t, armedPlayer.x, armedPlayer.y, cursorAt[0], cursorAt[1], true);
      else drawAnnotation(ctx, t, { kind: armedTool, team: armedPlayer.team, points: [armedPlayer.x, armedPlayer.y, cursorAt[0], cursorAt[1]] }, true);
    }
    if (drag?.type === "draw") {
      if (drag.tool === "pass") drawPassLine(ctx, t, drag.x1, drag.y1, drag.x2, drag.y2, true);
      else drawAnnotation(ctx, t, { kind: drag.tool, team: drag.team, points: [drag.x1, drag.y1, drag.x2, drag.y2] }, true);
    }
    const ordered = [...frame.players].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId));
    for (const p of ordered) {
      drawPlayer(ctx, t, p, {
        selected: p.id === selectedId || p.id === hoverId || p.id === armedFrom,
        carrier: p.id === frame.ball.owner_id,
        showVelocity: layers.control || layers.voronoi,
      });
    }
    drawBall(ctx, t, frame.ball.x + (frame.ball.owner_id ? 1.2 : 0), frame.ball.y + (frame.ball.owner_id ? 1.2 : 0));
    for (const [sx, sy, ex, ey, text] of labels) drawPassLabel(ctx, t, sx, sy, ex, ey, text);
  });

  const pointerPitch = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return transform.toPitch(e.clientX - rect.left, e.clientY - rect.top);
  };

  const hitPlayer = useCallback(
    (x: number, y: number): Player | null => {
      let best: Player | null = null;
      let bestD = PLAYER_RADIUS * 1.35;
      for (const p of frame.players) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) {
          best = p;
          bestD = d;
        }
      }
      return best;
    },
    [frame.players],
  );

  const hitBall = (x: number, y: number) => {
    const bx = frame.ball.x + (frame.ball.owner_id ? 1.2 : 0);
    const by = frame.ball.y + (frame.ball.owner_id ? 1.2 : 0);
    return Math.hypot(bx - x, by - y) < 1.4;
  };

  const eraseAt = (x: number, y: number) => {
    const byId = new Map(frame.players.map((p) => [p.id, p]));
    for (const pass of frame.passes) {
      const from = byId.get(pass.from_id);
      const to = pass.to_id ? byId.get(pass.to_id) : null;
      const ex = to ? to.x : pass.x2;
      const ey = to ? to.y : pass.y2;
      if (from && ex != null && ey != null && distToSegment(x, y, from.x, from.y, ex, ey) < 1.4) {
        onErase({ type: "pass", id: pass.id });
        return;
      }
    }
    for (const a of [...frame.annotations].reverse()) {
      const [x1, y1, x2, y2] = a.points;
      const hit = a.kind === "zone"
        ? x >= Math.min(x1, x2) && x <= Math.max(x1, x2) && y >= Math.min(y1, y2) && y <= Math.max(y1, y2)
        : distToSegment(x, y, x1, y1, x2, y2) < 1.6;
      if (hit) {
        onErase({ type: "annotation", id: a.id });
        return;
      }
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable || e.button !== 0) return;
    const [x, y] = pointerPitch(e);
    const player = hitPlayer(x, y);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "erase") {
      eraseAt(x, y);
      return;
    }
    if (armedPlayer && armedTool) {
      setDrag({ type: "draw", tool: armedTool, fromId: armedPlayer.id, team: armedPlayer.team, x1: armedPlayer.x, y1: armedPlayer.y, x2: x, y2: y });
      return;
    }
    if (tool === "move") {
      if (hitBall(x, y)) {
        onEditPlayer(null);
        setDrag({ type: "ball" });
      } else if (player) {
        onSelect(player.id);
        if (overlayFor !== player.id) onEditPlayer(null);
        setDrag({ type: "player", id: player.id, moved: false, x0: x, y0: y });
      } else {
        onSelect(null);
        onEditPlayer(null);
      }
      return;
    }
    if (tool === "pass" && !player) return;
    const sx = player && tool !== "zone" ? player.x : x;
    const sy = player && tool !== "zone" ? player.y : y;
    const team: Team = player?.team ?? (tool === "press" ? "away" : "home");
    setDrag({ type: "draw", tool, fromId: player?.id ?? null, team, x1: sx, y1: sy, x2: sx, y2: sy });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = pointerPitch(e);
    if (!drag) {
      const p = editable && tool !== "erase" && tool !== "zone" ? hitPlayer(x, y) : null;
      setHoverId(p?.id ?? null);
      if (armedTool) setCursorAt([clampX(x), clampY(y)]);
      return;
    }
    if (drag.type === "player") {
      if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) < 0.6) return;
      if (!drag.moved) {
        setDrag({ ...drag, moved: true });
        onEditPlayer(null);
      }
      onMovePlayer(drag.id, clampX(x), clampY(y));
    }
    else if (drag.type === "ball") onMoveBall(clampX(x), clampY(y), null);
    else setDrag({ ...drag, x2: clampX(x), y2: clampY(y) });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag) return;
    const [x, y] = pointerPitch(e);
    if (drag.type === "player" && !drag.moved) {
      onEditPlayer(overlayFor === drag.id ? null : drag.id);
    } else if (drag.type === "ball") {
      const near = frame.players
        .map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) }))
        .sort((a, b) => a.d - b.d)[0];
      if (near && near.d < OWNER_SNAP) onMoveBall(near.p.x, near.p.y, near.p.id);
    } else if (drag.type === "draw") {
      const len = Math.hypot(drag.x2 - drag.x1, drag.y2 - drag.y1);
      if (armedTool) {
        onArmedDone();
        setCursorAt(null);
      }
      if (len > 1.5) {
        if (drag.tool === "pass" && drag.fromId) {
          const target = hitPlayer(drag.x2, drag.y2);
          const toId = target && target.id !== drag.fromId && target.team === frame.players.find((p) => p.id === drag.fromId)?.team ? target.id : null;
          onAddPass(drag.fromId, toId, drag.x2, drag.y2);
        } else if (drag.tool !== "pass") {
          onAddAnnotation(drag.tool, drag.team, [drag.x1, drag.y1, drag.x2, drag.y2]);
        }
      }
    }
    setDrag(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!editable || !selectedId) return;
    const p = frame.players.find((pl) => pl.id === selectedId);
    if (!p) return;
    const step = e.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    const d = delta[e.key];
    if (d) {
      e.preventDefault();
      onMovePlayer(p.id, clampX(p.x + d[0]), clampY(p.y + d[1]));
    } else if (e.key === "Enter") {
      onEditPlayer(p.id);
    } else if (e.key === "Escape") {
      onSelect(null);
      onEditPlayer(null);
    }
  };

  const cursor = !editable
    ? "default"
    : tool === "move"
      ? drag ? "grabbing" : hoverId ? "grab" : "default"
      : tool === "erase" ? "not-allowed" : "crosshair";

  const editing = overlay && overlayFor && !drag ? frame.players.find((p) => p.id === overlayFor) : null;
  const canvasLeft = wrapRef.current ? (wrapRef.current.clientWidth - size.w) / 2 : 0;

  return (
    <div ref={wrapRef} className="relative w-full">
      <canvas
        ref={canvasRef}
        data-testid="pitch-canvas"
        tabIndex={0}
        role="img"
        aria-label={`Tactical pitch, ${frame.players.length} players. Select a player and use arrow keys to nudge.`}
        className="block mx-auto rounded-[10px] touch-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-cobalt)]"
        style={{ width: size.w, height: size.h, cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          setHoverId(null);
          setCursorAt(null);
        }}
        onKeyDown={onKeyDown}
      />
      {editing && (() => {
        const [px, py] = transform.toPx(editing.x, editing.y);
        return overlay!(editing, { x: canvasLeft + px, y: py, w: (wrapRef.current?.clientWidth ?? size.w), h: size.h });
      })()}
    </div>
  );
});

export default PitchCanvas;
