// Every board of the shelf boots the app it leaves the shelf with, and shows something.
import { describe, expect, test } from "bun:test";
import { FLASHABLE, PRODUCTS } from "../src/catalog/products.ts";
import { bestSocket } from "../src/core/gadget.ts";
import { gadget, Lab } from "../tools/lab.ts";

const hosts = PRODUCTS.filter((p) => p.host);
test("the shelf holds 64 products", () => { expect(PRODUCTS.length).toBe(64); expect(new Set(PRODUCTS.map((p) => p.id)).size).toBe(64); for (const f of FLASHABLE) expect(hosts.some((h) => h.id === f && h.host!.target)).toBe(true); });
describe.each(hosts.map((h) => [h.id] as const))("%s", (id) => {
  test("boots bare and with a unit, and draws", async () => {
    const bare = gadget(id), first = ["unit-env-iii", "unit-button", "unit-relay"].find((u) => "path" in bestSocket(bare, u));
    if (product(id).ports.length) expect(first).toBeDefined();
    const labs = await Promise.all([Lab.start(bare), ...(first ? [Lab.start(gadget(id, [first]))] : [])]);
    for (const lab of labs) {
      await lab.run(90); expect(lab.pixels).toBeDefined(); expect(lab.logs.filter((l) => !l.startsWith("log"))).toEqual([]);
      const s = product(id).screen, px = lab.pixels!; expect(px.length).toBe(s.width * s.density * s.height * s.density * 4);
      if (s.width > 5) { const seen = new Set<number>(); for (let i = 0; i < px.length; i += 4) seen.add((px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!); expect(seen.size).toBeGreaterThan(1); }
    }
    if (first) expect(Object.values(labs[1]!.states)[0]!.online).toBe(true);
    for (const lab of labs) lab.stop();
  }, 20000);
});
function product(id: string) { return hosts.find((h) => h.id === id)!.host!; }
