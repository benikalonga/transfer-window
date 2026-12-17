/** Universal-variable Kepler propagation and the single-revolution Lambert problem. */
import { add, cross, dot, norm, scale, sub, type Vec3 } from "./vec";
import type { State } from "./ephemeris";

/** Stumpff functions C(z) and S(z). The series avoids cancellation near z = 0. */
export function stumpff(z: number): [number, number] {
  if (Math.abs(z) < 1e-3) {
    return [1 / 2 - z / 24 + (z * z) / 720 - z ** 3 / 40320, 1 / 6 - z / 120 + (z * z) / 5040 - z ** 3 / 362880];
  }
  if (z > 0) {
    const s = Math.sqrt(z);
    return [(1 - Math.cos(s)) / z, (s - Math.sin(s)) / (s * z)];
  }
  const s = Math.sqrt(-z);
  return [(1 - Math.cosh(s)) / z, (Math.sinh(s) - s) / (s * -z)];
}

/** Propagates any conic. Time is monotonic in chi, so a bracket makes it robust. */
export function propagate({ r, v }: State, dt: number, mu: number): State {
  if (dt === 0) return { r: [...r], v: [...v] };
  const r0 = norm(r), rv = dot(r, v) / Math.sqrt(mu);
  const alpha = 2 / r0 - dot(v, v) / mu;
  const target = Math.sqrt(mu) * dt;
  const time = (x: number) => {
    const z = alpha * x * x, [C, S] = stumpff(z);
    return {
      t: x ** 3 * S + rv * x * x * C + r0 * x * (1 - z * S),
      r: x * x * C + rv * x * (1 - z * S) + r0 * (1 - z * C),
    };
  };

  const sign = Math.sign(dt);
  let near = 0, far = (sign * Math.abs(target)) / r0;
  while (sign * (time(far).t - target) < 0) { near = far; far *= 2; }
  let x = (near + far) / 2;
  for (let i = 0; i < 100; i++) {
    const f = time(x), err = f.t - target;
    if (Math.abs(err) <= 1e-13 * Math.abs(target)) break;
    if (sign * err > 0) far = x; else near = x;
    const next = x - err / f.r;
    const inside = (next - near) * (next - far) < 0;
    const updated = inside ? next : (near + far) / 2;
    if (updated === x) break;
    x = updated;
  }

  const z = alpha * x * x, [C, S] = stumpff(z);
  const f = 1 - (x * x * C) / r0, g = dt - (x ** 3 * S) / Math.sqrt(mu);
  const r1 = add(scale(r, f), scale(v, g)), n1 = norm(r1);
  const fd = (Math.sqrt(mu) / (n1 * r0)) * x * (z * S - 1), gd = 1 - (x * x * C) / n1;
  return { r: r1, v: add(scale(r, fd), scale(v, gd)) };
}

/**
 * Finds the prograde conic joining r1 to r2 in `tof` seconds.
 * Returns null when the transfer plane is undefined (angle close to 0 or 180 deg).
 */
export function lambert(r1: Vec3, r2: Vec3, tof: number, mu: number): { v1: Vec3; v2: Vec3 } | null {
  const n1 = norm(r1), n2 = norm(r2);
  const cosNu = Math.max(-1, Math.min(1, dot(r1, r2) / (n1 * n2)));
  const way = cross(r1, r2)[2] >= 0 ? 1 : -1;
  const A = way * Math.sqrt(n1 * n2 * (1 + cosNu));
  if (tof <= 0 || Math.abs(A) < 1e-6 * Math.sqrt(n1 * n2) || 1 - cosNu < 1e-12) return null;

  const evaluate = (z: number) => {
    const [C, S] = stumpff(z);
    const y = n1 + n2 + (A * (z * S - 1)) / Math.sqrt(C);
    return { y, t: y < 0 ? -1 : ((y / C) ** 1.5 * S + A * Math.sqrt(y)) / Math.sqrt(mu) };
  };

  let lo = -4 * Math.PI ** 2, hi = 4 * Math.PI ** 2 * (1 - 1e-12);
  for (let i = 0; i < 12 && evaluate(lo).t > tof; i++) lo *= 2;
  let z = 0;
  for (let i = 0; i < 200; i++) {
    z = (lo + hi) / 2;
    // Negative y means z is below the physical range, which also needs a larger z.
    if (evaluate(z).t < tof) lo = z; else hi = z;
    if (hi - lo < 1e-13 * Math.max(1, Math.abs(z))) break;
  }
  const { y, t } = evaluate(z);
  if (!(y > 0) || Math.abs(t - tof) > 1e-6 * tof) return null;
  const f = 1 - y / n1, g = A * Math.sqrt(y / mu), gd = 1 - y / n2;
  return { v1: scale(sub(r2, scale(r1, f)), 1 / g), v2: scale(sub(scale(r2, gd), r1), 1 / g) };
}
