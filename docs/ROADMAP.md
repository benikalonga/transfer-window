# Roadmap

## Known limits

- Single-revolution, prograde, two-impulse transfers only.
- Approximate planet positions (arcminute level), valid from 1800 to 2050.
- Departure and arrival planets are treated with patched conics.

## Planned sessions

1. **Gravity assists.** Add multi-revolution Lambert (Izzo) and powered flybys with altitude limits. Done when the planner reproduces an Earth-Venus-Earth-Jupiter route with flyby errors under 1 m/s.
2. **Global search.** Optimise launch date and flyby order with differential evolution in a worker pool. Done when it reaches the best known Cassini1 benchmark cost within 2% in five minutes.
3. **Low thrust.** Solve a Sims-Flanagan transfer with a sparse optimiser and mass constraints. Done when position and velocity defects fall below 1e-6 in scaled units.
4. **WebGPU cost maps.** Move the Lambert grid to a compute shader with a CPU fallback. Done when one million points take under a second and agree with the CPU within 1 m/s.
5. **Continuous-scale 3D.** Zoom from the solar system to a parking orbit without jitter, using a floating origin and logarithmic depth.
