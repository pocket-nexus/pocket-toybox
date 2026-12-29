#!/usr/bin/env bun
// Runs a gadget without a page: compiles it, starts its worker, turns its frames as fast as they go.
//   bun tools/lab.ts <board> [unit@socket ...] [--app name] [--frames n] [--shot out.png] [--log]
import sharp from "sharp";
import { busPortsOf, product } from "../src/catalog/products.ts";
import { bestSocket, nameFor, PAHUB, plug, projectOf, refusal, shapeOf, type Gadget } from "../src/core/gadget.ts";
import type { Shown, World } from "../src/sim/contract.ts";
import type { FromBoard, States, ToBoard } from "../src/core/types.ts";
import type { BusTrace } from "../src/sim/contract.ts";
import { compile, loadApps, loadDrivers, wasm } from "./assets.ts";

export const drivers = loadDrivers(), apps = loadApps(); const engine = await wasm();
export function gadget(host: string, units: string[] = [], files = apps.auto): Gadget {
  const g: Gadget = { id: "lab", title: "", host, rig: {}, worlds: {}, files, at: [0, 0, 0], places: {} };
  for (const u of units) { const [id, at] = u.split("@") as [string, string?], to = at ? { path: at } : bestSocket(g, id); if ("why" in to) throw new Error(`${id} on ${host}: ${to.why}`); const no = refusal(g, id, to.path); if (no) throw new Error(`${id} on ${host} ${to.path}: ${no}`); const n = nameFor(g, id); g.rig = plug(g.rig, to.path, { id: n, product: id, ...(id === "unit-pahub-v21" && { address: PAHUB }) }); }
  return g;
}
export class Lab {
  readonly logs: string[] = []; readonly trace: BusTrace[] = []; shown: Record<string, Shown> = {}; states: States = {}; pixels?: Uint8Array; error?: string; ms = 0; private worlds: Record<string, World> | undefined; private wait?: () => void; buttons = 0; contacts: { surface: 0; id: number; x: number; y: number; cancelled: boolean }[] = [];
  private constructor(readonly g: Gadget, private readonly worker: Worker) {}
  static async start(g: Gadget): Promise<Lab> {
    const { written: _, ...project } = projectOf(g, drivers), shape = shapeOf(g.host), r = await compile(project, shape); if (!r.program) throw new Error(r.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.message}`).join("\n"));
    const w = new Worker(new URL("../src/run/board.worker.ts", import.meta.url).href), lab = new Lab(g, w); for (const d of r.diagnostics) lab.logs.push(`${d.severity}: ${d.file}:${d.line} ${d.message}`);
    w.onmessage = (e: MessageEvent<FromBoard>) => { const m = e.data; if (m.t === "log") lab.logs.push(`${m.level}: ${m.text}`); else if (m.t === "failed") { lab.error = m.message; lab.wait?.(); } else if (m.t === "ready") lab.wait?.(); else if (m.t === "turn") { if (m.pixels) lab.pixels = new Uint8Array(m.pixels); Object.assign(lab.shown, m.shown); if (m.trace) lab.trace.push(...m.trace); if (m.states) lab.states = m.states; lab.ms = m.ms; lab.wait?.(); } };
    w.onerror = (e) => { lab.error = e.message; lab.wait?.(); };
    const ready = new Promise<void>((f) => { lab.wait = f; }); lab.post({ t: "boot", wasm: engine, program: r.program, shape, ports: busPortsOf(product(g.host).host!), rig: g.rig, worlds: g.worlds }); await ready; if (lab.error) throw new Error(lab.error); lab.post({ t: "watch", trace: true, states: true }); return lab;
  }
  post(m: ToBoard) { this.worker.postMessage(m); }
  async run(frames: number) { for (let n = 0; n < frames && !this.error; ) { const turns = Math.min(4, frames - n); n += turns; const done = new Promise<void>((f) => { this.wait = f; }), worlds = this.worlds; this.worlds = undefined; this.post({ t: "turn", facts: { buttons: this.buttons, contacts: this.contacts }, turns, ...(worlds && { worlds }) }); await done; } if (this.error) throw new Error(this.error); }
  world(id: string, w: World) { (this.worlds ??= {})[id] = { ...this.worlds[id], ...w }; }
  async press(bit: number) { this.buttons = bit; await this.run(4); this.buttons = 0; await this.run(4); }
  async tap(x: number, y: number) { this.contacts = [{ surface: 0, id: 0, x, y, cancelled: false }]; await this.run(4); this.contacts = []; await this.run(4); }
  async shot(file: string) { const s = shapeOf(this.g.host); await sharp(this.pixels!, { raw: { width: s.width * s.density, height: s.height * s.density, channels: 4 } }).removeAlpha().png().toFile(file); }
  stop() { this.worker.terminate(); }
}
if (import.meta.main) {
  const args = Bun.argv.slice(2), flag = (f: string) => { const i = args.indexOf(f); return i < 0 ? undefined : args[i + 1]; }, app = flag("--app"), first = args.findIndex((a) => a.startsWith("--")), units = args.slice(1, first < 0 ? undefined : first);
  const lab = await Lab.start(gadget(args[0], units, app ? { ...apps.auto, ...apps[app] } : apps.auto)); await lab.run(Number(flag("--frames") ?? 180)); if (flag("--shot")) await lab.shot(flag("--shot")!); console.log(JSON.stringify(lab.states)); if (args.includes("--log")) console.log(lab.logs.join("\n"), "\n", lab.trace.slice(0, 12), Object.keys(lab.shown)); console.log(`turn ${lab.ms.toFixed(1)} ms`); process.exit(0);
}
