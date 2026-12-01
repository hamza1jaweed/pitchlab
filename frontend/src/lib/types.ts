export type Team = "home" | "away";

export interface Player {
  id: string;
  team: Team;
  number: number;
  role: string;
  name?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Ball {
  x: number;
  y: number;
  owner_id: string | null;
}

export interface PassArrow {
  id: string;
  from_id: string;
  to_id: string | null;
  x2: number | null;
  y2: number | null;
}

export type AnnotationKind = "press" | "run" | "zone";

export interface Annotation {
  id: string;
  kind: AnnotationKind;
  team: Team;
  points: [number, number, number, number];
}

export interface Frame {
  label: string;
  duration_ms: number;
  players: Player[];
  ball: Ball;
  passes: PassArrow[];
  annotations: Annotation[];
}

export interface ScenarioSummary {
  id: number;
  slug: string;
  title: string;
  description: string;
  home_label: string;
  away_label: string;
  home_formation: string;
  away_formation: string;
  is_seed: boolean;
  frame_count: number;
  updated_at: string;
}

export interface Scenario extends ScenarioSummary {
  frames: Frame[];
}

export interface PassResult {
  id: string;
  from_id: string;
  to_id: string | null;
  start: [number, number];
  end: [number, number];
  p_success: number;
  xt_start: number;
  xt_end: number;
  xt_gain: number;
  lines_broken: number;
  opponents_bypassed: number;
  line_breaking_score: number;
}

export interface Lane {
  from_id: string;
  to_id: string;
  p_success: number;
  xt_gain: number;
  xt_if_completed: number;
  lines_broken: number;
  dangerous: boolean;
}

export interface VoronoiCell {
  player_id: string;
  team: Team;
  polygon: [number, number][];
  area: number;
}

export interface Analysis {
  attacking_team: Team;
  xt_grid: number[][];
  xt_context: number[][];
  control: { cols: number; rows: number; home: number[][] };
  voronoi: VoronoiCell[];
  passes: PassResult[];
  lanes: Lane[];
  metrics: {
    net_xt_gain: number;
    line_breaking_score: number;
    home_control: number;
    home_voronoi_share: number;
    dangerous_lanes: number;
    ball_xt: number;
  };
}

export interface SequencePoint {
  index: number;
  label: string;
  attacking_team: Team;
  net_xt_gain: number;
  line_breaking_score: number;
  home_control: number;
  ball_xt: number;
}

export interface NetworkNode {
  player_id: string;
  number: number;
  role: string;
  name?: string;
  x: number;
  y: number;
  touches: number;
  passes_made: number;
  progressive: number;
  xt_added: number;
}

export interface TeamNetwork {
  team: Team;
  nodes: NetworkNode[];
  edges: { source: string; target: string; count: number }[];
  total_passes: number;
  progressive_passes: number;
  xt_added: number;
}

export interface PassNetwork {
  scenario_id: number;
  home: TeamNetwork;
  away: TeamNetwork;
}

export interface FormationTemplate {
  key: string;
  label: string;
  description: string;
  players: Player[];
}

export type TacticDetails = Pick<Scenario, "title" | "description" | "home_label" | "away_label" | "home_formation" | "away_formation">;

export type Mode = "preset" | "custom";

export type Tool = "move" | "pass" | "press" | "run" | "zone" | "erase";

export interface Layers {
  xt: boolean;
  control: boolean;
  voronoi: boolean;
  lanes: boolean;
}

export type PitchView = "full" | "half";
export type Interpolation = "linear" | "cubic";
