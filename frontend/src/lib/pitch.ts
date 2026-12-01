import type { PitchView, Team } from "./types";

export const PITCH_LENGTH = 105;
export const PITCH_WIDTH = 68;
export const MARGIN = 3.5;
export const PLAYER_RADIUS = 1.75;

export const COLORS = {
  turf: "#2F6B47",
  turfStripe: "#2B6542",
  chalk: "#F4F7F2",
  home: "#2449C9",
  homeInk: "#FFFFFF",
  away: "#F2B233",
  awayInk: "#1B2E22",
  threat: "#C42D5B",
  press: "#E5484D",
  ink: "#1B2E22",
};

export const TEAM_FILL: Record<Team, string> = { home: COLORS.home, away: COLORS.away };
export const TEAM_INK: Record<Team, string> = { home: COLORS.homeInk, away: COLORS.awayInk };
export const CHART_TEAM: Record<Team, string> = { home: "#2449C9", away: "#B97F0C" };

export interface ViewBox {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

export function viewBox(view: PitchView, attackingRight: boolean): ViewBox {
  if (view === "half") {
    const x0 = attackingRight ? PITCH_LENGTH / 2 - MARGIN : -MARGIN;
    return { x0, y0: -MARGIN, w: PITCH_LENGTH / 2 + 2 * MARGIN, h: PITCH_WIDTH + 2 * MARGIN };
  }
  return { x0: -MARGIN, y0: -MARGIN, w: PITCH_LENGTH + 2 * MARGIN, h: PITCH_WIDTH + 2 * MARGIN };
}

export interface Transform {
  scale: number;
  ox: number;
  oy: number;
  toPx: (x: number, y: number) => [number, number];
  toPitch: (px: number, py: number) => [number, number];
}

export function makeTransform(vb: ViewBox, widthPx: number, heightPx: number): Transform {
  const scale = Math.min(widthPx / vb.w, heightPx / vb.h);
  const ox = (widthPx - vb.w * scale) / 2 - vb.x0 * scale;
  const oy = (heightPx - vb.h * scale) / 2 - vb.y0 * scale;
  return {
    scale,
    ox,
    oy,
    toPx: (x, y) => [ox + x * scale, oy + y * scale],
    toPitch: (px, py) => [(px - ox) / scale, (py - oy) / scale],
  };
}

export const clampX = (x: number) => Math.min(PITCH_LENGTH + 2, Math.max(-2, x));
export const clampY = (y: number) => Math.min(PITCH_WIDTH + 2, Math.max(-2, y));

export function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const fmtXt = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(3)}`;
export const fmtPct = (v: number) => `${Math.round(v * 100)}%`;
