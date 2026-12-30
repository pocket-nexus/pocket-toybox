// The sockets sit where they are on the real products. Somebody who owns a CoreS3 sees at once when they do not.
import { expect, test } from "bun:test";
import index from "../assets/models.json";
import { PRODUCTS } from "../src/catalog/products.ts";
import { plugsOf, SOCKETS, type Plug } from "../src/catalog/shapes.ts";

const models = index as unknown as Record<string, { box: number[]; sockets: { box: number[]; out: number[] }[] }>, of = (id: string) => plugsOf(id, models[id]!.sockets);
test("every port and every plug has a measured place", () => {
  for (const p of PRODUCTS) { if (p.base) continue; const n = p.host ? p.host.ports.length : 1 + (p.unit!.sockets?.length ?? 0); expect(`${p.id} ${of(p.id).length}`).toBe(`${p.id} ${n}`); }
  for (const id of Object.keys(SOCKETS)) expect(PRODUCTS.some((p) => p.id === id)).toBe(true);
});
test("they open outwards, at the side of the body that they look out of", () => {
  for (const p of PRODUCTS) for (const s of of(p.id)) {
    const [x0, y0, , x1, y1, z1] = models[p.id]!.box as [number, number, number, number, number, number], [x, y, z] = s.at, [a, b, c] = s.out;
    expect(Math.hypot(a, b, c)).toBeCloseTo(1, 5); expect(a * s.along[0] + b * s.along[1] + c * s.along[2]).toBeCloseTo(0, 5);
    expect(x >= x0 - 0.5 && x <= x1 + 0.5 && y >= y0 - 0.5 && y <= y1 + 0.5 && z >= 0 && z <= z1).toBe(true);
    // Ears and clips stick out of some shells, never by more than 12 mm.
    if (!c && a && b) expect(Math.hypot(x, y)).toBeGreaterThan(x1 - 1); else if (!c) expect(a ? (a > 0 ? x1 - x : x - x0) : b > 0 ? y1 - y : y - y0).toBeLessThan(12);
  }
});
const side = (s: Plug) => (s.out[2] ? (s.out[2] > 0 ? "up" : "down") : s.out[0] && s.out[1] ? "corner" : s.out[0] ? (s.out[0] > 0 ? "right" : "left") : s.out[1] > 0 ? "top" : "bottom");
test("with the picture upright, as on M5Stack's photographs", () => {
  const seen = Object.fromEntries(PRODUCTS.filter((p) => p.host).map((p) => [p.id, of(p.id).map((s, i) => `${p.host!.ports[i]!.name} ${side(s)}`).join(", ")]));
  for (const id of ["core2-v11", "core2-v13", "cores3-se", "cores3-lite", "tab5", "cardputer-v11", "cardputer-adv"]) expect(seen[id]).toBe("A left");
  expect(seen["cores3"]).toBe("A left, B top, C top"); expect(seen["fire-v27"]).toBe("A left, B top, C top"); expect(seen["stopwatch"]).toBe("A corner"); expect(seen["stamplc"]).toBe("A up, C up"); expect(seen["dial-v11"]).toBe("A down, B down");
  for (const id of ["atom-lite", "atoms3", "atoms3r", "sticks3", "stickc-plus", "coreink", "vameter", "capsule-v11", "atoms3u"]) expect(seen[id]).toBe("A bottom");
  // Port A of the Tab5 is low on the short side, below the headset; the hole in the middle of the long side is for a tripod.
  expect(of("tab5")[0]!.at[1]).toBeLessThan(-20); expect(of("cores3").map((s) => Math.sign(s.at[0]))).toEqual([-1, -1, 1]);
});
