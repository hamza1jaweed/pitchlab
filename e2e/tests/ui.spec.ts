import { expect, type Page, test } from "@playwright/test";

const SHOTS = process.env.PITCHLAB_SHOTS;

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => msg.type() === "error" && errors.push(`console: ${msg.text()}`));
  page.on("pageerror", (err) => errors.push(`page: ${err.message}`));
  page.on("response", (res) => res.status() >= 400 && errors.push(`http ${res.status()}: ${res.url()}`));
  page.on("requestfailed", (req) => {
    const reason = req.failure()?.errorText ?? "";
    if (!reason.includes("ERR_ABORTED")) errors.push(`network: ${req.url()} ${reason}`);
  });
  return errors;
}

/** Pixel position of a pitch coordinate on the full-pitch canvas (mirrors lib/pitch.ts). */
async function pitchPoint(page: Page, x: number, y: number) {
  const box = (await page.getByTestId("pitch-canvas").boundingBox())!;
  const vw = 105 + 7;
  const vh = 68 + 7;
  const s = Math.min(box.width / vw, box.height / vh);
  const ox = (box.width - vw * s) / 2 + 3.5 * s;
  const oy = (box.height - vh * s) / 2 + 3.5 * s;
  return { x: box.x + ox + x * s, y: box.y + oy + y * s };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12);
  await page.mouse.up();
}

async function pickTactic(page: Page, title: RegExp) {
  const select = page.getByTestId("scenario-select");
  const options = await select.locator("option").allTextContents();
  const label = options.find((o) => title.test(o));
  if (!label) throw new Error(`No tactic matching ${title} in: ${options.join(", ")}`);
  await select.selectOption({ label });
  await expect(page.getByTestId("scenario-title")).toHaveText(title);
}

async function settledMetric(page: Page) {
  const metric = page.getByTestId("metric-net-xt");
  await expect(metric).not.toHaveText("–");
  await page.waitForTimeout(400);
  return metric.textContent();
}

async function freshStart(page: Page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId("scenario-title")).toHaveText(/4-3-3 High Press/);
  await settledMetric(page);
}

test("presets switch, drag updates xT, timeline plays", async ({ page }) => {
  const errors = watchErrors(page);
  await freshStart(page);
  await expect(page.getByTestId("mode-preset")).toHaveAttribute("aria-checked", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/01-board.png` });

  await pickTactic(page, /Diamond/);
  await pickTactic(page, /Low-Block/);
  await page.getByTestId("layer-voronoi").click();
  await page.getByTestId("layer-control").click();
  await settledMetric(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/02-lowblock-layers.png` });
  await page.getByTestId("layer-voronoi").click();
  await page.getByTestId("layer-control").click();

  await pickTactic(page, /4-3-3 High Press/);
  await page.getByTestId("frame-1").click();
  const before = await settledMetric(page);

  // Frame 2: the pivot (#6 at 29,28) plays into #17 at (42,40). Drag #17 toward goal.
  await drag(page, await pitchPoint(page, 42, 40), await pitchPoint(page, 72, 36));
  await expect(page.getByTestId("dirty-flag")).toBeVisible();
  await expect.poll(() => settledMetric(page)).not.toBe(before);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/03-after-drag.png` });

  await page.getByTestId("speed-2").click();
  await page.getByTestId("frame-0").click();
  await page.getByTestId("play-toggle").click();
  const seen = new Set<string | null>();
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(220);
    seen.add(await page.getByTestId("metric-net-xt").textContent());
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/04-playing.png` });
  expect(seen.size).toBeGreaterThan(1);
  await expect(page.getByTestId("frame-4")).toHaveAttribute("aria-selected", "true", { timeout: 10_000 });

  expect(errors).toEqual([]);
});

test("pass tool, pass network tab, exports and saving a preset copy", async ({ page }) => {
  const errors = watchErrors(page);
  await freshStart(page);
  await pickTactic(page, /Diamond/);
  await settledMetric(page);

  await page.getByTestId("tool-pass").click();
  await drag(page, await pitchPoint(page, 27, 33), await pitchPoint(page, 50, 22));
  await expect(page.getByTestId("pass-list").locator("li")).toHaveCount(2);

  const json = page.waitForEvent("download");
  await page.getByTestId("export-menu").click();
  await page.getByTestId("export-json").click();
  expect((await json).suggestedFilename()).toMatch(/\.playbook\.json$/);
  const png = page.waitForEvent("download");
  await page.getByTestId("export-menu").click();
  await page.getByTestId("export-png").click();
  expect((await png).suggestedFilename()).toMatch(/\.png$/);

  await page.getByTestId("tab-network").click();
  await expect(page.getByTestId("network-home").locator("circle[data-node]")).toHaveCount(11);
  await expect(page.getByTestId("network-away").locator("circle[data-node]")).toHaveCount(11);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/05-network.png`, fullPage: true });

  await page.getByTestId("tab-board").click();
  await page.getByTestId("save").click();
  await expect(page.getByTestId("save-title")).toHaveValue(/my version/);
  await page.getByTestId("save-confirm").click();
  await expect(page.getByTestId("toast")).toHaveText(/to My tactics/);
  await expect(page.getByTestId("scenario-title")).toHaveText(/my version/);
  await expect(page.getByTestId("mode-custom")).toHaveAttribute("aria-checked", "true");

  page.once("dialog", (d) => d.accept());
  await page.getByTestId("delete-tactic").click();
  await expect(page.getByTestId("toast")).toHaveText(/Deleted/);
  await page.evaluate(() => localStorage.clear());
  expect(errors).toEqual([]);
});

test("custom formation: build, drag, tag, save, reload, animate", async ({ page }) => {
  const errors = watchErrors(page);
  await freshStart(page);

  await page.getByTestId("new-tactic").click();
  await expect(page.getByTestId("new-tactic-dialog")).toBeVisible();
  for (const key of ["4-3-3", "4-2-3-1", "3-5-2", "4-4-2", "3-4-3", "blank"]) {
    await expect(page.getByTestId(`shape-home-${key}`)).toBeVisible();
  }
  await page.getByTestId("shape-home-4-2-3-1").click();
  await page.getByTestId("shape-away-3-5-2").click();
  await page.getByTestId("home-label").fill("Playwright FC");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/07-new-tactic.png` });
  await page.getByTestId("create-tactic").click();
  await expect(page.getByTestId("scenario-title")).toHaveText("Untitled tactic");
  await expect(page.getByTestId("mode-custom")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("dirty-flag")).toBeVisible();
  await settledMetric(page);
  const lanesBefore = await page.getByTestId("lane-list").textContent();

  // The 4-2-3-1 CAM (#10) starts at (41, 34). Drag him between the lines.
  await drag(page, await pitchPoint(page, 41, 34), await pitchPoint(page, 70, 30));
  await expect.poll(() => page.getByTestId("lane-list").textContent()).not.toBe(lanesBefore);

  // A click without dragging opens the player editor for the left-back (#3 at 21, 9).
  const lb = await pitchPoint(page, 21, 9);
  await page.mouse.click(lb.x, lb.y);
  await expect(page.getByTestId("player-editor")).toBeVisible();
  await page.getByTestId("edit-number").fill("27");
  await page.getByTestId("edit-name").fill("Inverter");
  await page.getByTestId("edit-role").fill("Invert FB");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/08-player-editor.png` });

  await page.getByTestId("give-ball").click();
  await page.getByTestId("arm-pass").click();
  await expect(page.getByTestId("tool-hint")).toHaveText(/#27's pass/);
  const cam = await pitchPoint(page, 70, 30);
  await page.mouse.click(cam.x, cam.y);
  await expect(page.getByTestId("pass-list").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("pass-list")).toContainText("27 Inverter");
  await settledMetric(page);

  await page.getByTestId("tool-move").click();
  await page.getByTestId("add-frame").click();
  await expect(page.getByTestId("frame-1")).toHaveAttribute("aria-selected", "true");
  await drag(page, await pitchPoint(page, 70, 30), await pitchPoint(page, 86, 36));

  await page.getByTestId("save").click();
  await page.getByTestId("save-title").fill("E2E Inverted Full-back");
  await page.getByTestId("save-formation").fill("3-2-4-1 in possession");
  await page.getByTestId("save-notes").fill("Left-back steps inside to make a box.");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/09-save-dialog.png` });
  await page.getByTestId("save-confirm").click();
  await expect(page.getByTestId("toast")).toHaveText(/Saved "E2E Inverted Full-back"/);
  await expect(page.getByTestId("dirty-flag")).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("scenario-title")).toHaveText("E2E Inverted Full-back");
  await expect(page.getByTestId("mode-custom")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("main")).toContainText("3-2-4-1 in possession");
  await expect(page.locator("main")).toContainText("Left-back steps inside");
  await expect(page.getByTestId("pass-list")).toContainText("27 Inverter");
  await settledMetric(page);

  const saved = await page.evaluate(async () => {
    const list = await (await fetch("/api/scenarios")).json();
    const row = list.find((s: { title: string }) => s.title === "E2E Inverted Full-back");
    return (await fetch(`/api/scenarios/${row.id}`)).json();
  });
  expect(saved.frame_count).toBe(2);
  expect(saved.home_label).toBe("Playwright FC");
  const tagged = saved.frames[1].players.find((p: { id: string }) => p.id === "H3");
  expect([tagged.number, tagged.name, tagged.role]).toEqual([27, "Inverter", "Invert FB"]);

  await page.getByTestId("layer-voronoi").click();
  await page.getByTestId("layer-control").click();
  await page.getByTestId("speed-0.5").click();
  await page.getByTestId("play-toggle").click();
  const seen = new Set<string | null>();
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(180);
    seen.add(`${await page.getByTestId("metric-net-xt").textContent()} ${await page.getByTestId("metric-control").textContent()}`);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/10-custom-playing.png` });
  await expect(page.getByTestId("frame-1")).toHaveAttribute("aria-selected", "true", { timeout: 10_000 });
  expect(seen.size).toBeGreaterThan(1);

  page.once("dialog", (d) => d.accept());
  await page.getByTestId("delete-tactic").click();
  await expect(page.getByTestId("toast")).toHaveText(/Deleted/);
  await page.evaluate(() => localStorage.clear());
  expect(errors).toEqual([]);
});

test("mobile layout has no horizontal overflow", async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await freshStart(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const canvas = (await page.getByTestId("pitch-canvas").boundingBox())!;
  expect(canvas.width).toBeLessThanOrEqual(390);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/06-mobile.png`, fullPage: true });
  await page.getByTestId("new-tactic").click();
  const dialogOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(dialogOverflow).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/11-mobile-new.png` });
  expect(errors).toEqual([]);
});
