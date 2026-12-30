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
  "atom-lite": top(9.5), "atom-matrix-v11": top(13.6), "atoms3": top(12.6), "atoms3r": top(12.6), "atoms3-lite": top(9.5), "atom-voices3r": top(16.8), "capsule-v11": top(16.2, 18), "nanoc6": top(9.5, 9), "atoms3u": [{ key: "a", at: [0, 6.8, 10.3], size: [14, 12, 2] }], "dinmeter-v11": [{ key: "a", mesh: "body3" }], "vameter": [{ key: "a", at: [0, -21, 40], size: [14, 6, 3] }],
  "stamp-pico": top(4.4, 10), "stamp-c3": top(4.5, 12), "stamp-c3u": top(4.5, 12), "stamp-s3": top(4.7, 10), "stamp-s3a": top(4.7, 10), "stamp-s3bat": top(5.5, 10),
  "coreink": [{ key: "up", at: [20, 14, 9], size: [3, 5, 6] }, { key: "a", at: [20, 8, 9], size: [3, 5, 6] }, { key: "down", at: [20, 2, 9], size: [3, 5, 6] }],
};
/** Meshes of a board that turn: the wheel sends steps. */
export const WHEEL: Record<string, string> = { "dial-v11": "body1", "dinmeter-v11": "body3", "vameter": "body3" };
/** A socket's mouth: its middle, the way it opens, and the direction of its long side. */
export interface Plug {
  at: Vec; out: Vec; along: Vec;
  /** the housing's colour, when the model itself has none there */ shell?: string;
  /** wires without a plug: soldered to pads, or through a gland */ bare?: boolean; /** smaller than a Grove socket */ size?: number;
}
type Vec = [number, number, number];
const X: Vec = [1, 0, 0], Y: Vec = [0, 1, 0], DOWN: Vec = [0, 0, -1], LEFT: Vec = [-1, 0, 0], BACK: Vec = [0, 1, 0], FRONT: Vec = [0, -1, 0], D = Math.SQRT1_2;
const RED = "#c8202f", BLACK = "#26272b", BLUE = "#1f7fd0", WHITE = "#eceae2";
const lying = (x: number, y: number, z: number, out: Vec, shell?: string): Plug => ({ at: [x, y, z], out, along: [-out[1] + 0, out[0] + 0, 0], ...(shell ? { shell } : { bare: true }) }), under = (x: number, y: number, z: number, along: Vec, shell: string): Plug => ({ at: [x, y, z], out: DOWN, along, shell });
/** The sockets that the models leave out, in the order of the board's ports after the ones that are modelled. Every line is
 * measured on M5Stack's photographs and size drawings, with `bun tools/sides.ts` beside them. Never guess one: a plug in a
 * tripod hole is the first thing that somebody who owns the board will see. */
export const SOCKETS: Record<string, Plug[]> = {
  // A beside USB-C at the left; B and C are in the DIN base, at the top.
  "cores3": [lying(-10.4, 27, 13.5, BACK, BLACK), lying(10.9, 27, 13.5, BACK, BLUE)],
  "core2-v11": [lying(-27, -14.4, 7.6, LEFT, RED)], "core2-v13": [lying(-27, -14.4, 7.6, LEFT, RED)],
  "fire-v27": [lying(-27, -13.8, 20, LEFT, RED), lying(-9.2, 27, 13.4, BACK, BLACK), lying(9.2, 27, 13.4, BACK, BLUE)],
  // The Tough keeps its sockets inside; the cables leave through the gland.
  "tough": [lying(-2.8, -37, 14, FRONT), lying(2.8, -37, 14, FRONT), lying(0, -37, 10.6, FRONT)],
  "tab5": [lying(-64, -26.3, 3.3, LEFT, RED)],
  // A small socket (1.25 mm) under the label on the back.
  "papers3": [{ ...under(11.8, -30.4, 0, X, WHITE), bare: true, size: 0.72 }],
  "stopwatch": [lying(18.3, -18.3, 7.7, [D, -D, 0], WHITE)],
  "atoms3u": [lying(0, -20.2, 7.4, FRONT, WHITE)],
  "cardputer-v11": [lying(-42, 18.8, 11.9, LEFT, WHITE)], "cardputer-adv": [lying(-42, 18.8, 11.9, LEFT, WHITE)],
  // Both of these look out of a panel, with their sockets behind it.
  "dial-v11": [under(-17.2, 0, 1.8, Y, RED), under(17.2, 0, 1.8, Y, BLACK)], "dinmeter-v11": [under(-12.6, 3.7, 6, Y, WHITE), under(-19.5, 3.7, 6, Y, WHITE)],
  "capsule-v11": [lying(0, -20, 7.6, FRONT, WHITE)], "vameter": [lying(0, -23.4, 20.7, FRONT, WHITE)],
  "stamplc": [{ at: [13.2, 0, 28], out: [0, 0, 1], along: X, shell: RED }, { at: [24.5, 0, 28], out: [0, 0, 1], along: X, shell: BLUE }],
  // Stamps have pads: port A at the lower end of the Pico, at the left of the others.
  "stamp-pico": [lying(0, -12, 1.2, FRONT)], "stamp-c3": [lying(-10, -10, 1.2, LEFT)], "stamp-c3u": [lying(-10, -10, 1.2, LEFT)], "stamp-s3": [lying(-9, 4, 1.2, LEFT)], "stamp-s3a": [lying(-9, 4, 1.2, LEFT)], "stamp-s3bat": [lying(-8.9, 2, 1.2, LEFT)],
  "unit-roller485-lite": [lying(0, -20, 5, FRONT, WHITE)],
};
export function plugsOf(id: string, found: { box: number[]; out: number[] }[]): Plug[] {
  const list: Plug[] = found.map((s) => { const [x0, y0, z0, x1, y1, z1] = s.box as unknown as Box, out = s.out as Vec, c: Vec = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]; return { at: [out[0] > 0 ? x1 : out[0] < 0 ? x0 : c[0], out[1] > 0 ? y1 : out[1] < 0 ? y0 : c[1], out[2] ? z1 : c[2]], out, along: out[2] ? (x1 - x0 > y1 - y0 ? X : Y) : [-out[1] + 0, out[0] + 0, 0] }; });
  if (id === "unit-pahub-v21") { // channels 0 to 5 go round: up the right side, down the left
    const s = list.splice(1), round = (p: Plug) => (p.at[0] > 0 ? p.at[1] : 100 - p.at[1]); list.push(...s.sort((a, b) => round(a) - round(b))); }
  return [...list, ...(SOCKETS[id] ?? [])];
}
/** How a product stands on the table when it cannot lie: leaning back by some degrees, or in a panel with the hole that it is made for (mm). */
export interface Stand { lean?: number; panel?: { w: number; h: number; hole: [number, number] | number; z: number }; lift: number }
export const STANDS: Record<string, Stand> = {
  "papers3": { lean: 20, lift: 0 },
  "dial-v11": { panel: { w: 64, h: 64, hole: 45, z: 9 }, lift: 15 },
  "dinmeter-v11": { panel: { w: 66, h: 44, hole: [46, 23], z: 20.8 }, lift: 14 },
};
