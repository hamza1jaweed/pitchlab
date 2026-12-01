# PitchLab

PitchLab is an interactive football tactical board with a pass-network analyzer and an Expected Threat (xT) simulator.
You can replay a match phase frame by frame, drag players, and draw passes, pressing triggers, runs and zones.
Each change updates the xT gain, the line-breaking score, pitch control and the dangerous passing lanes.

The app opens with three built-in scenarios:

1. 4-3-3 High Press vs. 3-2-5 Box Midfield Build-Up
2. Real Madrid 4-3-1-2 Diamond Quick Transition
3. Low-Block 5-4-1 Defending Half-Spaces

## Quick start

Requirements: Python 3.11+ and Node.js 20+.

```bash
npm run setup   # once: pip install backend deps + npm install frontend deps
npm run dev     # starts the API on :8000 and the web app on :5173
```

Open http://localhost:5173. The interactive API docs are at http://localhost:8000/docs.

### Running each server on its own

Backend:

```bash
cd backend && pip install -r requirements.txt && python -m uvicorn app.main:app --reload --port 8000
```

Frontend:

```bash
cd frontend && npm install && npm run dev
```

Vite proxies `/api` to `http://127.0.0.1:8000`.
On first boot the backend creates `backend/pitchlab.db` (SQLite) and seeds the three scenarios.
Delete that file to reset.

> The npm scripts call `node ./node_modules/...` directly rather than relying on `.bin` shims.
> That keeps them working on Windows even when the project path contains characters such as `&`.

## Using the board

The workspace has three areas:

- **Top bar.** Switch between **Preset tactics** and **Build custom tactic**, pick a tactic from the selector, start a **New custom tactic**, export, or **Save tactic**.
- **Centre.** The pitch, a one-row toolbar (drawing tools, overlays, full or half pitch) and the timeline.
- **Right panel.** Net xT gain, pitch control and the top passing lanes from the ball carrier, plus any passes you have drawn.

### Building your own tactic

1. Click **New custom tactic** and pick a starting shape for each side: 4-3-3, 4-2-3-1, 3-5-2, 4-4-2, 3-4-3 or Blank pitch.
   Blank pitch puts the keeper in goal and lines the other ten players up on the touchline, ready to place.
2. Drag any player to any spot. The analysis updates as you drag.
3. Click a player (without dragging) to edit their number, short name and role, for example `Invert FB`, `False 9` or `Box-to-Box`.
   From the same card you can give them the ball, or start a pass, press or run from them and click its target.
4. Use **Add frame** on the timeline to copy the current moment, move players into the next one, then press play to animate between frames.
5. **Save tactic** asks for a name, a formation label and tactical notes, then stores everything in SQLite.
   Saved tactics appear under **Build custom tactic** and reopen after a page reload.

### Tools

| Tool | What it does |
| --- | --- |
| Move | Drag players or the ball. Click a player to edit it. Drop the ball on a player to give them possession. Arrow keys nudge the selected player (Shift for 5 m), Enter opens the editor. |
| Pass | Drag from a player to a teammate, or into space. |
| Press | Draw a pressing trigger (red dashed arrow with a trap ring). |
| Run | Draw a curved off-ball run. |
| Zone | Shade a rectangle, such as a half-space the block protects. |
| Erase | Click a pass, arrow or zone to remove it. |

The overlay toggles turn on the xT surface, pitch control, Voronoi cells and passing lanes.
You can switch between the full pitch and the attacking half.

The **timeline** plays the frames with linear or curved (Catmull-Rom) interpolation at 0.5×, 1× or 2× speed.
Each frame tab shows that frame's net xT gain. You can also add, delete and caption frames.

Built-in tactics are read-only, so saving one creates a copy under **Build custom tactic**.
**Export JSON** downloads a `pitchlab.playbook/v1` file with your unsaved edits and the per-frame metrics.
**PNG** downloads a snapshot of the pitch canvas.

The **Pass network** tab shows Home and Away side by side:

- Node position is the player's average position, and node size reflects touches.
- Edge thickness reflects pass volume.
- Charts show progressive passes per player.

## How the numbers are computed

Coordinates are in metres on a 105 × 68 pitch. Home attacks toward x = 105.

- **xT surface (12 × 8).** Built by value iteration: `xT = P(shot)·P(goal|shot) + P(move)·Σ T·P(success)·xT`.
  Smooth parametric shot, goal and move models stand in for event data.
  Values range from about 0.006 in your own third to about 0.31 in front of goal, close to published xT grids.
- **Pitch control.** A 42 × 27 time-to-intercept grid.
  Each player reacts for 0.7 s along their velocity and then runs at 7.8 m/s.
  A logistic curve on the difference between the two teams' arrival times gives the control probability.
- **Voronoi cells.** The cells are built from positions projected 0.5 s ahead along each player's velocity.
  They are bounded exactly to the pitch by reflecting the points across each touchline (`scipy.spatial.Voronoi`).
- **Velocities.** Taken from the displacement to the next frame, or from the interpolated path during playback.
- **Pass completion.** The ball travels at 15 m/s. At each sample point along the lane, the defender's arrival time is compared with the ball's arrival time.
- **Net xT gain.** `P(success) · (xT_end − xT_start) − P(fail) · turnover cost`.
  Both xT values are weighted by the attacking side's pitch control at that point.
- **Line-breaking score.** Outfield defenders are grouped into lines by depth.
  A pass breaks a line when it crosses the line's mean x inside its width.
  Score = completion probability × (lines broken + 0.15 × opponents bypassed).
- **Dangerous lanes.** Options from the ball carrier that would add at least 0.008 xT if completed and are at least 35% likely to arrive.
- **Pass networks.** The frames' key passes are combined with a reproducible simulated possession log.
  The log is sampled around average positions, with a distance-decay and forward bias.
  A pass is progressive if it ends at least 25% closer to goal and at least 8 m further upfield.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness |
| GET | `/api/scenarios` | List scenarios |
| GET | `/api/scenarios/{id}` | Scenario with frames |
| POST | `/api/scenarios` | Create a custom tactic |
| PUT | `/api/scenarios/{id}` | Update a custom tactic's name, formation label, notes and frames |
| PUT | `/api/scenarios/{id}/frames` | Save frames only (custom tactics only) |
| DELETE | `/api/scenarios/{id}` | Delete a custom scenario |
| GET | `/api/scenarios/{id}/network` | Pass networks for the saved frames |
| POST | `/api/network` | Pass networks for posted frames |
| GET | `/api/scenarios/{id}/export` | Playbook JSON |
| GET | `/api/formations` | Starting-shape templates |
| POST | `/api/formations/lineup` | Build a 22-player frame from two templates, e.g. `{"home": "4-2-3-1", "away": "3-5-2"}` |
| GET | `/api/xt/grid` | Base 12 × 8 xT surface |
| POST | `/api/analyze` | xT, pitch control, Voronoi, pass and lane metrics for one frame |
| POST | `/api/analyze/sequence` | Per-frame summary metrics |

## Tests

```bash
npm run test:api                                  # backend unit/API tests (pytest)
cd e2e && npm install && npm run install-browser  # once
npm run test:e2e                                  # Playwright: API + UI, with both servers running
```

The Playwright suite checks:

- the API endpoints, including `/docs`, scenario loading, analysis, and saving custom frames;
- switching presets, dragging a player and confirming the xT metric changes, and sequence playback;
- drawing a pass, both exports, the pass-network tab and saving a copy of a preset;
- the custom formation flow: pick templates, drag a player, tag a player's number, name and role, draw a pass from the editor, add a frame, save, reload the page, confirm everything persisted and animate it;
- a 390 px mobile layout with no horizontal overflow.

Each UI test also fails on any console error, page error or failed request.
Set `PITCHLAB_SHOTS=<dir>` to save screenshots.

## Project layout

```
backend/
  app/main.py              FastAPI routes
  app/models.py, db.py     SQLAlchemy + SQLite
  app/schemas.py           Pydantic models
  app/seed.py              The three built-in scenarios
  app/formations.py        Starting-shape templates for custom tactics
  app/analytics/xt.py      xT value iteration
  app/analytics/pitch_control.py  Voronoi + time-to-intercept control
  app/analytics/passing.py Pass completion, xT gain, line breaking
  app/analytics/engine.py  Frame and sequence analysis
  app/analytics/network.py Pass networks
frontend/
  src/components/PitchCanvas.tsx  Canvas pitch renderer and drawing tools
  src/components/PlayerEditor.tsx, NewTacticDialog.tsx, SaveTacticDialog.tsx
  src/components/Timeline.tsx     Playback controls
  src/components/AnalyticsPanel.tsx, PassNetworkView.tsx
  src/lib/interpolate.ts          Linear / Catmull-Rom frame interpolation
e2e/                       Playwright tests
scripts/dev.mjs            Starts both servers
```

## License

MIT. See [LICENSE](LICENSE).
