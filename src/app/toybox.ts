// The one state behind both views: gadgets on the table, loose parts, what runs, what is selected. The room and the bench
// read it and call these functions; neither knows the other.
import { batch, createSignal } from "solid-js";
import { createStore, produce, reconcile, unwrap } from "solid-js/store";
import { busPortsOf, product } from "../catalog/products.ts";
import { PARTS } from "../sim/index.ts";
import type { BusTrace, Shown, Value, World } from "../sim/contract.ts";
import { bestSocket, nameFor, PAHUB, partAt, parts, pathOf, plug, projectOf, readGadget, refusal, shapeOf, unplug, walk, type Drivers, type Gadget, type Place } from "../core/gadget.ts";
import type { About, CompileResult, Diagnostic, Level, Program, States } from "../core/types.ts";
import { BoardRun } from "../run/board.ts";
import { sound } from "./sound.ts";

export interface Line { level: Level | "note"; text: string; frame: number; n: number }
export interface RunInfo { state: "building" | "running" | "failed"; error?: string; diagnostics: Diagnostic[]; ms: number; fps: number; cost: number; shown: Record<string, Shown>; states: States; log: Line[]; edited: boolean; about: About }
export interface Loose { id: string; product: string; at: Place }
export type Selection = { kind: "board"; gadget: string } | { kind: "part"; gadget: string; part: string } | { kind: "loose"; id: string } | undefined;
export interface Files { base: string; drivers: Drivers; apps: Record<string, Record<string, string>>; recipes: Gadget[] }

export const [state, setState] = createStore({
  mode: "room" as "room" | "bench", gadgets: [] as Gadget[], loose: [] as Loose[], active: "", selected: undefined as Selection, runs: {} as Record<string, RunInfo>,
  muted: false, toast: undefined as { text: string; tone: "ok" | "no"; n: number } | undefined, panel: "" as "" | "builds" | "flash" | "about",
});
/** Bus lines of the active gadget. Not in the store: hundreds a second. */
export const [traceTick, setTraceTick] = createSignal(0);
export const trace: (BusTrace & { n: number })[] = [];
export const pictures = new Map<string, { width: number; height: number; rgba: Uint8Array<ArrayBuffer>; version: number }>();
/** The room listens for things that have no state: a plug that clicked in, a part that was refused. */
export type Happening = { t: "plugged"; gadget: string; part: string } | { t: "unplugged"; gadget: string; part: string } | { t: "refused"; gadget: string } | { t: "booted"; gadget: string } | { t: "added"; gadget: string };
export const listeners = new Set<(h: Happening) => void>();
const tell = (h: Happening) => { for (const f of listeners) f(h); };

export let files: Files; let wasm: ArrayBuffer, spawn: () => Worker, compiler: Worker;
const runs = new Map<string, BoardRun>(), asked = new Map<number, (r: CompileResult) => void>(), programs = new Map<string, Program>(); let count = 0, serial = 0;

export async function open(base: string, into: Files): Promise<void> {
  files = into;
  const get = async (p: string) => { const r = await fetch(base + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r; };
  const [w, script] = await Promise.all([get("pocketjs.wasm").then((r) => r.arrayBuffer()), get("board.js").then((r) => r.blob())]); wasm = w;
  const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" })); spawn = () => new Worker(url);
  compiler = new Worker(`${base}compiler.js`); compiler.postMessage({ base: new URL(base, location.href).href });
  compiler.onmessage = (e: MessageEvent<CompileResult>) => { asked.get(e.data.id)?.(e.data); asked.delete(e.data.id); };
}
const id = () => Math.random().toString(36).slice(2, 8);
export const gadget = (g: string): Gadget | undefined => state.gadgets.find((x) => x.id === g);
export const active = () => gadget(state.active);
export const info = (g: string): RunInfo | undefined => state.runs[g];
export const run = (g: string) => runs.get(g);
let toastTimer = 0;
export function toast(text: string, tone: "ok" | "no" = "ok") { setState("toast", { text, tone, n: ++serial }); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => setState("toast", undefined), 4200); }

// ---- building and running ---------------------------------------------------
const compile = (g: Gadget) => new Promise<CompileResult>((done) => { const n = ++count; asked.set(n, done); const { written: _, ...project } = projectOf(g, files.drivers); compiler.postMessage({ id: n, project, shape: shapeOf(g.host) }); });
export const program = (g: string) => programs.get(g);
const latest = new Map<string, number>();
/** Compiles the gadget's project and starts it. The old app keeps running until the new one is ready; with an error it goes on. */
export async function build(gid: string): Promise<boolean> {
  const g = gadget(gid); if (!g) return false; const turn = ++serial; latest.set(gid, turn);
  if (!state.runs[gid]) setState("runs", gid, { state: "building", diagnostics: [], ms: 0, fps: 0, cost: 0, shown: {}, states: {}, log: [], edited: false, about: {} }); else setState("runs", gid, "state", "building");
  const plain = structuredClone(unwrap(g)), r = await compile(plain); if (latest.get(gid) !== turn || !gadget(gid)) return false;
  setState("runs", gid, produce((i) => { i.diagnostics = r.diagnostics; i.ms = r.ms; if (r.ok) i.edited = false; }));
  if (!r.program) { const d = r.diagnostics[0]; setState("runs", gid, produce((i) => { i.state = "failed"; i.error = d ? `${d.file}${d.line ? `:${d.line}` : ""}  ${d.message}` : "It does not compile"; })); return false; }
  programs.set(gid, r.program); start(gid, r.program); return true;
}
const note = (gid: string, level: Line["level"], text: string, frame = 0) => setState("runs", gid, produce((i) => { i.log.push({ level, text, frame, n: ++serial }); if (i.log.length > 240) i.log.splice(0, i.log.length - 200); }));
function start(gid: string, p: Program) {
  const g = structuredClone(unwrap(gadget(gid)!)), shape = shapeOf(g.host), host = product(g.host).host!;
  runs.get(gid)?.stop(); setState("runs", gid, produce((i) => { i.state = "building"; delete i.error; i.shown = {}; i.states = {}; }));
  const fail = (phase: string, message: string) => { setState("runs", gid, produce((i) => { i.state = "failed"; i.error = message.split("\n")[0]!; })); note(gid, "error", `${phase === "boot" ? "The app did not start" : phase === "hung" ? "Stopped" : "The app stopped"}: ${message}`); sound("sad"); };
  runs.set(gid, new BoardRun({ spawn, wasm, program: p, shape, ports: busPortsOf(host), rig: g.rig, worlds: g.worlds }, {
    picture(px) { let b = pictures.get(gid); const width = shape.width * shape.density, height = shape.height * shape.density; if (!b || b.width !== width || b.height !== height) pictures.set(gid, (b = { width, height, rgba: new Uint8Array(width * height * 4), version: 0 })); b.rgba.set(px); b.version++; },
    shown: (some) => setState("runs", gid, "shown", produce((all) => { for (const [k, v] of Object.entries(some)) all[k] = v; })),
    ready: (ms) => { setState("runs", gid, "state", "running"); note(gid, "note", `Started in ${Math.round(ms)} ms`); watch(); tell({ t: "booted", gadget: gid }); },
    failed: fail, log: (level, text, frame) => note(gid, level, text, frame),
    trace(lines) { if (gid !== state.active) return; for (const l of lines) trace.push({ ...l, n: ++serial }); if (trace.length > 900) trace.splice(0, trace.length - 700); setTraceTick((n) => n + 1); },
    about: (d) => setState("runs", gid, "about", reconcile(d)),
    states: (s) => setState("runs", gid, "states", reconcile(s)),
  }));
}
export function watch() { for (const [gid, r] of runs) r.watch(state.mode === "bench" && gid === state.active, gid === state.active); }
let second = 0;
export function tick(now: number) { for (const r of runs.values()) r.tick(now); if (now - second > 1000) { second = now; for (const [gid, r] of runs) if (state.runs[gid]) setState("runs", gid, produce((i) => { i.fps = r.fps; i.cost = r.ms; })); } }

// ---- changing gadgets ---------------------------------------------------------
const edit = (gid: string, f: (g: Gadget) => void) => { setState("gadgets", (g) => g.id === gid, produce(f)); save(); };
const rewired = (gid: string) => { runs.get(gid)?.rig(structuredClone(unwrap(gadget(gid)!.rig))); void build(gid); };
export function select(s: Selection) { batch(() => { setState("selected", s); if (s && s.kind !== "loose" && s.gadget !== state.active) { trace.length = 0; setState("active", s.gadget); } }); watch(); }
export function setMode(m: "room" | "bench") { if (m === state.mode) return; setState("mode", m); watch(); }

export function addBoard(host: string, at: Place): Gadget | undefined {
  if (state.gadgets.length >= 6) { toast("Six gadgets are enough for one table. Put one back first", "no"); return undefined; }
  const g: Gadget = { id: id(), title: product(host).name, host, rig: {}, worlds: {}, files: { ...files.apps.auto! }, at, places: {} };
  batch(() => { setState("gadgets", (l) => [...l, g]); select({ kind: "board", gadget: g.id }); }); save(); void build(g.id); return g;
}
export function addGadget(from: Gadget, at: Place): Gadget {
  if (state.gadgets.length >= 6) remove(state.gadgets.find((x) => x.id !== state.active)!.id);
  const [dx, dz] = [at[0] - from.at[0], at[1] - from.at[1]], g: Gadget = { ...structuredClone(unwrap(from)), id: id(), at }; g.places = Object.fromEntries(Object.entries(g.places).map(([k, p]) => [k, [p[0] + dx, p[1] + dz, p[2]] as Place]));
  batch(() => { setState("gadgets", (l) => [...l, g]); select({ kind: "board", gadget: g.id }); }); save(); void build(g.id); tell({ t: "added", gadget: g.id }); return g;
}
export function remove(gid: string) {
  runs.get(gid)?.stop(); runs.delete(gid); pictures.delete(gid); programs.delete(gid); latest.delete(gid);
  batch(() => { setState("gadgets", (l) => l.filter((g) => g.id !== gid)); setState("runs", produce((r) => { delete r[gid]; })); if (state.selected && "gadget" in state.selected && state.selected.gadget === gid) setState("selected", undefined); if (state.active === gid) setState("active", state.gadgets[0]?.id ?? ""); }); save(); watch();
}
export const initial = (productId: string): World => Object.fromEntries((PARTS[productId]?.controls ?? []).map((c) => [c.id, c.initial]));
/** Plugs a part in. Says why when that is not possible. */
export function plugIn(gid: string, productId: string, path: string | undefined, at: Place): string | undefined {
  const g = gadget(gid); if (!g) return undefined;
  const to = path === undefined ? bestSocket(g, productId) : { path }, why = "why" in to ? to.why : refusal(g, productId, to.path);
  if (why || "why" in to) { toast(why!, "no"); sound("no"); tell({ t: "refused", gadget: gid }); return undefined; }
  const name = nameFor(g, productId);
  edit(gid, (x) => { x.rig = plug(unwrap(x.rig), to.path, { id: name, product: productId, ...(productId === "unit-pahub-v21" && { address: PAHUB }) }); x.places[name] = at; x.worlds[name] = initial(productId); });
  sound("click"); select({ kind: "part", gadget: gid, part: name }); rewired(gid); tell({ t: "plugged", gadget: gid, part: name }); return name;
}
/** Moves a plugged part to another socket. */
export function replug(gid: string, part: string, path: string): boolean {
  const g = gadget(gid)!, here = [...walk(g.rig)].find((x) => x.part.id === part); if (!here || here.path === path) return false;
  const why = refusal(g, here.part.product, path, part) ?? (path.startsWith(`${here.path}/`) ? "It cannot plug into itself" : undefined); if (why) { toast(why, "no"); sound("no"); return false; }
  edit(gid, (x) => { const r = unplug(structuredClone(unwrap(x.rig)), part); x.rig = plug(r.rig, path, r.part!); }); sound("click"); rewired(gid); tell({ t: "plugged", gadget: gid, part }); return true;
}
/** Pulls a part out. What hangs on it comes along loose. */
export function pullOut(gid: string, part: string, keep = true): Loose[] {
  const g = gadget(gid); if (!g || !pathOf(g.rig, part)) return []; const out: Loose[] = [];
  edit(gid, (x) => { const r = unplug(structuredClone(unwrap(x.rig)), part); for (const { part: p } of walk({ x: r.part! })) { if (keep) out.push({ id: id(), product: p.product, at: [...(x.places[p.id] ?? x.at)] as Place }); delete x.places[p.id]; delete x.worlds[p.id]; } x.rig = r.rig; });
  batch(() => { setState("loose", (l) => [...l, ...out]); const s = state.selected; if (s?.kind === "part" && s.gadget === gid && s.part === part) setState("selected", out[0] ? { kind: "loose", id: out[0].id } : { kind: "board", gadget: gid }); });
  sound("unplug"); rewired(gid); tell({ t: "unplugged", gadget: gid, part }); save(); return out;
}
export function dropLoose(productId: string, at: Place): string { const l = { id: id(), product: productId, at }; setState("loose", (x) => [...x, l]); select({ kind: "loose", id: l.id }); save(); return l.id; }
export function removeLoose(lid: string) { batch(() => { setState("loose", (l) => l.filter((x) => x.id !== lid)); if (state.selected?.kind === "loose" && state.selected.id === lid) setState("selected", undefined); }); save(); }
export function place(what: Exclude<Selection, undefined>, at: Place) {
  if (what.kind === "loose") { setState("loose", (l) => l.id === what.id, "at", at); save(); return; }
  if (what.kind === "part") { edit(what.gadget, (g) => { g.places[what.part] = at; }); return; }
  edit(what.gadget, (g) => { const [dx, dz] = [at[0] - g.at[0], at[1] - g.at[1]]; g.at = at; for (const k of Object.keys(g.places)) { const p = g.places[k]!; g.places[k] = [p[0] + dx, p[1] + dz, p[2]]; } });
}
/** Turns a knob of a part, or changes the air round it. */
export function setWorld(gid: string, part: string, control: string, value: Value) { edit(gid, (g) => { (g.worlds[part] ??= {})[control] = value; }); runs.get(gid)?.world(part, { [control]: value }); }
export const worldOf = (gid: string, part: string, control: string): Value | undefined => gadget(gid)?.worlds[part]?.[control];
export const call = (gid: string, part: string, method: string, args: Value[]) => runs.get(gid)?.call(part, method, args);

const typing = new Map<string, number>();
export function write(gid: string, file: string, text: string) { edit(gid, (g) => { g.files[file] = text; }); setState("runs", gid, "edited", true); clearTimeout(typing.get(gid)); typing.set(gid, window.setTimeout(() => void build(gid), 450)); }
export function discard(gid: string, file: string) { edit(gid, (g) => { if (file.startsWith("drivers/")) delete g.files[file]; else delete g.files[file]; }); void build(gid); }
export function rename(gid: string, title: string) { edit(gid, (g) => { g.title = title.slice(0, 60) || product(g.host).name; }); }
export function setBase(gid: string, base: string | undefined) { edit(gid, (g) => { if (base) g.base = base; else delete g.base; }); sound("click"); }
export function autoApp(gid: string) { edit(gid, (g) => { g.files = { ...files.apps.auto! }; }); void build(gid); }

// ---- keeping --------------------------------------------------------------------
const KEY = "pocket-toybox.1"; let saving = 0;
function save() { clearTimeout(saving); saving = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ gadgets: state.gadgets, loose: state.loose, active: state.active, muted: state.muted })); } catch { /* private window: nothing is kept */ } }, 400); }
export function mute(on: boolean) { setState("muted", on); save(); }
export function restore(): boolean {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (!k) return false; const list = (k.gadgets as unknown[]).map(readGadget).filter((g): g is Gadget => !!g).slice(0, 6); if (!list.length) return false;
    batch(() => { setState("gadgets", list); setState("loose", (k.loose as Loose[]).filter((l) => l && product(l.product).unit && Array.isArray(l.at)).slice(0, 20)); setState("active", list.some((g) => g.id === k.active) ? k.active : list[0]!.id); setState("muted", !!k.muted); });
    for (const g of list) void build(g.id); return true;
  } catch { return false; }
}
/** What a link to this gadget holds: its board, wiring and code. */
export async function pack(g: Gadget): Promise<string> {
  const { deflateSync, strToU8 } = await import("fflate"), plain = structuredClone(unwrap(g)), auto = files.apps.auto!; plain.files = Object.fromEntries(Object.entries(plain.files).filter(([f, t]) => auto[f] !== t));
  return btoa(String.fromCharCode(...deflateSync(strToU8(JSON.stringify(plain)), { level: 9 }))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
export async function unpack(text: string): Promise<Gadget | undefined> {
  const { inflateSync, strFromU8 } = await import("fflate"); try { const g = JSON.parse(strFromU8(inflateSync(Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0))))); g.files = { ...files.apps.auto!, ...g.files }; return readGadget(g); } catch { return undefined; }
}
export { parts, partAt };
