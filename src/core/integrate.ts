/** Dormand-Prince 5(4) integration and trajectory correction with extra planets. */
import { MU_SUN, PLANETS, DAY, planetState, type PlanetName, type State } from "./ephemeris";
import { add, norm, scale, solve3, sub, type Vec3 } from "./vec";

type Accel = (t: number, r: Vec3) => Vec3;

const C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
const A = [
  [], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9],
  [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
  [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84],
];
const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];

export function integrate(
  start: State, t0: number, t1: number, accel: Accel, tol = 1e-11,
  onStep?: (t: number, s: State) => void,
): State {
  let y = [...start.r, ...start.v], t = t0;
  const dir = Math.sign(t1 - t0);
  let h = (t1 - t0) / 100;
  const deriv = (time: number, s: number[]) => [s[3]!, s[4]!, s[5]!, ...accel(time, [s[0]!, s[1]!, s[2]!])];
  const unpack = (s: number[]): State => ({ r: s.slice(0, 3) as Vec3, v: s.slice(3) as Vec3 });

  onStep?.(t, unpack(y));
  for (let steps = 0; dir * (t1 - t) > 0; steps++) {
    if (steps > 100_000) throw new Error("Integrator exceeded its step limit");
    const last = dir * (t + h - t1) >= 0;
    if (last) h = t1 - t;
    const k: number[][] = [];
    let next = y;
    for (let i = 0; i < 7; i++) {
      next = y.map((v, j) => v + h * A[i]!.reduce((s, a, m) => s + a * k[m]![j]!, 0));
      k.push(deriv(t + C[i]! * h, next));
    }
    const scaleR = Math.hypot(y[0]!, y[1]!, y[2]!), scaleV = Math.hypot(y[3]!, y[4]!, y[5]!);
    const err = Math.max(...y.map((_, j) =>
      Math.abs(h * E.reduce((s, e, m) => s + e * k[m]![j]!, 0)) / (tol * (j < 3 ? scaleR : scaleV))));
    if (err <= 1) {
      t = last ? t1 : t + h;
      y = next;
      onStep?.(t, unpack(y));
    }
    h *= Math.min(5, Math.max(0.2, 0.9 * Math.max(err, 1e-10) ** -0.2));
  }
  return unpack(y);
}

/** Sun plus third bodies, including the indirect term of the heliocentric frame. */
export function perturbedAccel(bodies: PlanetName[]): Accel {
  return (t, r) => {
    let a = scale(r, -MU_SUN / norm(r) ** 3);
    for (const name of bodies) {
      const p = planetState(name, t / DAY).r, d = sub(p, r), mu = PLANETS[name].mu;
      a = add(a, sub(scale(d, mu / norm(d) ** 3), scale(p, mu / norm(p) ** 3)));
    }
    return a;
  };
}

/** Newton shooting on departure velocity until the perturbed path reaches `target`. */
export function correctTransfer(
  r1: Vec3, guess: Vec3, target: Vec3, t0: number, t1: number, bodies: PlanetName[], tolKm = 1,
) {
  const accel = perturbedAccel(bodies);
  const fly = (v: Vec3) => integrate({ r: r1, v }, t0, t1, accel);
  let v = guess, end = fly(v);
  const initialMiss = norm(sub(end.r, target));
  let miss = initialMiss, iterations = 0;
  while (miss > tolKm && iterations < 8) {
    const h = 1e-4;
    const column = (d: Vec3) => scale(sub(fly(add(v, scale(d, h))).r, end.r), 1 / h);
    v = add(v, solve3(column([1, 0, 0]), column([0, 1, 0]), column([0, 0, 1]), sub(target, end.r)));
    end = fly(v);
    miss = norm(sub(end.r, target));
    iterations++;
  }
  return { v1: v, v2: end.v, initialMiss, miss, iterations, converged: miss <= tolKm };
}
