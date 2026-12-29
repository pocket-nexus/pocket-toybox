// Fonts, the framework, the shipped drivers and apps from the checkout, for the tools that run in Bun.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createCompiler, type Assets } from "../src/compiler/compile.ts";
import type { Drivers } from "../src/core/gadget.ts";
import { ROOT } from "./paths.ts";
import { buildRuntime, FRAMEWORK } from "./runtime.ts";

export const FACES: Record<string, string> = { regular: "Inter-Regular.ttf", bold: "Inter-Bold.ttf", mono: "JetBrainsMono-Regular.ttf", display: "InterDisplay-Regular.ttf", "display-bold": "InterDisplay-Bold.ttf", pixel: "W95FA.otf" };
export const fontFile = (face: string) => { const f = FACES[face]; if (!f) throw new Error(`no font face ${face}`); return join(FRAMEWORK, "assets/fonts", f); };
export const assets: Assets = { font: (face) => Bun.file(fontFile(face)).arrayBuffer(), runtime: () => buildRuntime() };
export const compile = createCompiler(assets);
export const wasm = () => Bun.file(join(FRAMEWORK, "platforms/web/pocketjs.wasm")).arrayBuffer();
export function loadDrivers(): Drivers {
  const dir = join(ROOT, "node_modules/@pocketjs/targets/drivers/m5stack"), files: Record<string, string> = {}, exports: Record<string, string> = {};
  for (const f of readdirSync(dir)) { if (!f.endsWith(".ts") || f === "index.ts") continue; files[f] = readFileSync(join(dir, f), "utf8"); const m = /export const (\w+) = defineUnitDriver/.exec(files[f]); if (m) exports[f.slice(0, -3)] = m[1]; }
  return { files, exports };
}
const APPS = join(ROOT, "src/apps");
export function loadApps(): Record<string, Record<string, string>> { return Object.fromEntries(readdirSync(APPS, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => [e.name, Object.fromEntries(readdirSync(join(APPS, e.name)).filter((f) => /\.(tsx?|svg)$/.test(f)).map((f) => [f, readFileSync(join(APPS, e.name, f), "utf8")]))])); }
