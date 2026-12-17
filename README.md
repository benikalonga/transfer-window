# Transfer Window

An interplanetary mission planner that runs in the browser. Pick two planets and it searches about 30,000 launch and arrival combinations, shows the cost map, and flies the chosen transfer in 3D.

## Run it

```bash
npm install
npm test
npm run dev
```

## What is inside

| File | Purpose | How it is checked |
| --- | --- | --- |
| `core/ephemeris.ts` | Planet positions from JPL approximate elements | Earth perihelion, velocity against finite differences |
| `core/twobody.ts` | Universal-variable propagation and Lambert solver | Published example, conservation laws, closed loop |
| `core/integrate.ts` | Dormand-Prince 5(4) and shooting correction | Analytic orbit, sub-kilometre convergence |
| `core/mission.ts` | Patched-conic burns and porkchop grid | Finds the real July 2020 Mars window |
| `ui/` | Three.js scene, cost chart, web worker | |

`core/` has no dependencies. Mission names and contacts are placeholders marked with `//demo value`.

This is a preliminary design tool. Do not use it for flight operations.

See [docs/ROADMAP.md](docs/ROADMAP.md) for limits and planned work.
