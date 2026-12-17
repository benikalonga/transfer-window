import "./style.css";
import { DAY, PLANETS, PLANET_NAMES, planetState, toDate, toDays, type PlanetName } from "../core/ephemeris";
import { correctTransfer } from "../core/integrate";
import { gridPoint, hohmannDays, synodicDays, transfer, type Grid, type GridRequest, type Transfer } from "../core/mission";
import { SolarScene } from "./scene";

/** Placeholder mission ownership, shown in the header. */
const MISSION = {
  name: "MISSION_NAME", //demo value
  lead: "FLIGHT_DIRECTOR_NAME", //demo value
  contact: "xxx@fakeemail.com", //demo value
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const from = $<HTMLSelectElement>("from"), to = $<HTMLSelectElement>("to"), start = $<HTMLInputElement>("start");
const chart = $<HTMLCanvasElement>("chart"), slider = $<HTMLInputElement>("time"), play = $<HTMLButtonElement>("play");
const date = (d: number) => toDate(d).toISOString().slice(0, 10);

$("mission").textContent = `${MISSION.name}, ${MISSION.lead}, ${MISSION.contact}`;
for (const n of PLANET_NAMES) { from.add(new Option(n)); to.add(new Option(n)); }
from.value = "Earth"; to.value = "Mars";

const scene = new SolarScene($("scene"));
const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
let grid: Grid | null = null, picked: { col: number; row: number } | null = null, plan: Transfer | null = null;
let job = 0, playing = false;

function search() {
  const a = from.value as PlanetName, b = to.value as PlanetName;
  const first = toDays(new Date(`${start.value}T00:00:00Z`));
  if (a === b) { status("Choose two different planets."); return; }
  if (!(first > -73000 && first < 18000)) { status("Choose a start date between 1801 and 2049."); return; }
  const hohmann = hohmannDays(a, b);
  const req: GridRequest = { from: a, to: b, start: first, span: synodicDays(a, b), cols: 220, tofMin: hohmann * 0.4, tofMax: hohmann * 1.7, rows: 140 };
  status("Searching launch dates…");
  worker.postMessage({ id: ++job, req });
  scene.frame(Math.max(PLANETS[a].elements[0], PLANETS[b].elements[0]));
}

worker.onmessage = ({ data }: MessageEvent<{ id: number; grid: Grid }>) => {
  if (data.id !== job) return;
  grid = data.grid;
  if (grid.best) select(grid.best.col, grid.best.row);
  else status("No transfer found in this window.");
};

const status = (text: string) => { $("status").textContent = text; };

function select(col: number, row: number) {
  if (!grid) return;
  const g = grid, p = gridPoint(g, col, row), t = transfer(g.from, g.to, p.depart, p.tof);
  picked = { col, row };
  plan = t;
  scene.setTransfer(g.from, t);
  draw();
  if (!t) { status("No single-revolution transfer exists at this point."); return; }
  status(g.best && g.best.col === col && g.best.row === row ? "Cheapest transfer in this window." : "Selected transfer.");
  const cells: [string, string][] = [
    ["Launch", date(t.depart)], ["Arrival", date(t.depart + t.tofDays)], ["Flight time", `${t.tofDays.toFixed(0)} days`],
    ["Launch energy C3", `${t.c3.toFixed(2)} km²/s²`], ["Departure burn", `${t.dvDepart.toFixed(2)} km/s`],
    ["Capture burn", `${t.dvArrive.toFixed(2)} km/s`], ["Total", `${t.dvTotal.toFixed(2)} km/s`],
  ];
  $("numbers").replaceChildren(...cells.map(([k, v]) => {
    const div = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = k; dd.textContent = v; div.append(dt, dd);
    return div;
  }));
  $("correction").textContent = "";
  slider.value = "0";
  showTime();
}

function draw() {
  if (!grid?.best) return;
  const g = grid, box = chart.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  chart.width = box.width * dpr; chart.height = box.height * dpr;
  const c = chart.getContext("2d")!;
  const img = new ImageData(g.cols, g.rows), lo = g.best!.dv;
  for (let row = 0; row < g.rows; row++) for (let col = 0; col < g.cols; col++) {
    const dv = g.dv[row * g.cols + col]!, i = ((g.rows - 1 - row) * g.cols + col) * 4;
    // Log scale in bands, so the edges of each band read as contour lines.
    const x = Number.isNaN(dv) ? 1 : Math.min(1, Math.log(dv / lo) / Math.log(5));
    const s = Math.floor(x * 14) / 14;
    img.data.set([255 - 225 * s ** 0.6, 200 - 168 * s ** 0.7, 87 - 40 * s, 255], i);
  }
  const buffer = new OffscreenCanvas(g.cols, g.rows);
  buffer.getContext("2d")!.putImageData(img, 0, 0);
  c.drawImage(buffer, 0, 0, chart.width, chart.height);
  if (picked) {
    const x = (picked.col / (g.cols - 1)) * chart.width, y = (1 - picked.row / (g.rows - 1)) * chart.height;
    c.strokeStyle = "#fff"; c.lineWidth = 2 * dpr;
    c.beginPath(); c.arc(x, y, 7 * dpr, 0, 7); c.stroke();
  }
  $("xmin").textContent = date(g.start); $("xmax").textContent = date(g.start + g.span);
  $("tof").textContent = `Flight time ${g.tofMin.toFixed(0)} to ${g.tofMax.toFixed(0)} days, bottom to top`;
}

function showTime() {
  if (!plan) return;
  const days = plan.depart + plan.tofDays * Number(slider.value);
  scene.setTime(days);
  $("clock").textContent = date(days);
}

chart.addEventListener("click", (e) => {
  if (!grid) return;
  const b = chart.getBoundingClientRect();
  select(Math.round(((e.clientX - b.left) / b.width) * (grid.cols - 1)), Math.round((1 - (e.clientY - b.top) / b.height) * (grid.rows - 1)));
});
chart.addEventListener("keydown", (e) => {
  const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (!move || !picked || !grid) return;
  e.preventDefault();
  select(Math.max(0, Math.min(grid.cols - 1, picked.col + move[0]!)), Math.max(0, Math.min(grid.rows - 1, picked.row + move[1]!)));
});
$("correct").addEventListener("click", () => {
  if (!plan || !grid) return;
  const g = grid, t = plan, end = t.depart + t.tofDays;
  // Endpoint planets are excluded: patched conics already covers their gravity.
  const bodies = (["Venus", "Earth", "Jupiter", "Saturn"] as PlanetName[]).filter((p) => p !== g.from && p !== g.to);
  const fix = correctTransfer(planetState(g.from, t.depart).r, t.v1, planetState(g.to, end).r, t.depart * DAY, end * DAY, bodies);
  const dv = Math.hypot(...fix.v1.map((x, i) => x - t.v1[i]!)) * 1000;
  $("correction").textContent = fix.converged
    ? `Gravity from ${bodies.join(", ")} would cause a miss of ${Math.round(fix.initialMiss).toLocaleString("en")} km. Changing departure velocity by ${dv.toFixed(2)} m/s brings it under 1 km.`
    : `Correction did not converge after ${fix.iterations} iterations. Try a different transfer.`;
});
for (const el of [from, to, start]) el.addEventListener("change", search);
slider.addEventListener("input", showTime);
play.addEventListener("click", () => { playing = !playing; play.textContent = playing ? "Pause" : "Play"; });
new ResizeObserver(draw).observe(chart);

let previous = performance.now();
requestAnimationFrame(function tick(now) {
  if (playing && plan) {
    slider.value = String((Number(slider.value) + (now - previous) / 12000) % 1);
    showTime();
  }
  previous = now;
  requestAnimationFrame(tick);
});
search();
