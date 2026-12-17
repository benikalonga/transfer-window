import { describe, expect, it } from "vitest";
import { AU, DAY, MU_SUN, PLANET_NAMES, planetState, solveKepler, toDate, toDays, type State } from "../src/core/ephemeris";
import { correctTransfer, integrate } from "../src/core/integrate";
import { burn, porkchop, synodicDays, transfer } from "../src/core/mission";
import { lambert, propagate } from "../src/core/twobody";
import { cross, dot, norm, scale, sub, type Vec3 } from "../src/core/vec";

const MU = 398600.4418;
const gap = (a: Vec3, b: Vec3) => norm(sub(a, b));
const day = (iso: string) => toDays(new Date(`${iso}T00:00:00Z`));

describe("ephemeris", () => {
  it("solves Kepler's equation up to high eccentricity", () => {
    for (const e of [0, 0.3, 0.9, 0.99]) for (let M = -3; M <= 3; M += 0.37) {
      const E = solveKepler(M, e);
      expect(E - e * Math.sin(E)).toBeCloseTo(M, 11);
    }
  });
  it("puts Earth at perihelion in early January and round-trips dates", () => {
    expect(norm(planetState("Earth", day("2025-01-04")).r) / AU).toBeCloseTo(0.9833, 3);
    expect(toDate(toDays(new Date(0))).getTime()).toBe(0);
  });
  it("returns velocities consistent with the positions", () => {
    for (const p of PLANET_NAMES) {
      const h = 0.01, s = planetState(p, 9000);
      const v = scale(sub(planetState(p, 9000 + h).r, planetState(p, 9000 - h).r), 1 / (2 * h * DAY));
      expect(gap(v, s.v)).toBeLessThan(2e-3);
    }
  });
});

describe("two-body motion", () => {
  it("matches the published Lambert example (Vallado, 76 min transfer)", () => {
    const { v1, v2 } = lambert([15945.34, 0, 0], [12214.83899, 10249.46731, 0], 4560, MU)!;
    expect(gap(v1, [2.058913, 2.915965, 0])).toBeLessThan(1e-5);
    expect(gap(v2, [-3.451565, 0.910315, 0])).toBeLessThan(1e-5);
  });
  it("conserves energy and momentum for ellipses and hyperbolas, and reverses", () => {
    for (const speed of [7.2, 9.5, 14]) {
      const s: State = { r: [7000, 300, -200], v: [0.4, speed, 1.1] };
      const e = (q: State) => dot(q.v, q.v) / 2 - MU / norm(q.r);
      const out = propagate(s, 20000, MU);
      expect(e(out)).toBeCloseTo(e(s), 8);
      expect(gap(cross(out.r, out.v), cross(s.r, s.v)) / norm(cross(s.r, s.v))).toBeLessThan(1e-10);
      expect(gap(propagate(out, -20000, MU).r, s.r)).toBeLessThan(1e-3);
    }
  });
  it("closes the loop: Lambert velocities propagate to the target", () => {
    let solved = 0;
    for (let d = 8000; d < 8800; d += 61) for (const tof of [90, 180, 320, 450]) {
      const r1 = planetState("Earth", d).r, r2 = planetState("Mars", d + tof).r;
      const arc = lambert(r1, r2, tof * DAY, MU_SUN);
      if (!arc) continue;
      solved++;
      expect(gap(propagate({ r: r1, v: arc.v1 }, tof * DAY, MU_SUN).r, r2)).toBeLessThan(100);
    }
    expect(solved).toBeGreaterThan(50);
  });
  it("rejects an undefined transfer plane", () => {
    expect(lambert([1e8, 0, 0], [-1.5e8, 0, 0], 200 * DAY, MU_SUN)).toBeNull();
  });
});

describe("numerical integration", () => {
  const kepler = (_: number, r: Vec3) => scale(r, -MU / norm(r) ** 3);
  it("agrees with the analytic solution on an eccentric orbit", () => {
    const s: State = { r: [6800, 0, 0], v: [0, 9.8, 1] };
    expect(gap(integrate(s, 0, 60000, kepler, 1e-12).r, propagate(s, 60000, MU).r)).toBeLessThan(0.05);
  });
  it("removes the miss caused by Jupiter and Venus", () => {
    const t = transfer("Earth", "Mars", day("2026-11-05"), 310)!;
    const fix = correctTransfer(planetState("Earth", t.depart).r, t.v1, planetState("Mars", t.depart + 310).r,
      t.depart * DAY, (t.depart + 310) * DAY, ["Venus", "Jupiter"]);
    expect(fix.initialMiss).toBeGreaterThan(100);
    expect(fix.converged).toBe(true);
    expect(gap(fix.v1, t.v1)).toBeLessThan(0.1);
  });
});

describe("mission design", () => {
  it("gives the standard cost of escaping low Earth orbit", () => {
    expect(burn("Earth", 0, 300, 300)).toBeCloseTo(3.2, 1);
  });
  it("finds the real 2020 Mars window", () => {
    const g = porkchop({ from: "Earth", to: "Mars", start: day("2020-05-01"), span: 180, cols: 46, tofMin: 150, tofMax: 330, rows: 37 });
    const depart = toDate(g.start + (g.span * g.best!.col) / (g.cols - 1));
    expect(depart.getUTCFullYear() * 100 + depart.getUTCMonth() + 1).toBe(202007);
    expect(transfer("Earth", "Mars", day("2020-07-30"), 203)!.c3).toBeGreaterThan(12);
    expect(transfer("Earth", "Mars", day("2020-07-30"), 203)!.c3).toBeLessThan(17);
  });
  it("knows the Earth-Mars synodic period", () => expect(synodicDays("Earth", "Mars")).toBeCloseTo(779.9, 0));
});
