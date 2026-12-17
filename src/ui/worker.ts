import { porkchop, type GridRequest } from "../core/mission";

self.onmessage = ({ data }: MessageEvent<{ id: number; req: GridRequest }>) => {
  const grid = porkchop(data.req);
  self.postMessage({ id: data.id, grid }, { transfer: [grid.dv.buffer] });
};
