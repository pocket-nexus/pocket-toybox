// Where things are on the products, in the millimetres of their models: x to the right, y away from the plug, z up.
import { product } from "./products.ts";

export interface Rect { x: number; y: number; z: number; w: number; h: number; round?: boolean }
type Box = readonly [number, number, number, number, number, number];
/** Panels that fill only a part of the glass in front of them. */
const PANEL: Record<string, Partial<Rect>> = Object.fromEntries([
  ...["core2-v11", "core2-v13", "cores3", "cores3-se", "cores3-lite"].map((id) => [id, { w: 40.8, h: 30.6, y: 3.6 }]), ["fire-v27", { w: 40.8, h: 30.6 }], ["tough", { w: 40.8, h: 30.6, y: 2 }], ["coreink", { w: 25.6, h: 25.6, y: 3.2 }], ["stopwatch", { w: 43.6, h: 43.6 }],
]);
const margin: Record<string, number> = { "tab5": 0, "papers3": 0, "atom-matrix-v11": 0 };
/** The picture's place: as large as the glass allows with the board's own proportions. `width` and `height` turn it when the glass stands the other way. */
export function screenRect(id: string, glass: Box, width: number, height: number): Rect {
  const [x0, y0, , x1, y1, z] = glass, m = margin[id] ?? 0.5, gw = x1 - x0 - m * 2, gh = y1 - y0 - m * 2, k = Math.min(gw / width, gh / height), own = PANEL[id];
  return { x: (x0 + x1) / 2, y: own?.y ?? (y0 + y1) / 2, z: z + 0.04, w: own?.w ?? width * k, h: own?.h ?? height * k, ...(product(id).host?.screen.round && { round: true }) };
}
/** Keys that can be pushed on the model: a mesh of its own, or a box round the place. */
export interface Spot { key: string; mesh?: string; at?: [number, number, number]; size?: [number, number, number] }
const top = (z: number, w = 20): Spot[] => [{ key: "a", at: [0, 0, z], size: [w, w, 2] }];
export const SPOTS: Record<string, Spot[]> = {
  "sticks3": [{ key: "a", mesh: "body2" }, { key: "b", at: [12, 4, 8], size: [2.4, 9, 5] }], "stickc-plus": [{ key: "a", at: [0, -11, 13.5], size: [12, 8, 2.4] }, { key: "b", at: [12, 6, 7], size: [2.4, 8, 5] }], "stickt2": [{ key: "a", at: [3.2, -11, 23.6], size: [12, 8, 2.4] }, { key: "b", at: [15, 6, 12], size: [2.4, 8, 6] }],
  "stopwatch": [{ key: "a", mesh: "body2" }, { key: "b", mesh: "body3" }], "fire-v27": [{ key: "a", at: [-11, -21, 28.4], size: [9, 6, 2.6] }, { key: "b", at: [0, -21, 28.4], size: [9, 6, 2.6] }, { key: "c", at: [11, -21, 28.4], size: [9, 6, 2.6] }],
  "stamplc": [{ key: "a", at: [-19, 1.8, 31.6], size: [8, 8, 2.4] }, { key: "b", at: [-9.7, 1.8, 31.6], size: [8, 8, 2.4] }, { key: "c", at: [0, 1.8, 31.6], size: [8, 8, 2.4] }],
  "atom-lite": top(9.5), "atom-matrix-v11": top(13.6), "atoms3": top(12.6), "atoms3r": top(12.6), "atoms3-lite": top(9.5), "atom-voices3r": top(16.8), "capsule-v11": top(16.2, 18), "nanoc6": top(9.5, 9), "atoms3u": top(10.3, 14), "dinmeter-v11": [{ key: "a", mesh: "body3" }], "vameter": [{ key: "a", at: [0, -21, 40], size: [14, 6, 3] }],
  "stamp-pico": top(4.4, 10), "stamp-c3": top(4.5, 12), "stamp-c3u": top(4.5, 12), "stamp-s3": top(4.7, 10), "stamp-s3a": top(4.7, 10), "stamp-s3bat": top(5.5, 10),
  "coreink": [{ key: "up", at: [20, 14, 9], size: [3, 5, 6] }, { key: "a", at: [20, 8, 9], size: [3, 5, 6] }, { key: "down", at: [20, 2, 9], size: [3, 5, 6] }],
};
/** Meshes of a board that turn: the wheel sends steps. */
export const WHEEL: Record<string, string> = { "dial-v11": "body1", "dinmeter-v11": "body3", "vameter": "body3" };
export interface Plug { at: [number, number, number]; out: [number, number, number] }
/** Sockets of boards whose models show none. Stamps have pads instead: the wires go to their edge. */
export function plugsOf(id: string, box: Box, found: { box: number[]; out: string }[]): Plug[] {
  const list: Plug[] = found.map((s) => { const [x0, y0, , x1, y1, z1] = s.box as unknown as Box, z = (s.box[2]! + z1) / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; return s.out === "up" ? { at: [cx, cy, z1], out: [0, 0, 1] } : s.out === "right" ? { at: [x1, cy, z], out: [1, 0, 0] } : { at: [cx, y0, z], out: [0, -1, 0] }; });
  if (id === "unit-pahub-v21") { const s = list.splice(1); list.push(...s.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1])); }
  const h = product(id).host; if (!h) return list.length ? list : [{ at: [0, box[1], 5], out: [0, -1, 0] }];
  const n = h.ports.length, wide = box[3] - box[0];
  if (id === "atoms3u" && !list.length) return [{ at: [0, 20.1, 5], out: [0, 1, 0] }];
  while (list.length < n) { const i = list.length; if (list.length && i < n) { list.push(i === 1 ? { at: [box[0], 6, 5], out: [-1, 0, 0] } : { at: [box[3], 6, 5], out: [1, 0, 0] }); continue; } list.push({ at: [n > 1 ? -wide * 0.25 : 0, box[1], h.ports[0]!.kind === "pins" ? 1.2 : 5], out: [0, -1, 0] }); }
  return list;
}
