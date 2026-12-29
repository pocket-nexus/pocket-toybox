// The wires between a board and its parts. It takes the transactions of `globalThis.pocketBus` (drivers/bus.ts) and
// carries them out the way copper does: whoever has the address answers, a wire is low when anybody pulls it low, and
// a wire that nobody holds reads as chance.
import { BusOp, BusStatus, type BusCompletion, type BusNamespace, type BusPortInfo, type BusSignal } from "@pocketjs/targets/drivers/bus";
import type { BusTrace, PartModel, Rig, RigPart, Shown, World } from "./contract.ts";
import { PARTS } from "./index.ts";

type W = 0 | 1;
interface Node { id: string; product: string; address?: number; model: PartModel; sockets: Record<string, Node> }
/** What the board does with a wire. `bus` is I2C: both sides pull low only, a resistor pulls up. */
interface WireState { mode: "float" | "up" | "down" | "out" | "pwm" | "bus"; level: W; hz: number; duty: number }
interface Job { id: number; port: string; op: number; data: Uint8Array; start: number; end: number }

export interface SimBusOptions {
  ports: readonly BusPortInfo[]; rig: Rig;
  now(): number; random(): number;
  trace?(line: BusTrace): void;
  /** I2C clock. Default 100000, as on the boards (CONFIG_POCKET_BUS_I2C_HZ). */
  hz?: number;
  /** A bad cable: may change the bytes a chip sent. */
  disturb?(port: string, address: number, data: Uint8Array): void;
}
export interface SimBus {
  readonly bus: BusNamespace;
  setRig(rig: Rig): void;
  setWorld(id: string, world: World): void;
  shown(): Record<string, Shown>;
  tick(ms: number): void;
}

const WAITING = 32; // over all ports, as in pocket_bus
const hex = (b: ArrayLike<number>) => { const s = Array.from({ length: Math.min(16, b.length) }, (_, i) => b[i]!.toString(16).toUpperCase().padStart(2, "0")).join(" "); return b.length > 16 ? `${s} … (${b.length})` : s; };

export function createSimBus({ ports, rig, now, random, trace, hz = 100_000, disturb }: SimBusOptions): SimBus {
  const infos = new Map(ports.map((p) => [p.name, p]));
  const roots = new Map<string, Node>(), nodes = new Map<string, Node>(), worlds = new Map<string, World>(), seen = new Map<string, string>();
  const wires = new Map<string, [WireState, WireState]>(ports.map((p) => [p.name, [0, 1].map(() => ({ mode: "float", level: 0, hz: 0, duty: 0 })) as unknown as [WireState, WireState]]));
  const jobs: Job[] = [], finished: BusCompletion[] = [], free = new Map<string, number>();
  let ids = 0, moment: number | undefined;
  /** Parts see the instant of the transaction that is being carried out, not that of the frame that asks for it. */
  const clock = () => moment ?? now();

  function plug(part: RigPart, before: Node | undefined): Node {
    const kind = PARTS[part.product];
    if (!kind) throw new Error(`no model of ${part.product}`);
    // A part that stays where it was keeps its state. One that was pulled out lost its power, and starts again.
    const same = before && before.id === part.id && before.product === part.product && before.address === part.address ? before : undefined;
    const model = same?.model ?? kind.create({ address: part.address, now: clock, random });
    if (!same) model.world = { ...Object.fromEntries(kind.controls.map((c) => [c.id, c.initial])), ...worlds.get(part.id) };
    const node: Node = { id: part.id, product: part.product, address: part.address, model, sockets: {} };
    for (const [socket, child] of Object.entries(part.sockets ?? {})) node.sockets[socket] = plug(child, same?.sockets[socket]);
    nodes.set(part.id, node);
    return node;
  }
  function setRig(next: Rig): void {
    const old = new Map(roots), known = new Set([...nodes.values()].map((n) => n.model));
    roots.clear(); nodes.clear();
    for (const [port, part] of Object.entries(next)) roots.set(port, plug(part, old.get(port)));
    for (const id of [...seen.keys()]) if (!nodes.has(id)) seen.delete(id);
    // A part that is new on a wire feels at once what the board does with it.
    for (const port of roots.keys()) for (const w of [0, 1] as const) for (const { model } of reach(port)) if (!known.has(model)) push(port, w, [model]);
  }
  /** The parts that are joined to the wires of a port at present. */
  function reach(port: string): Node[] {
    const out: Node[] = [];
    const visit = (n: Node) => { out.push(n); for (const [socket, child] of Object.entries(n.sockets)) if (n.model.reaches?.(socket)) visit(child); };
    const root = roots.get(port);
    if (root) visit(root);
    return out;
  }
  const models = (port: string) => reach(port).map((n) => n.model);
  function push(port: string, w: W, to: PartModel[]): void {
    const s = wires.get(port)?.[w];
    if (!s) return;
    for (const m of to) {
      if (s.mode === "pwm") { if (m.pwm) m.pwm(w, s.hz, s.duty); else m.drive?.(w, s.duty >= 0.5 ? 1 : 0); }
      else m.drive?.(w, s.mode === "out" ? s.level : s.mode === "up" || s.mode === "bus" ? 1 : 0); // inputs of parts have a weak pull down
    }
  }
  function set(port: string, w: W, state: Partial<WireState>): void { Object.assign(wires.get(port)![w], { hz: 0, duty: 0 }, state); push(port, w, models(port)); }

  function level(port: string, w: W): W {
    const s = wires.get(port)![w];
    const held = models(port).map((m) => m.level?.(w)).filter((v): v is W => v !== undefined);
    if (s.mode === "out") held.push(s.level);
    if (s.mode === "pwm") held.push(random() < s.duty ? 1 : 0);
    if (held.length) return held.every(Boolean) ? 1 : 0;
    const volts = models(port).map((m) => m.millivolts?.(w)).filter((v): v is number => v !== undefined);
    if (volts.length) return Math.min(...volts) > 1650 ? 1 : 0;
    return s.mode === "up" || s.mode === "bus" ? 1 : s.mode === "down" ? 0 : random() < 0.5 ? 1 : 0;
  }
  function millivolts(port: string, w: W): number {
    const volts = models(port).map((m) => m.millivolts?.(w)).filter((v): v is number => v !== undefined);
    if (volts.length) return volts.reduce((a, b) => a + b, 0) / volts.length; // two at once meet in the middle
    const s = wires.get(port)![w], held = s.mode !== "float" || models(port).some((m) => m.level?.(w) !== undefined);
    return held ? level(port, w) * 3300 : 120 + random() * 500; // an open wire picks up hum
  }

  /** All chips with the address take the bytes. False when there is none. */
  function send(port: string, address: number, bytes: Uint8Array): boolean {
    let heard = false;
    for (const m of models(port)) if (m.addresses?.().includes(address) && m.i2cWrite!(address, bytes)) heard = true;
    return heard;
  }
  /** Chips that answer together pull the same wire: a 0 of one wins over a 1 of another. */
  function fetch(port: string, address: number, length: number): Uint8Array | undefined {
    let out: Uint8Array | undefined;
    for (const m of models(port)) {
      if (!m.addresses?.().includes(address)) continue;
      const data = m.i2cRead!(address, length);
      if (!data) continue;
      if (!out) out = Uint8Array.from(data); else for (let i = 0; i < length; i++) out[i]! &= data[i]!;
    }
    if (out) disturb?.(port, address, out);
    return out;
  }
  const tell = (port: string, text: string, ok = true, address?: number) => trace?.({ at: clock(), port, address, text, ok });
  const name = (address: number) => address.toString(16).toUpperCase().padStart(2, "0");
  /** Ready for I2C: both wires must be able to go up. */
  function idle(port: string): boolean {
    for (const w of [0, 1] as const) if (wires.get(port)![w].mode !== "bus") set(port, w, { mode: "bus" });
    return !models(port).some((m) => m.level?.(0) === 0 || m.level?.(1) === 0);
  }
  const bits = (n: number) => (n * 9 * 1000) / hz;

  function i2c(port: string, data: Uint8Array, from: number): { status: number; data: Uint8Array } {
    const address = data[0]!, steps = data[2]!, out: number[] = [];
    moment = from;
    if (!idle(port)) { tell(port, `${name(address)} a wire is held low`, false, address); return { status: BusStatus.timeout, data: new Uint8Array() }; }
    let at = 5;
    for (let i = 0; i < steps; i++) {
      const op = data[at]!, register = data[at + 1]!, length = data[at + 2]! | (data[at + 3]! << 8);
      at += 4;
      let ok = true;
      if (op === 1 || op === 2) {
        const bytes = op === 1 ? Uint8Array.of(register) : Uint8Array.of(register, ...data.subarray(at, at + length));
        if (op === 2) at += length;
        moment += bits(1 + bytes.length);
        ok = send(port, address, bytes);
        tell(port, `${name(address)} W ${ok ? hex(bytes) : "no answer"}`, ok, address);
      }
      if (ok && op !== 2) {
        moment += bits(1);
        const got = fetch(port, address, length);
        ok = !!got;
        if (got) { moment += bits(length); out.push(...got); }
        tell(port, `${name(address)} R ${got ? hex(got) : "no answer"}`, ok, address);
      }
      if (!ok) return { status: BusStatus.nack, data: new Uint8Array() };
    }
    return { status: BusStatus.ok, data: Uint8Array.from(out) };
  }

  const can = (port: string, wire: number, signal: BusSignal) => (wire === 0 ? infos.get(port)!.yellow : infos.get(port)!.white).includes(signal);
  /** What is wrong with a transaction, 0 when nothing is. */
  function check(port: string, op: number, d: Uint8Array): number {
    if (!infos.has(port)) return BusStatus.unsupported;
    const wire = d[0]!;
    if (op === BusOp.i2c || op === BusOp.probe || op === BusOp.tone) {
      if (!can(port, 0, "i2c") || !can(port, 1, "i2c")) return BusStatus.unsupported;
      if (op === BusOp.tone) return d.length !== 4 ? BusStatus.invalid : roots.get(port)?.model.sound ? 0 : BusStatus.unsupported;
      if (d.length < 3 || wire < 8 || wire > 0x77) return BusStatus.invalid;
      if (op === BusOp.probe) return d.length === 3 ? 0 : BusStatus.invalid;
      if (d.length > 1025 || d[1] !== 1 || !d[2]) return BusStatus.invalid;
      let at = 5;
      for (let i = 0; i < d[2]!; i++) {
        const kind = d[at]!, length = d[at + 2]! | (d[at + 3]! << 8);
        if (at + 4 > d.length || kind < 1 || kind > 3 || (kind !== 2 && !length)) return BusStatus.invalid;
        at += 4 + (kind === 2 ? length : 0);
      }
      return at === d.length ? 0 : BusStatus.invalid;
    }
    const need: Record<number, [length: number, signal: BusSignal]> = { [BusOp.mode]: [2, "gpio"], [BusOp.read]: [1, "gpio"], [BusOp.write]: [2, "gpio"], [BusOp.adc]: [1, "adc"], [BusOp.pwm]: [7, "pwm"], [BusOp.pixels]: [1, "pixels"] };
    const rule = need[op];
    if (!rule || (op === BusOp.pixels ? d.length < 1 : d.length !== rule[0]) || wire > 1) return BusStatus.invalid;
    return can(port, wire, rule[1]) ? 0 : BusStatus.unsupported;
  }
  /** Milliseconds on the wire. */
  function duration(op: number, d: Uint8Array): number {
    if (op === BusOp.probe) return 0.05 + bits(1);
    if (op === BusOp.adc) return 0.1;
    if (op === BusOp.pixels) return 0.05 + (d.length - 1) * 0.01 + 0.3; // 1.25 µs a bit, and the pause that ends it
    if (op !== BusOp.i2c) return 0.01;
    let ms = 0.05;
    for (let at = 5, i = 0; i < d[2]!; i++) { const length = d[at + 2]! | (d[at + 3]! << 8); ms += bits(length + (d[at] === 1 ? 3 : d[at] === 2 ? 2 : 1)); at += 4 + (d[at] === 2 ? length : 0); }
    return ms;
  }

  function carryOut({ port, op, data: d, start }: Job): { status: number; data: Uint8Array } {
    const done = (...bytes: number[]) => ({ status: BusStatus.ok as number, data: Uint8Array.from(bytes) }), w = d[0] as W, letter = "YW"[w];
    const u32 = (i: number) => (d[i]! | (d[i + 1]! << 8) | (d[i + 2]! << 16) | (d[i + 3]! << 24)) >>> 0;
    switch (op) {
      case BusOp.i2c: return i2c(port, d, start);
      case BusOp.probe: {
        if (!idle(port)) return { status: BusStatus.timeout, data: new Uint8Array() };
        const here = send(port, d[0]!, new Uint8Array());
        tell(port, `${name(d[0]!)} ? ${here ? "here" : "no answer"}`, here, d[0]);
        return here ? done() : { status: BusStatus.nack, data: new Uint8Array() };
      }
      case BusOp.mode: set(port, w, { mode: (["float", "up", "down", "out"] as const)[d[1]!] ?? "float", level: 0 }); tell(port, `${letter} ${["in", "in, pull-up", "in, pull-down", "out"][d[1]!]}`); return done();
      case BusOp.read: { if (["pwm", "bus"].includes(wires.get(port)![w].mode)) set(port, w, { mode: "float" }); const v = level(port, w); tell(port, `${letter}?${v}`); return done(v); }
      case BusOp.write: set(port, w, { mode: "out", level: d[1] ? 1 : 0 }); tell(port, `${letter}=${d[1] ? 1 : 0}`); return done();
      case BusOp.adc: { const v = Math.round(millivolts(port, w)); tell(port, `${letter}?${v} mV`); return done(v & 255, v >> 8); }
      case BusOp.pwm: {
        const f = u32(1), duty = (d[5]! | (d[6]! << 8)) / 65535;
        if (f) set(port, w, { mode: "pwm", hz: f, duty }); else set(port, w, { mode: "out", level: 0 });
        tell(port, f ? `${letter} PWM ${f} Hz ${Math.round(duty * 100)}%` : `${letter}=0`);
        return done();
      }
      case BusOp.pixels: {
        set(port, w, { mode: "out", level: 0 });
        for (const m of models(port)) m.pixels?.(w, d.slice(1));
        tell(port, `${letter} GRB ${hex(d.subarray(1))}`);
        return done();
      }
      default: { const f = u32(0); roots.get(port)?.model.sound?.(f); tell(port, `tone ${f} Hz`); return done(); }
    }
  }
  /** Carries out what is due by now. */
  function advance(): void {
    const at = now();
    for (let i = 0; i < jobs.length; ) {
      const job = jobs[i]!;
      if (job.end > at) { i++; continue; }
      jobs.splice(i, 1);
      moment = job.start;
      try { const { status, data } = carryOut(job); finished.push({ id: job.id, status, data }); }
      finally { moment = undefined; }
    }
  }

  setRig(rig);
  return {
    bus: {
      ports: JSON.stringify(ports),
      now,
      submit(port, op, payload) {
        const wrong = check(port, op, payload);
        if (wrong) return wrong;
        if (jobs.length + finished.length >= WAITING) return BusStatus.busy;
        // One after the other on a port; the ports work side by side.
        const start = Math.max(now(), free.get(port) ?? 0), end = start + duration(op, payload);
        free.set(port, end);
        jobs.push({ id: ++ids, port, op, data: payload.slice(), start, end });
        jobs.sort((a, b) => a.end - b.end || a.id - b.id);
        return ids;
      },
      take() { advance(); return finished.shift(); },
    },
    setRig(next) { advance(); setRig(next); },
    setWorld(id, world) {
      const all = { ...worlds.get(id), ...world };
      worlds.set(id, all);
      const node = nodes.get(id);
      if (node) node.model.world = { ...node.model.world, ...all };
    },
    shown() {
      const out: Record<string, Shown> = {};
      for (const [id, { model }] of nodes) {
        const s = model.shown, key = JSON.stringify({ ...s, screen: s.screen?.version });
        if (seen.get(id) === key) continue;
        seen.set(id, key);
        out[id] = { ...s };
      }
      return out;
    },
    tick(ms) { advance(); for (const { model } of nodes.values()) model.tick?.(ms); },
  };
}
