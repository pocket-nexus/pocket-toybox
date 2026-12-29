// One board: PocketJS's wasm runtime, one app with its drivers, and the chips on the other end of the wires.
// A new program means a new worker, as flashing a board restarts it.
import { createWasmUi } from "pocketjs/platforms/web/wasm-ops.js";
import { canvasRasterizer, installRuntimeGlyphs } from "pocketjs/platforms/web/runtime-glyphs.js";
import { createSimBus } from "../sim/index.ts";
import type { BusTrace } from "../sim/contract.ts";
import type { FromBoard, Level, States, ToBoard } from "../core/types.ts";

const realm = globalThis as unknown as Record<string, any>;
const post = (message: FromBoard, transfer: Transferable[] = []) => (globalThis as unknown as Worker).postMessage(message, transfer);
const text = (e: unknown) => { const { stack, message } = (e ?? {}) as Error; return (stack && message && !stack.includes(message) ? `${message}\n${stack}` : String(stack ?? e)).slice(0, 6000); }; // Safari leaves the message out of the stack

type Sim = ReturnType<typeof createSimBus>;
let ui: Awaited<ReturnType<typeof createWasmUi>> | undefined, sim: Sim | undefined, hash: bigint | undefined, frames = 0, watch = { trace: false, states: false }, hz = 60, lastStates = "";
let trace: BusTrace[] = []; const spare: ArrayBuffer[] = [];

for (const level of ["log", "warn", "error"] as Level[]) {
  const own = console[level].bind(console);
  console[level] = (...args: unknown[]) => { if (level === "error") own(...args); post({ t: "log", level, text: args.map((a) => (typeof a === "string" ? a : a instanceof Error ? text(a) : JSON.stringify(a))).join(" ").slice(0, 4000), frame: frames }); };
}
globalThis.addEventListener?.("unhandledrejection", (e) => post({ t: "log", level: "error", text: text((e as PromiseRejectionEvent).reason), frame: frames }));

/** The app's own driver clients, as `useDriver` hands them out. */
const hub = () => realm.__pocketModules?.["@pocketjs/targets/drivers/runtime"]?.driverHub as { records: Map<string, { iface: { state: Record<string, string>; methods: Record<string, unknown> }; client?: Record<string, (...a: unknown[]) => unknown>; cells: Map<string, { get(): unknown }> }> } | undefined;
function states(): States {
  const out: States = {}; for (const [name, r] of hub()?.records ?? []) { const o: Record<string, never> = (out[name] = {}); for (const k of Object.keys(r.iface.state)) o[k] = r.cells.get(k)!.get() as never; } return out;
}
async function boot(m: Extract<ToBoard, { t: "boot" }>) {
  const t0 = performance.now(), s = m.shape, host = await createWasmUi(m.wasm, { width: s.width, height: s.height, rasterDensity: s.density }); hz = s.hz;
  realm.frame = undefined; realm.__simHz = s.hz;
  // The chips run on the board's time, not the page's: a tab that slept does not come back to a hot room.
  sim = createSimBus({ ports: m.ports, rig: m.rig, now: () => (frames * 1000) / hz, random: Math.random, trace: (line) => { if (watch.trace && trace.length < 400) trace.push(line); } });
  for (const [id, w] of Object.entries(m.worlds)) sim.setWorld(id, w);
  realm.pocketBus = sim.bus;
  let glyphs: { flush(): void } | null = null;
  host.boot(m.program.js, {
    pak: m.program.pak, sourceName: "app.js", host: s.host, tickHz: s.hz, renderScale: s.density,
    beforeEvaluate(ops: unknown) { glyphs = typeof OffscreenCanvas === "function" ? installRuntimeGlyphs(ops, { rasterize: canvasRasterizer({}) }) : null; },
    afterFrame() { glyphs?.flush(); },
  });
  ui = host; post({ t: "ready", ms: performance.now() - t0 }); post({ t: "about", drivers: Object.fromEntries([...(hub()?.records ?? [])].map(([k, r]) => [k, { state: { ...r.iface.state }, methods: Object.fromEntries(Object.entries(r.iface.methods).map(([m, a]) => [m, [...(a as string[])]])) }])) });
}
function turn(m: Extract<ToBoard, { t: "turn" }>) {
  if (!ui || !sim) return;
  if (m.worlds) for (const [id, w] of Object.entries(m.worlds)) sim.setWorld(id, w);
  const t0 = performance.now();
  for (let i = 0; i < m.turns; i++) { frames++; sim.tick(1000 / hz); ui.advance(i ? { buttons: m.facts.buttons, contacts: m.facts.contacts } : m.facts); }
  const out: Extract<FromBoard, { t: "turn" }> = { t: "turn", ms: 0, frame: frames }, move: Transferable[] = [];
  const now = ui.drawHash() as bigint;
  if (now !== hash) { hash = now; const px = ui.present() as Uint8Array; let b = spare.pop(); if (!b || b.byteLength !== px.byteLength) b = new ArrayBuffer(px.byteLength); new Uint8Array(b).set(px); out.pixels = b; move.push(b); }
  const shown = sim.shown(); for (const _ in shown) { out.shown = shown; break; }
  if (trace.length) { out.trace = trace; trace = []; }
  if (watch.states && frames % 4 < m.turns) { const s = states(), k = JSON.stringify(s); if (k !== lastStates) { lastStates = k; out.states = s; } }
  out.ms = performance.now() - t0; post(out, move);
}
let phase: "boot" | "frame" = "boot";
globalThis.addEventListener("message", async (e) => {
  const m = (e as MessageEvent<ToBoard>).data;
  try {
    if (m.t === "boot") { await boot(m); phase = "frame"; }
    else if (m.t === "turn") turn(m);
    else if (m.t === "rig") sim?.setRig(m.rig);
    else if (m.t === "buffer") { if (spare.length < 3) spare.push(m.buffer); }
    else if (m.t === "call") hub()?.records.get(m.part)?.client?.[m.method]?.(...m.args);
    else if (m.t === "watch") { watch = { trace: m.trace, states: m.states }; lastStates = ""; }
  } catch (error) { if (m.t === "call") { post({ t: "log", level: "error", text: text(error), frame: frames }); return; } ui = undefined; post({ t: "failed", phase, message: text(error) }); }
});
