// The page's side of a board: one worker, one turn in flight, input kept until a turn has seen it. After pocket-workbench's device.ts.
import type { BusPortInfo } from "@pocketjs/targets/drivers/bus";
import type { BusTrace, Rig, Shown, Value, World } from "../sim/contract.ts";
import type { About, Contact, Facts, FromBoard, Level, Program, Shape, States, TextEvent, ToBoard, Worlds } from "../core/types.ts";

export interface BoardEvents {
  /** the screen changed; `pixels` is only valid during the call */
  picture(pixels: Uint8Array<ArrayBuffer>): void;
  shown(parts: Record<string, Shown>): void;
  ready(ms: number): void;
  failed(phase: "boot" | "frame" | "hung", message: string): void;
  log(level: Level, text: string, frame: number): void;
  trace(lines: BusTrace[]): void;
  states(states: States): void;
  about(drivers: About): void;
}
export interface BoardOptions { spawn(): Worker; wasm: ArrayBuffer; program: Program; shape: Shape; ports: BusPortInfo[]; rig: Rig; worlds: Worlds }
const HUNG = 3000, /** the part of a second a board may fall behind before turns are dropped */ LATE = 0.1;

export class BoardRun {
  readonly worker: Worker; state: "booting" | "running" | "stopped" = "booting"; frame = 0; ms = 0; fps = 0;
  private asked = performance.now(); private due = 0; private last = 0; private turns = 0; private second = 0;
  private readonly contacts = new Map<number, Contact & { seen: boolean; up: boolean }>();
  private keys = 0; private tapped = 0; private text: TextEvent[] = []; private worlds: Worlds | undefined; private readonly pulses: number[] = [];
  constructor(readonly options: BoardOptions, private readonly on: BoardEvents) {
    this.worker = options.spawn(); this.worker.onmessage = (e: MessageEvent<FromBoard>) => this.receive(e.data);
    this.worker.onerror = (e) => { e.preventDefault?.(); this.stop(); on.failed("boot", e.message || "the worker did not start"); };
    const { wasm, program, shape, ports, rig, worlds } = options; this.post({ t: "boot", wasm, program, shape, ports, rig, worlds });
  }
  private post(m: ToBoard, transfer: Transferable[] = []) { this.worker.postMessage(m, transfer); }
  private receive(m: FromBoard) {
    if (this.state === "stopped") return;
    if (m.t === "turn") {
      this.asked = 0; this.frame = m.frame; this.ms += (m.ms - this.ms) * 0.1;
      if (m.pixels) { this.on.picture(new Uint8Array(m.pixels)); this.post({ t: "buffer", buffer: m.pixels }, [m.pixels]); }
      if (m.shown) this.on.shown(m.shown); if (m.trace) this.on.trace(m.trace); if (m.states) this.on.states(m.states);
    } else if (m.t === "ready") { this.asked = 0; this.state = "running"; this.on.ready(m.ms); }
    else if (m.t === "failed") { this.stop(); this.on.failed(m.phase, m.message); }
    else if (m.t === "about") this.on.about(m.drivers); else if (m.t === "log") this.on.log(m.level, m.text, m.frame);
  }
  /** Called once a display frame, with milliseconds. */
  tick(now: number) {
    if (this.state === "stopped") return;
    if (this.asked) { if (performance.now() - this.asked > (this.state === "booting" ? HUNG * 5 : HUNG)) { this.stop(); this.on.failed("hung", "The app has not come back from a frame for 3 seconds, so it was stopped."); } return; }
    const hz = this.options.shape.hz, dt = Math.min(LATE, Math.max(0, (now - this.last) / 1000)); this.last = now; this.due = Math.min(this.due + dt * hz, LATE * hz);
    if (now - this.second >= 1000) { this.fps = Math.round((this.turns * 1000) / Math.max(1, now - this.second)); this.turns = 0; this.second = now; }
    const n = Math.floor(this.due + 0.25); if (n < 1) return;
    this.due -= n; this.turns += n; this.asked = performance.now(); const worlds = this.worlds; this.worlds = undefined; this.post({ t: "turn", facts: this.sample(), turns: n, ...(worlds && { worlds }) });
  }
  private sample(): Facts {
    // Steps of a wheel follow each other with a gap, or two would look like one press.
    const pulse = this.pulses.shift() ?? 0, f: Facts = { buttons: this.keys | this.tapped | pulse }; this.tapped = 0;
    if (this.options.shape.touch) { f.contacts = []; for (const [id, c] of this.contacts) { if (c.up && c.seen) { this.contacts.delete(id); continue; } c.seen = true; f.contacts.push({ surface: 0, id: c.id, x: c.x, y: c.y, cancelled: c.cancelled }); } }
    if (this.text.length) f.text = this.text.splice(0); return f;
  }
  touch(pointer: number, phase: "down" | "move" | "up" | "cancel", x: number, y: number) {
    let c = this.contacts.get(pointer); if (phase === "down") { if (this.contacts.size) return; c = { surface: 0, id: 0, x, y, cancelled: false, seen: false, up: false }; this.contacts.set(pointer, c); return; }
    if (!c || c.up) return; c.x = x; c.y = y; if (phase === "up") c.up = true; if (phase === "cancel") { c.cancelled = true; c.up = true; }
  }
  press(bit: number, down: boolean) { if (down) { this.keys |= bit; this.tapped |= bit; } else this.keys &= ~bit; }
  turnWheel(bit: number) { if (this.pulses.length < 24) this.pulses.push(bit, 0); }
  type(event: TextEvent) { this.text.push(event); }
  world(part: string, world: World) { (this.worlds ??= {})[part] = { ...this.worlds[part], ...world }; }
  rig(rig: Rig) { this.post({ t: "rig", rig }); }
  call(part: string, method: string, args: Value[]) { this.post({ t: "call", part, method, args }); }
  watch(trace: boolean, states: boolean) { this.post({ t: "watch", trace, states }); }
  stop() { if (this.state === "stopped") return; this.state = "stopped"; this.fps = 0; this.worker.onmessage = null; this.worker.terminate(); }
}
