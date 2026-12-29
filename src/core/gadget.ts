// A gadget: a board, what hangs on its ports, and its program. Plain data and functions, so the room, the bench and the
// tests all go by the same rules.
import { busPortsOf, isProduct, product, type Host, type Port, type Unit } from "../catalog/products.ts";
import type { Rig, RigPart } from "../sim/contract.ts";
import type { Project, Shape, Worlds } from "./types.ts";

export interface Gadget {
  id: string;
  /** what its owner calls it */
  title: string;
  /** product id of the board */
  host: string;
  /** product id of a base under an Atom */
  base?: string;
  rig: Rig;
  worlds: Worlds;
  /** the files its owner may edit: main.tsx, more modules, and drivers that were changed */
  files: Record<string, string>;
  /** where it stands on the table, centimetres, and its turn in degrees */
  at: Place;
  /** the same for its parts */
  places: Record<string, Place>;
}
export type Place = [x: number, z: number, turn: number];

/** A socket of a gadget: "A", or "A/3" on a hub. */
export interface Socket { path: string; label: string; /** the part that sits in it */ part?: RigPart; /** the hub it belongs to */ owner?: RigPart }
export function* walk(rig: Rig, at = ""): Generator<{ part: RigPart; path: string }> {
  for (const [k, part] of Object.entries(rig)) { const path = at ? `${at}/${k}` : k; yield { part, path }; if (part.sockets) yield* walk(part.sockets, path); }
}
export const parts = (g: Pick<Gadget, "rig">): RigPart[] => [...walk(g.rig)].map((x) => x.part);
export const partAt = (rig: Rig, path: string): RigPart | undefined => { let all: Rig | undefined = rig, p: RigPart | undefined; for (const k of path.split("/")) { p = all?.[k]; all = p?.sockets; } return p; };
export const pathOf = (rig: Rig, id: string): string | undefined => { for (const x of walk(rig)) if (x.part.id === id) return x.path; };

export function sockets(g: Pick<Gadget, "host" | "rig">): Socket[] {
  const out: Socket[] = [], host = product(g.host).host!;
  const add = (path: string, label: string, part: RigPart | undefined, owner?: RigPart) => {
    out.push({ path, label, part, owner });
    if (part) for (const s of product(part.product).unit!.sockets ?? []) add(`${path}/${s}`, `${product(part.product).unit!.driver === "hub" ? "Hub" : "PaHub"} ${s}`, part.sockets?.[s], part);
  };
  for (const p of host.ports) add(p.name, p.kind === "pins" ? `G${p.yellow} G${p.white}` : `Port ${p.name}`, g.rig[p.name]);
  return out;
}

const wire = (host: Host, port: Port) => busPortsOf(host).find((p) => p.name === port.name)!;
/** Two chips with one address on one pair of wires. A PaHub keeps its six sockets apart. */
const ADDRESSES: Record<string, readonly number[]> = {
  "unit-env-iii": [0x44, 0x70], "unit-co2l": [0x62], "unit-tof": [0x29], "unit-tof4m": [0x29], "unit-ultrasonic-i2c": [0x57], "unit-mini-imu": [0x68], "unit-color": [0x29], "unit-encoder": [0x40], "unit-joystick2": [0x63],
  "unit-oled": [0x3c], "unit-lcd": [0x3e], "unit-8servos": [0x25], "unit-hbridge-v11": [0x20], "unit-roller485-lite": [0x64], "unit-pahub-v21": [0x71],
};
/** The ENV-III also answers to 0x70, so a PaHub leaves the shelf with its switches one step up. */
export const PAHUB = 0x71;
export const addressesOf = (p: RigPart): readonly number[] => { const own = ADDRESSES[p.product] ?? []; return p.address === undefined ? own : [p.address, ...own.slice(1)]; };

/** Why this unit cannot go into that socket; undefined when it can. */
export function refusal(g: Pick<Gadget, "host" | "rig">, unitId: string, path: string, moving?: string): string | undefined {
  const p = product(unitId), u = p.unit as Unit, host = product(g.host).host!, steps = path.split("/"), port = host.ports.find((x) => x.name === steps[0]);
  if (!u) return `${p.name} does not plug into a port`;
  if (!port) return `${product(g.host).name} has no such port`;
  const here = partAt(g.rig, path); if (here && here.id !== moving) return `${product(here.product).name} is already there`;
  if (moving && steps.length > 1) for (let i = 1; i < steps.length; i++) if (partAt(g.rig, steps.slice(0, i).join("/"))?.id === moving) return "It cannot plug into itself";
  const owner = steps.length > 1 ? partAt(g.rig, steps.slice(0, -1).join("/")) : undefined;
  if (steps.length > 1 && !owner) return "Nothing to plug into there";
  if (steps.length > 3) return "That is hub on hub on hub: too long for the wires";
  if (owner?.product === "unit-pahub-v21" && u.port === "B") return `${p.name} needs plain wires. A PaHub only passes I2C on`;
  if (owner?.product === "unit-hub" && u.port === "B" && (owner.sockets && Object.values(owner.sockets).some((o) => o.id !== moving))) return "A Hub joins the wires: a plain part there needs them for itself";
  if (owner?.product === "unit-hub") { const other = Object.values(owner.sockets ?? {}).find((o) => o.id !== moving && product(o.product).unit!.port === "B"); if (other) return `${product(other.product).name} needs the wires of this Hub for itself`; }
  const can = wire(host, port);
  const has = (w: readonly string[], s: string) => w.includes(s);
  if (u.signal === "i2c" && !(has(can.yellow, "i2c") && has(can.white, "i2c"))) return `Port ${port.name} of ${product(g.host).name} cannot speak I2C: one wire only listens`;
  if (u.signal === "adc" && !has(can.white, "adc")) return `Port ${port.name} cannot measure a voltage`;
  if (u.signal === "pwm" && !(has(can.white, "pwm") || has(can.yellow, "pwm"))) return `Port ${port.name} cannot make a wave`;
  // Chips that hear each other: all on the same wires, up to the channel of a PaHub.
  if (u.signal === "i2c") {
    const mine = ADDRESSES[unitId] ?? [];
    for (const other of audible(g.rig, path)) { if (other.id === moving) continue; const same = addressesOf(other).find((a) => mine.includes(a)); if (same !== undefined) return `${product(other.product).name} already answers to 0x${same.toString(16).toUpperCase()}. Put one of them behind a PaHub`; }
  }
  return undefined;
}
/** The parts whose chips share wires with the socket. */
function audible(rig: Rig, path: string): RigPart[] {
  const steps = path.split("/"), out: RigPart[] = [], down = (p: RigPart) => { out.push(p); if (p.product === "unit-hub") for (const s of Object.values(p.sockets ?? {})) down(s); };
  // Up to the nearest PaHub: what hangs beside it. Beyond it: all upstream, which hears every channel.
  for (let i = steps.length - 1; i >= 0; i--) {
    const owner = i ? partAt(rig, steps.slice(0, i).join("/")) : undefined;
    if (!owner) { const root = rig[steps[0]!]; if (root && !out.includes(root)) down(root); }
    else if (owner.product === "unit-hub") for (const s of Object.values(owner.sockets ?? {})) if (!out.includes(s)) down(s);
    if (owner && owner.product === "unit-pahub-v21" && !out.includes(owner)) out.push(owner);
  }
  return out;
}
/** The best free socket for a unit: its own kind of port first, then the nearest. */
export function bestSocket(g: Pick<Gadget, "host" | "rig">, unitId: string): { path: string } | { why: string } {
  const all = sockets(g).filter((s) => !s.part), u = product(unitId).unit!, ok = all.filter((s) => !refusal(g, unitId, s.path));
  const rank = (s: Socket) => (s.path === u.port ? 0 : s.path.includes("/") ? 1 : s.path === "C" ? 2 : u.port === "B" && s.path === "A" ? 4 : 3);
  if (ok.length) return { path: ok.sort((a, b) => rank(a) - rank(b))[0]!.path };
  if (!all.length) return { why: `Every port of ${product(g.host).name} is taken. ${u.sockets ? "Pull something out first" : "A Hub or a PaHub makes room for more"}` };
  return { why: refusal(g, unitId, all[0]!.path)! };
}

export function nameFor(g: Pick<Gadget, "rig">, unitId: string): string {
  const used = new Set(parts(g).map((p) => p.id)), base = product(unitId).unit!.name; if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(base + i)) return base + i;
}
/** Changes the rig in a copy. */
export function plug(rig: Rig, path: string, part: RigPart): Rig {
  const [k, ...rest] = path.split("/") as [string, ...string[]]; if (!rest.length) return { ...rig, [k]: part };
  const owner = rig[k]; if (!owner) throw new Error(`nothing at ${path}`); return { ...rig, [k]: { ...owner, sockets: plug(owner.sockets ?? {}, rest.join("/"), part) } };
}
export function unplug(rig: Rig, id: string): { rig: Rig; part?: RigPart } {
  const out: Rig = {}; let part: RigPart | undefined;
  for (const [k, p] of Object.entries(rig)) { if (p.id === id) { part = p; continue; } if (p.sockets) { const r = unplug(p.sockets, id); part ??= r.part; out[k] = r.part ? { ...p, sockets: r.rig } : p; } else out[k] = p; }
  return { rig: out, part };
}

// ---- the project ----------------------------------------------------------
/** Shipped driver sources, by file name, and the exported name of each: `relay.ts` -> `relay`. */
export interface Drivers { files: Record<string, string>; exports: Record<string, string> }
export function shapeOf(hostId: string): Shape { const h = product(hostId).host!; return { host: h.target ?? `m5stack-${hostId}`, width: h.screen.width, height: h.screen.height, density: h.screen.density, hz: h.hz, touch: h.touch }; }

/** The module that the wiring writes: one client for every part. */
export function rigSource(g: Pick<Gadget, "rig" | "host">, drivers: Drivers): string {
  const all = [...walk(g.rig)], used = [...new Set(all.map((x) => product(x.part.product).unit!.driver))].sort(), exp = (d: string) => drivers.exports[d] ?? d;
  const names = new Set(all.map((x) => x.part.id)), local = (d: string) => (names.has(exp(d)) ? `${exp(d)}Driver` : exp(d));
  const where = (path: string, owner?: RigPart) => { const s = path.split("/"); return s.length === 1 ? JSON.stringify(s[0]) : `${owner!.id}.channel(${s.at(-1)})`; };
  const ownerOf = (path: string) => (path.includes("/") ? partAt(g.rig, path.split("/").slice(0, -1).join("/")) : undefined);
  const uses = all.map(({ part, path }) => `export const ${part.id} = useUnit(${local(product(part.product).unit!.driver)}, { port: ${where(path, ownerOf(path))}, name: "${part.id}"${part.address === undefined ? "" : `, address: 0x${part.address.toString(16)}`} });${part.product === "unit-pahub-v21" ? " // set the little switches of a real one to this address" : ""}`);
  const list = all.map(({ part, path }) => `  { name: "${part.id}", title: "${product(part.product).name.replace("Unit ", "")}", port: "${path}", driver: ${local(product(part.product).unit!.driver)}, unit: ${part.id} },`);
  return `// Written by your hands: this file follows the cables. Import what you need:\n//   import { ${all[0]?.part.id ?? "parts"} } from "./rig";\n${all.length ? 'import { useUnit } from "@pocketjs/targets/drivers/unit";\n' : ""}${used.map((d) => `import { ${exp(d)}${local(d) === exp(d) ? "" : ` as ${local(d)}`} } from "./drivers/${d}";`).join("\n")}${used.length ? "\n\n" : ""}${uses.join("\n")}${uses.length ? "\n\n" : "\n"}/** Everything that is plugged in. */\nexport const parts = [\n${list.join("\n")}${list.length ? "\n" : ""}] as const;\n`;
}
export function boardSource(hostId: string): string {
  const p = product(hostId), h = p.host!;
  return `// Facts of the ${p.name}.\nexport const board = {\n  name: ${JSON.stringify(p.name)}, chip: ${JSON.stringify(h.chip)},\n  screen: ${JSON.stringify(h.screen.kind)} as "lcd" | "oled" | "eink" | "matrix" | "led" | "none", width: ${h.screen.width}, height: ${h.screen.height}, round: ${!!h.screen.round},\n  touch: ${h.touch}, dial: ${!!h.dial}, keyboard: ${!!h.keyboard},\n  keys: ${JSON.stringify(h.keys.map((k) => k.label))} as string[],\n};\n`;
}
/** Modules a driver imports beside it, all of them. */
export function driverFiles(names: Iterable<string>, drivers: Drivers, own: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {}, todo = [...names].map((n) => `${n}.ts`);
  while (todo.length) { const f = todo.pop()!, path = `drivers/${f}`; if (path in out) continue; const text = own[path] ?? drivers.files[f]; if (text === undefined) continue; out[path] = text; for (const m of text.matchAll(/from\s+"\.\/([\w-]+)(?:\.ts)?"/g)) todo.push(`${m[1]}.ts`); }
  return out;
}
/** Every file of a gadget's project. Those in `written` come from the wiring and are not for editing. */
export function projectOf(g: Gadget, drivers: Drivers): Project & { written: string[] } {
  const own = Object.fromEntries(Object.entries(g.files).filter(([f]) => !f.startsWith("drivers/")));
  const used = new Set(parts(g).map((p) => product(p.product).unit!.driver));
  return { id: g.id, files: { ...own, "rig.ts": rigSource(g, drivers), "board.ts": boardSource(g.host), ...driverFiles(used, drivers, g.files) }, written: ["rig.ts", "board.ts"] };
}
/** Data from outside (a link, storage): only what the rules allow. */
export function readGadget(x: unknown): Gadget | undefined {
  const g = x as Gadget; if (!g || typeof g.host !== "string" || !isProduct(g.host) || !product(g.host).host || typeof g.files?.["main.tsx"] !== "string") return undefined;
  let rig: Rig = {}; const seen = new Set<string>(), put = (from: Rig | undefined, at: string) => { for (const [k, p] of Object.entries(from ?? {})) { const path = at ? `${at}/${k}` : k; if (!p || !isProduct(p.product) || !/^[a-z][a-zA-Z0-9]{0,30}$/.test(p.id) || seen.has(p.id) || refusal({ host: g.host, rig }, p.product, path)) continue; seen.add(p.id); rig = plug(rig, path, { id: p.id, product: p.product, ...(p.product === "unit-pahub-v21" && { address: PAHUB }) }); put(p.sockets, path); } }; put(g.rig, "");
  const files = Object.fromEntries(Object.entries(g.files).filter(([f, t]) => /^[\w./-]{1,80}\.(tsx?|svg)$/.test(f) && !f.includes("..") && typeof t === "string" && t.length < 200_000));
  const place = (p: unknown): p is Place => Array.isArray(p) && p.length === 3 && p.every((n) => Number.isFinite(n) && Math.abs(n) < 400);
  const at = place(g.at) ? g.at : ([0, 0, 0] as Place), places = Object.fromEntries(Object.entries(g.places ?? {}).filter(([k, p]) => seen.has(k) && place(p)));
  return { id: String(g.id ?? "g").replace(/\W/g, "").slice(0, 24) || "g", title: String(g.title ?? product(g.host).name).slice(0, 60), host: g.host, ...(g.base && isProduct(g.base) && product(g.base).base && { base: g.base }), rig, worlds: typeof g.worlds === "object" && g.worlds ? g.worlds : {}, files, at, places };
}
