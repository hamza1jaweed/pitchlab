import { ChevronDown, Download, Plus, Save, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AnalyticsPanel from "./components/AnalyticsPanel";
import NewTacticDialog, { type NewTacticChoice } from "./components/NewTacticDialog";
import PassNetworkView from "./components/PassNetworkView";
import PitchCanvas, { type PitchCanvasHandle } from "./components/PitchCanvas";
import PlayerEditor, { type ArmKind } from "./components/PlayerEditor";
import SaveTacticDialog from "./components/SaveTacticDialog";
import Timeline from "./components/Timeline";
import Toolbar, { toolHint } from "./components/Toolbar";
import { useAsyncData } from "./hooks/useAsyncData";
import { usePlayback } from "./hooks/usePlayback";
import { api } from "./lib/api";
import { downloadCanvas, downloadJson, slugify } from "./lib/export";
import { frameAt, withVelocities } from "./lib/interpolate";
import type {
  AnnotationKind, FormationTemplate, Frame, Interpolation, Layers, Mode, PitchView, Player, Scenario, ScenarioSummary,
  TacticDetails, Team, Tool,
} from "./lib/types";

type Tab = "board" | "network";

const DRAFT_ID = 0;
const LAST_KEY = "pitchlab:last-tactic";
const uid = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 9)}`;

function remember(id: number) {
  try {
    localStorage.setItem(LAST_KEY, String(id));
  } catch {
    /* storage unavailable */
  }
}

function recall(): number | null {
  try {
    const v = Number(localStorage.getItem(LAST_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

const details = (s: Scenario): TacticDetails => ({
  title: s.title, description: s.description, home_label: s.home_label, away_label: s.away_label,
  home_formation: s.home_formation, away_formation: s.away_formation,
});

export default function App() {
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [dirty, setDirty] = useState(false);
  const [tool, setToolState] = useState<Tool>("move");
  const [layers, setLayers] = useState<Layers>({ xt: true, control: false, voronoi: false, lanes: true });
  const [view, setView] = useState<PitchView>("full");
  const [interpolation, setInterpolation] = useState<Interpolation>("cubic");
  const [tab, setTab] = useState<Tab>("board");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [armedFrom, setArmedFrom] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<"new" | "save" | null>(null);
  const [formations, setFormations] = useState<FormationTemplate[] | null>(null);
  const [formationError, setFormationError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const canvasRef = useRef<PitchCanvasHandle>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  const playback = usePlayback(frames);
  const { position, playing, seek, pause } = playback;
  const frameIndex = Math.round(position);
  const atFrame = Math.abs(position - frameIndex) < 1e-6;
  const editable = !playing && atFrame && frames.length > 0;
  const mode: Mode = scenario && !scenario.is_seed ? "custom" : "preset";
  const isDraft = scenario?.id === DRAFT_ID;
  const presets = scenarios.filter((s) => s.is_seed);
  const custom = scenarios.filter((s) => !s.is_seed);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3200);
  }, []);

  const setTool = useCallback((t: Tool) => {
    setToolState(t);
    setArmedFrom(null);
    if (t !== "move") setEditingId(null);
  }, []);

  const refreshList = useCallback(async () => {
    const list = await api.listScenarios();
    setScenarios(list);
    return list;
  }, []);

  const open = useCallback((s: Scenario, unsaved = false) => {
    setScenario(s);
    setFrames(s.frames);
    setDirty(unsaved);
    setSelectedId(null);
    setEditingId(null);
    setArmedFrom(null);
    pause();
    seek(0);
    if (s.id !== DRAFT_ID) remember(s.id);
  }, [pause, seek]);

  const loadScenario = useCallback(async (id: number) => open(await api.getScenario(id)), [open]);

  useEffect(() => {
    refreshList()
      .then((list) => {
        const last = recall();
        const target = list.find((s) => s.id === last) ?? list[0];
        return target && loadScenario(target.id);
      })
      .catch((err: Error) => setLoadError(err.message));
  }, [refreshList, loadScenario]);

  useEffect(() => {
    if (dialog !== "new" || formations) return;
    api.formations().then(setFormations).catch((err: Error) => setFormationError(err.message));
  }, [dialog, formations]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setArmedFrom(null);
        setExportOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, []);

  const rendered: Frame | null = useMemo(() => {
    if (!frames.length) return null;
    return atFrame ? frames[frameIndex] : frameAt(frames, position, interpolation);
  }, [frames, atFrame, frameIndex, position, interpolation]);

  const analysisInput = useMemo(() => {
    if (!rendered) return null;
    return { players: withVelocities(frames, position, interpolation), ball: rendered.ball, passes: rendered.passes };
  }, [frames, rendered, position, interpolation]);
  const analysisKey = useMemo(() => JSON.stringify(analysisInput), [analysisInput]);
  const analysis = useAsyncData(analysisInput, analysisKey, (i, signal) => api.analyze(i.players, i.ball, i.passes, signal), playing ? 140 : 50);

  const framesKey = useMemo(() => JSON.stringify(frames), [frames]);
  const sequence = useAsyncData(frames.length ? frames : null, framesKey, (f, signal) => api.sequence(f, signal), 350);
  const network = useAsyncData(
    tab === "network" && frames.length && scenario ? frames : null,
    `${tab}:${framesKey}`,
    (f, signal) => api.network(f, scenario?.id ?? 0, scenario?.slug ?? "custom", signal),
    300,
  );

  const updateFrame = useCallback((fn: (f: Frame) => Frame) => {
    setFrames((fs) => fs.map((f, i) => (i === frameIndex ? fn(f) : f)));
    setDirty(true);
  }, [frameIndex]);

  const onMovePlayer = useCallback((id: string, x: number, y: number) => {
    updateFrame((f) => ({
      ...f,
      players: f.players.map((p) => (p.id === id ? { ...p, x, y } : p)),
      ball: f.ball.owner_id === id ? { ...f.ball, x, y } : f.ball,
    }));
  }, [updateFrame]);

  const onPatchPlayer = useCallback((id: string, patch: Partial<Pick<Player, "number" | "name" | "role">>) => {
    setFrames((fs) => fs.map((f) => ({ ...f, players: f.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) })));
    setDirty(true);
  }, []);

  const onMoveBall = useCallback((x: number, y: number, owner: string | null) => {
    updateFrame((f) => ({ ...f, ball: { x, y, owner_id: owner } }));
  }, [updateFrame]);

  const onAddPass = useCallback((fromId: string, toId: string | null, x: number, y: number) => {
    updateFrame((f) => ({ ...f, passes: [...f.passes, { id: uid("p"), from_id: fromId, to_id: toId, x2: toId ? null : x, y2: toId ? null : y }] }));
    notify(toId ? "Pass added. Its xT gain is in the panel on the right." : "Pass into space added.");
  }, [updateFrame, notify]);

  const onAddAnnotation = useCallback((kind: AnnotationKind, team: Team, points: [number, number, number, number]) => {
    updateFrame((f) => ({ ...f, annotations: [...f.annotations, { id: uid("n"), kind, team, points }] }));
  }, [updateFrame]);

  const onErase = useCallback((target: { type: "pass" | "annotation"; id: string }) => {
    updateFrame((f) =>
      target.type === "pass"
        ? { ...f, passes: f.passes.filter((p) => p.id !== target.id) }
        : { ...f, annotations: f.annotations.filter((a) => a.id !== target.id) },
    );
  }, [updateFrame]);

  const arm = (id: string, kind: ArmKind) => {
    setToolState(kind);
    setArmedFrom(id);
    setEditingId(null);
  };

  const addFrame = () => {
    const src = frames[frameIndex];
    const copy: Frame = { ...structuredClone(src), label: "", passes: [] };
    setFrames((fs) => [...fs.slice(0, frameIndex + 1), copy, ...fs.slice(frameIndex + 1)]);
    setDirty(true);
    window.setTimeout(() => seek(frameIndex + 1), 0);
  };

  const deleteFrame = () => {
    if (frames.length < 2) return;
    setFrames((fs) => fs.filter((_, i) => i !== frameIndex));
    setDirty(true);
    seek(Math.max(0, frameIndex - 1));
  };

  const renameFrame = (label: string) => updateFrame((f) => ({ ...f, label }));

  const leaveOk = () => !dirty || window.confirm("Discard your unsaved changes to this tactic?");

  const pickScenario = async (id: number) => {
    if (id === scenario?.id || !leaveOk()) return;
    try {
      await loadScenario(id);
    } catch (err) {
      notify(`Couldn't open the tactic: ${(err as Error).message}`);
    }
  };

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    if (next === "preset") {
      if (presets[0]) void pickScenario(presets[0].id);
    } else if (custom[0]) {
      void pickScenario(custom[0].id);
    } else {
      setDialog("new");
    }
  };

  const createTactic = async (choice: NewTacticChoice) => {
    if (!leaveOk()) return;
    setCreating(true);
    try {
      const frame = await api.lineup(choice.home, choice.away);
      const label = (key: string) => formations?.find((f) => f.key === key && key !== "blank")?.label ?? "";
      open({
        id: DRAFT_ID, slug: "draft", title: "Untitled tactic", description: "",
        home_label: choice.homeLabel, away_label: choice.awayLabel,
        home_formation: label(choice.home), away_formation: label(choice.away),
        is_seed: false, frame_count: 1, updated_at: new Date().toISOString(), frames: [frame],
      }, true);
      setTool("move");
      setTab("board");
      setDialog(null);
      notify("Drag players into place. Click a player to rename it or change its role.");
    } catch (err) {
      notify(`Couldn't set up the board: ${(err as Error).message}`);
    } finally {
      setCreating(false);
    }
  };

  const deleteScenario = async () => {
    if (!scenario || scenario.is_seed) return;
    if (isDraft) {
      if (!leaveOk()) return;
      setDirty(false);
      const target = custom[0] ?? presets[0];
      if (target) await loadScenario(target.id);
      return;
    }
    if (!window.confirm(`Delete "${scenario.title}"? This can't be undone.`)) return;
    try {
      await api.deleteScenario(scenario.id);
      const list = await refreshList();
      const next = list.find((s) => !s.is_seed) ?? list[0];
      if (next) await loadScenario(next.id);
      notify(`Deleted "${scenario.title}".`);
    } catch (err) {
      notify(`Couldn't delete: ${(err as Error).message}`);
    }
  };

  const save = async (d: TacticDetails) => {
    if (!scenario) return;
    setSaving(true);
    try {
      const saved = scenario.is_seed || isDraft
        ? await api.createScenario({ ...d, frames })
        : await api.updateScenario(scenario.id, { ...d, frames });
      await refreshList();
      open(saved);
      setDialog(null);
      notify(`Saved "${saved.title}" to My tactics.`);
    } catch (err) {
      notify(`Couldn't save: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const exportJson = () => {
    if (!scenario) return;
    setExportOpen(false);
    downloadJson(
      {
        format: "pitchlab.playbook/v1",
        exported_at: new Date().toISOString(),
        pitch: { length: 105, width: 68, home_attacks: "right" },
        scenario: { ...scenario, frames },
        sequence: sequence.data ?? [],
      },
      `${slugify(scenario.title)}.playbook.json`,
    );
    notify("Playbook JSON downloaded.");
  };

  const exportPng = () => {
    setExportOpen(false);
    const canvas = canvasRef.current?.canvas;
    if (!canvas || !scenario) {
      notify("Switch to the board to export a snapshot.");
      return;
    }
    downloadCanvas(canvas, `${slugify(scenario.title)}-frame-${frameIndex + 1}.png`);
    notify("Pitch snapshot downloaded.");
  };

  const armedPlayer = armedFrom ? rendered?.players.find((p) => p.id === armedFrom) : null;
  const hint = !editable
    ? "Pause playback to edit the board."
    : armedPlayer
      ? `Click where #${armedPlayer.number}'s ${tool} should go. Esc cancels.`
      : toolHint(tool);
  const teamLabel = (t: Team) => (t === "home" ? scenario?.home_label : scenario?.away_label) ?? t;
  const options = mode === "preset" ? presets : custom;
  const segment = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors ${active ? "bg-white text-[var(--color-ink)] shadow-sm" : "text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"}`;

  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--color-line)] bg-[var(--color-panel)]">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="size-7" />
            <span className="font-display text-[26px] font-bold leading-none tracking-tight">PitchLab</span>
          </div>

          <div role="radiogroup" aria-label="Mode" className="flex rounded-lg bg-[var(--color-paper)] p-0.5">
            <button role="radio" aria-checked={mode === "preset"} data-testid="mode-preset" onClick={() => switchMode("preset")} className={segment(mode === "preset")}>
              Preset tactics
            </button>
            <button role="radio" aria-checked={mode === "custom"} data-testid="mode-custom" onClick={() => switchMode("custom")} className={segment(mode === "custom")}>
              Build custom tactic
            </button>
          </div>

          <div className="order-last flex w-full min-w-0 items-center gap-1.5 sm:order-none sm:w-auto sm:flex-none">
            <label className="sr-only" htmlFor="scenario-select">{mode === "preset" ? "Preset tactic" : "Saved tactic"}</label>
            <div className="relative min-w-0 flex-1 sm:w-[300px] sm:flex-none">
              <select
                id="scenario-select"
                data-testid="scenario-select"
                value={scenario?.id ?? ""}
                onChange={(e) => void pickScenario(Number(e.target.value))}
                className="w-full appearance-none truncate rounded-md border border-[var(--color-line)] bg-white py-1.5 pr-8 pl-3 text-[13px] font-medium"
              >
                {isDraft && <option value={DRAFT_ID}>Untitled tactic (not saved)</option>}
                {options.map((s) => (
                  <option key={s.id} value={s.id}>{s.title}</option>
                ))}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--color-ink-muted)]" aria-hidden />
            </div>
            {mode === "custom" && scenario && (
              <button onClick={deleteScenario} aria-label={isDraft ? "Discard this draft" : `Delete ${scenario.title}`} title={isDraft ? "Discard draft" : "Delete tactic"} data-testid="delete-tactic" className="rounded-md p-2 text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-threat)]">
                <Trash2 size={15} />
              </button>
            )}
          </div>

          <button
            onClick={() => setDialog("new")}
            data-testid="new-tactic"
            className="flex items-center gap-1.5 rounded-md border border-[var(--color-ink)] px-3 py-1.5 text-[13px] font-semibold hover:bg-white"
          >
            <Plus size={15} /> New custom tactic
          </button>

          <div className="ml-auto flex items-center gap-1.5">
            {dirty && <span className="mr-1 text-xs text-[var(--color-ink-muted)]" data-testid="dirty-flag">Unsaved changes</span>}
            <div className="relative" ref={exportRef}>
              <button
                onClick={() => setExportOpen((o) => !o)}
                disabled={!scenario}
                aria-expanded={exportOpen}
                aria-haspopup="menu"
                data-testid="export-menu"
                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium hover:bg-[var(--color-paper)] disabled:opacity-40"
              >
                <Download size={15} /> Export
              </button>
              {exportOpen && (
                <div role="menu" className="absolute right-0 z-30 mt-1 w-48 rounded-lg bg-white p-1 shadow-lg ring-1 ring-[var(--color-line)]">
                  <button role="menuitem" onClick={exportJson} data-testid="export-json" className="block w-full rounded-md px-3 py-2 text-left text-[13px] hover:bg-[var(--color-paper)]">
                    Playbook (JSON)
                  </button>
                  <button role="menuitem" onClick={exportPng} disabled={tab !== "board"} data-testid="export-png" className="block w-full rounded-md px-3 py-2 text-left text-[13px] hover:bg-[var(--color-paper)] disabled:opacity-40">
                    Pitch image (PNG)
                  </button>
                </div>
              )}
            </div>
            <button
              onClick={() => setDialog("save")}
              disabled={!scenario}
              data-testid="save"
              className="flex items-center gap-1.5 rounded-md bg-[var(--color-ink)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--color-chalk)] hover:bg-[var(--color-turf-deep)] disabled:opacity-40"
            >
              <Save size={15} /> Save tactic
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1680px] flex-col gap-6 px-4 py-5 sm:px-6 lg:flex-row lg:items-start">
        <section className="flex min-w-0 flex-1 flex-col gap-3">
          {loadError && (
            <p role="alert" className="rounded-lg bg-[var(--color-threat)]/10 px-4 py-3 text-[var(--color-threat)]">
              Couldn't reach the PitchLab API ({loadError}). Start the backend with <code>uvicorn app.main:app --port 8000</code> and reload.
            </p>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-[28px] font-bold leading-tight" data-testid="scenario-title">
                {scenario?.title ?? "Loading tactics…"}
              </h1>
              {scenario && (
                <p className="max-w-[80ch] text-[13px] text-[var(--color-ink-soft)]">
                  <span className="font-semibold text-[var(--color-cobalt)]">{scenario.home_label}</span>
                  {scenario.home_formation && ` ${scenario.home_formation}`} vs{" "}
                  <span className="font-semibold text-[var(--color-saffron-ink)]">{scenario.away_label}</span>
                  {scenario.away_formation && ` ${scenario.away_formation}`}
                  {scenario.description && <span className="text-[var(--color-ink-muted)]">. {scenario.description}</span>}
                </p>
              )}
            </div>
            <div role="tablist" aria-label="Workspace" className="flex rounded-md bg-[var(--color-panel)] p-0.5 text-[13px] font-medium">
              {(["board", "network"] as Tab[]).map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  data-testid={`tab-${t}`}
                  onClick={() => setTab(t)}
                  className={`rounded px-3.5 py-1.5 ${tab === t ? "bg-white shadow-sm" : "text-[var(--color-ink-muted)]"}`}
                >
                  {t === "board" ? "Board" : "Pass network"}
                </button>
              ))}
            </div>
          </div>

          {tab === "board" && rendered && (
            <>
              <Toolbar tool={tool} onTool={setTool} layers={layers} onLayers={setLayers} view={view} onView={setView} editable={editable} hint={hint} />
              <PitchCanvas
                ref={canvasRef}
                frame={rendered}
                analysis={analysis.data}
                layers={layers}
                view={view}
                tool={tool}
                editable={editable}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onMovePlayer={onMovePlayer}
                onMoveBall={onMoveBall}
                onAddPass={onAddPass}
                onAddAnnotation={onAddAnnotation}
                onErase={onErase}
                armedFrom={editable ? armedFrom : null}
                onArmedDone={() => setArmedFrom(null)}
                onEditPlayer={setEditingId}
                overlayFor={editable && tool === "move" ? editingId : null}
                overlay={(player, anchor) => (
                  <PlayerEditor
                    player={player}
                    anchor={anchor}
                    teamLabel={teamLabel(player.team)}
                    hasBall={rendered.ball.owner_id === player.id}
                    onChange={(patch) => onPatchPlayer(player.id, patch)}
                    onArm={(kind) => arm(player.id, kind)}
                    onGiveBall={() => onMoveBall(player.x, player.y, player.id)}
                    onClose={() => setEditingId(null)}
                  />
                )}
              />
              <Timeline
                frames={frames}
                sequence={sequence.data}
                position={position}
                playing={playing}
                speed={playback.speed}
                interpolation={interpolation}
                onPlay={() => {
                  setEditingId(null);
                  setArmedFrom(null);
                  playback.play();
                }}
                onPause={pause}
                onSeek={seek}
                onSpeed={playback.setSpeed}
                onInterpolation={setInterpolation}
                onDuplicate={addFrame}
                onDeleteFrame={deleteFrame}
                onRename={renameFrame}
              />
            </>
          )}
          {tab === "network" && <PassNetworkView network={network.data} scenario={scenario} loading={network.loading} />}
        </section>

        <AnalyticsPanel analysis={analysis.data} players={rendered?.players ?? []} scenario={scenario} error={analysis.error} />
      </main>

      {dialog === "new" && (
        <NewTacticDialog formations={formations} error={formationError} busy={creating} onCreate={createTactic} onClose={() => setDialog(null)} />
      )}
      {dialog === "save" && scenario && (
        <SaveTacticDialog
          initial={scenario.is_seed ? { ...details(scenario), title: `${scenario.title} (my version)` } : details(scenario)}
          createsCopy={scenario.is_seed}
          frameCount={frames.length}
          busy={saving}
          onSave={save}
          onClose={() => setDialog(null)}
        />
      )}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
        {toast && (
          <p data-testid="toast" className="rounded-lg bg-[var(--color-ink)] px-4 py-2.5 text-[13px] text-[var(--color-chalk)] shadow-lg">
            {toast}
          </p>
        )}
      </div>
    </div>
  );
}
