/** Patched-conic mission costs and the launch/arrival search grid. */
import { DAY, MU_SUN, PLANETS, planetState, type PlanetName } from "./ephemeris";
import { lambert } from "./twobody";
import { norm, sub, type Vec3 } from "./vec";

export interface Transfer {
  depart: number;
  tofDays: number;
  v1: Vec3;
  v2: Vec3;
  /** Launch energy [km^2/s^2] */
  c3: number;
  vInfArrive: number;
  dvDepart: number;
  dvArrive: number;
  dvTotal: number;
}

/** Burn at periapsis between a hyperbola and a bound orbit around a planet. */
export function burn(planet: PlanetName, vInf: number, periAlt: number, apoAlt: number) {
  const { mu, radius } = PLANETS[planet];
  const rp = radius + periAlt, ra = radius + apoAlt;
  return Math.sqrt(vInf ** 2 + (2 * mu) / rp) - Math.sqrt(mu * (2 / rp - 2 / (rp + ra)));
}

/** Leaves a 300 km circular orbit and enters a 300 x 30,000 km capture orbit. */
export function transfer(from: PlanetName, to: PlanetName, depart: number, tofDays: number): Transfer | null {
  const a = planetState(from, depart), b = planetState(to, depart + tofDays);
  const arc = lambert(a.r, b.r, tofDays * DAY, MU_SUN);
  if (!arc) return null;
  const vInf = norm(sub(arc.v1, a.v)), vInfArrive = norm(sub(arc.v2, b.v));
  const dvDepart = burn(from, vInf, 300, 300), dvArrive = burn(to, vInfArrive, 300, 30_000);
  return { depart, tofDays, ...arc, c3: vInf ** 2, vInfArrive, dvDepart, dvArrive, dvTotal: dvDepart + dvArrive };
}

export interface GridRequest {
  from: PlanetName; to: PlanetName;
  start: number; span: number; cols: number;
  tofMin: number; tofMax: number; rows: number;
}
export interface Grid extends GridRequest { dv: Float32Array; best: { col: number; row: number; dv: number } | null }

export const gridPoint = (g: GridRequest, col: number, row: number) => ({
  depart: g.start + (g.span * col) / (g.cols - 1),
  tof: g.tofMin + ((g.tofMax - g.tofMin) * row) / (g.rows - 1),
});

export function porkchop(req: GridRequest): Grid {
  const dv = new Float32Array(req.cols * req.rows).fill(NaN);
  let best: Grid["best"] = null;
  for (let row = 0; row < req.rows; row++) for (let col = 0; col < req.cols; col++) {
    const { depart, tof } = gridPoint(req, col, row);
    const t = transfer(req.from, req.to, depart, tof);
    if (!t) continue;
    dv[row * req.cols + col] = t.dvTotal;
    if (!best || t.dvTotal < best.dv) best = { col, row, dv: t.dvTotal };
  }
  return { ...req, dv, best };
}

/** Synodic period in days: how often the same launch geometry returns. */
export function synodicDays(a: PlanetName, b: PlanetName) {
  const n = (p: PlanetName) => PLANETS[p].rates[3]! / 36525 / 360;
  return 1 / Math.abs(n(a) - n(b));
}

export function hohmannDays(a: PlanetName, b: PlanetName) {
  return (365.25 / 2) * ((PLANETS[a].elements[0]! + PLANETS[b].elements[0]!) / 2) ** 1.5;
}
