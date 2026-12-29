#!/usr/bin/env bun
// Screens of several gadgets on one sheet, to look at.   bun tools/sheet.ts out.png "cores3 unit-env-iii unit-fan" "sticks3" ...
import sharp from "sharp";
import { shapeOf } from "../src/core/gadget.ts";
import { apps, gadget, Lab } from "./lab.ts";
const [out, ...specs] = Bun.argv.slice(2), H = 260; const tiles: { input: Buffer; left: number; top: number }[] = []; let x = 8, y = 8;
for (const spec of specs) {
  const [host, ...rest] = spec.split(" "), app = rest.find((r) => r.startsWith("+"))?.slice(1), units = rest.filter((r) => !r.startsWith("+")); try {
    const lab = await Lab.start(gadget(host, units, app ? { ...apps[app] } : apps.auto)); await lab.run(240); const s = shapeOf(host), w = s.width * s.density, h = s.height * s.density, k = Math.min(H / h, 420 / w), tw = Math.round(w * k), input = await sharp(lab.pixels!, { raw: { width: w, height: h, channels: 4 } }).removeAlpha().resize(tw, Math.round(h * k), { kernel: k > 1 ? "nearest" : "lanczos3" }).png().toBuffer();
    if (x + tw > 1500) { x = 8; y += H + 12; } tiles.push({ input, left: x, top: y }); x += tw + 12; const bad = lab.logs.filter((l) => /error|warn/.test(l)); if (bad.length) console.log(spec, bad.slice(0, 4)); lab.stop();
  } catch (e) { console.log("FAILED", spec, String((e as Error).message).slice(0, 400)); }
}
await sharp({ create: { width: 1510, height: y + H + 8, channels: 3, background: "#999" } }).composite(tiles).png().toFile(out!); process.exit(0);
