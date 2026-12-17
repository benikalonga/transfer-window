/**
 * Planet states from the JPL approximate Keplerian elements (valid 1800-2050).
 * Heliocentric, ecliptic and equinox of J2000, in km and km/s.
 * Position error is a few arcminutes or less, enough for preliminary design.
 */
import type { Vec3 } from "./vec";

export const MU_SUN = 1.32712440018e11;
export const AU = 149597870.7;
export const DAY = 86400;

export interface State { r: Vec3; v: Vec3 }

export interface Planet {
  mu: number;
  radius: number;
  color: number;
  /** a [AU], e, i, L, longitude of perihelion, ascending node [deg] */
  elements: readonly number[];
  /** Change of each element per Julian century */
  rates: readonly number[];
}

export const PLANETS = {
  Mercury: { mu: 22031.78, radius: 2439.7, color: 0xa79b8e,
    elements: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    rates: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081] },
  Venus: { mu: 324858.59, radius: 6051.8, color: 0xe3c08a,
    elements: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    rates: [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418] },
  Earth: { mu: 398600.4418, radius: 6378.137, color: 0x5aa9e6,
    elements: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    rates: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0] },
  Mars: { mu: 42828.37, radius: 3396.2, color: 0xd9623b,
    elements: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    rates: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343] },
  Jupiter: { mu: 126686534, radius: 71492, color: 0xd8ad86,
    elements: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    rates: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106] },
  Saturn: { mu: 37931187, radius: 60268, color: 0xe6d3a3,
    elements: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    rates: [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794] },
} as const satisfies Record<string, Planet>;

export type PlanetName = keyof typeof PLANETS;
export const PLANET_NAMES = Object.keys(PLANETS) as PlanetName[];

/** Days since J2000 (2000-01-01 12:00). The UTC/TDB offset of ~1 min is ignored. */
export const toDays = (d: Date) => d.getTime() / (DAY * 1000) - 10957.5;
export const toDate = (days: number) => new Date((days + 10957.5) * DAY * 1000);

export function solveKepler(M: number, e: number): number {
  const m = Math.atan2(Math.sin(M), Math.cos(M));
  let E = e < 0.8 ? m : Math.PI * Math.sign(m || 1);
  for (let i = 0; i < 30; i++) {
    const step = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= step;
    if (Math.abs(step) < 1e-14) break;
  }
  return E;
}

export function planetState(name: PlanetName, days: number): State {
  const p = PLANETS[name];
  const T = days / 36525;
  const el = (i: number) => p.elements[i]! + p.rates[i]! * T;
  const rad = Math.PI / 180;
  const a = el(0) * AU, e = el(1), inc = el(2) * rad, node = el(5) * rad;
  const peri = el(4) * rad - node;
  const E = solveKepler((el(3) - el(4)) * rad, e);

  const b = Math.sqrt(1 - e * e);
  // The planet's own mass matters here: ignoring it costs Jupiter about 6 m/s.
  const n = Math.sqrt((MU_SUN + p.mu) / a ** 3);
  const edot = n / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * b * Math.sin(E);
  const vx = -a * Math.sin(E) * edot, vy = a * b * Math.cos(E) * edot;

  const [cw, sw, cn, sn, ci, si] = [Math.cos(peri), Math.sin(peri), Math.cos(node), Math.sin(node), Math.cos(inc), Math.sin(inc)];
  const rotate = (px: number, py: number): Vec3 => [
    (cw * cn - sw * sn * ci) * px + (-sw * cn - cw * sn * ci) * py,
    (cw * sn + sw * cn * ci) * px + (-sw * sn + cw * cn * ci) * py,
    sw * si * px + cw * si * py,
  ];
  return { r: rotate(x, y), v: rotate(vx, vy) };
}
