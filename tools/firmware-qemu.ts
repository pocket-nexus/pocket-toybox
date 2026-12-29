#!/usr/bin/env bun
// Adapted from pocket-workbench. The whole way to a real board without one: src/usb/flasher.ts talks to QEMU's ESP32-S3 in download mode, writes the
// runtime and an app, and QEMU boots from what was written.   bun tools/firmware.ts --qemu && bun tools/firmware-qemu.ts
// The runtime is a build without the StickS3's display and power chips (firmware/qemu/main.c). QEMU has no ESP32-P4.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { BUNDLE_SECTION, decodeBundle, findSection } from "pocketjs/contracts/spec/bundle.ts";
import { Flasher, type FlashProgress } from "../src/usb/flasher.ts";
import { SILICON } from "../src/usb/firmware.ts";
import { pack } from "../src/usb/pack.ts";
import { QEMU_OUT } from "./firmware.ts";
import { ROOT } from "./paths.ts";

const WORK = join(ROOT, ".build/firmware-qemu-run"), FLASH = join(WORK, "flash.bin"), EFUSE = join(WORK, "efuse.bin"), TIMER = [0x98, 0x80, 0x00, 0x60];
const verbose = Bun.argv.includes("--verbose"), sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** A SerialPort whose board is a QEMU. The USB interface of the chip resets it by DTR and RTS, and so does its RTC timer;
 *  QEMU has neither, so a reset is a new QEMU on the same flash image. */
class QemuPort extends EventTarget {
  readable: ReadableStream<Uint8Array> | null = null; writable: WritableStream<Uint8Array> | null = null; starts: string[] = []; written = 0;
  private machine?: Bun.Subprocess; private socket?: Bun.Socket; private out?: ReadableStreamDefaultController<Uint8Array>; private dtr = false; private rts = false; private armed = false; private changing = Promise.resolve(); private arrived?: () => void;
  /** QEMU connects to us with its first UART */
  private readonly server = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { open: (s) => { this.socket = s; this.arrived?.(); }, data: (s, bytes) => { if (s === this.socket) this.out?.enqueue(new Uint8Array(bytes)); }, error() {} } });
  constructor(private readonly qemu: string) { super(); }
  getInfo() { return { usbVendorId: 0x303a, usbProductId: 0x1001 }; }
  async open() {
    if (this.readable) throw new DOMException("already open", "InvalidStateError"); if (!this.machine) await this.start(false);
    this.readable = new ReadableStream({ start: (c) => void (this.out = c), cancel: () => void (this.out = undefined) });
    this.writable = new WritableStream({ write: async (bytes) => {
      await this.changing; this.written += bytes.length; for (let rest = bytes; rest.length; ) { const n = this.socket!.write(rest); rest = rest.subarray(Math.max(0, n)); if (rest.length) await sleep(1); }
      if (bytes[2] === 0x09 && TIMER.every((b, i) => bytes[9 + i] === b) && bytes[16]! & 0x80) setTimeout(() => void this.start(false), 15);
    } });
  }
  async close() { this.readable = this.writable = null; this.out = undefined; }
  async setSignals(s: SerialOutputSignals) {
    const before = this.rts; this.dtr = s.dataTerminalReady ?? this.dtr; this.rts = s.requestToSend ?? this.rts;
    if (this.dtr && !this.rts) this.armed = true; if (this.rts && !before) { const loader = this.armed; this.armed = false; await this.start(loader); }
  }
  private start(loader: boolean) { return (this.changing = this.changing.then(() => this.restart(loader))); }
  private async restart(loader: boolean) {
    await this.halt(); this.starts.push(loader ? "loader" : "app"); const arrived = new Promise<void>((done) => (this.arrived = done));
    this.machine = Bun.spawn([this.qemu, "-M", "esp32s3", "-m", "8M", "-display", "none", "-monitor", "none", "-serial", `tcp:127.0.0.1:${this.server.port}`, "-drive", `file=${FLASH},if=mtd,format=raw`,
      "-drive", `file=${EFUSE},if=none,format=raw,id=efuse`, "-global", "driver=nvram.esp32s3.efuse,property=drive,value=efuse", ...(loader ? ["-global", "driver=esp32s3.gpio,property=strap_mode,value=0x07"] : ["-global", "driver=ssi_psram,property=is_octal,value=true"])], { stdout: "ignore", stderr: verbose ? "inherit" : "ignore" });
    await arrived;
  }
  private async halt() { this.machine?.kill("SIGKILL"); await this.machine?.exited; this.machine = this.socket = undefined; }
  async stop() { await this.halt(); this.server.stop(true); }
}

const tools = join(homedir(), ".espressif/tools/qemu-xtensa"), newest = existsSync(tools) ? readdirSync(tools).sort().at(-1) : undefined, qemu = newest && join(tools, newest, "qemu/bin/qemu-system-xtensa");
if (!qemu || !existsSync(join(QEMU_OUT, "manifest.json"))) throw new Error("needs ESP-IDF's qemu-xtensa and the image of: bun tools/firmware.ts --qemu");
rmSync(WORK, { recursive: true, force: true }); mkdirSync(WORK, { recursive: true }); writeFileSync(FLASH, new Uint8Array(SILICON.sticks3.flashBytes).fill(0xff));
// The fuses say that the chip has 8 MB of PSRAM: PSRAM_CAP in word 4 of block 1.
const fuses = new Uint8Array(1024); fuses[40] = 1 << 3; writeFileSync(EFUSE, fuses);

const port = new QemuPort(qemu); for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void port.stop().then(() => process.exit(1)));
const log = verbose ? (line: string) => console.log(`  ${line}`) : undefined, lines: string[] = [];
const flasher = new Flasher(port as unknown as SerialPort, { log, load: async (path) => new Uint8Array(readFileSync(join(QEMU_OUT, path.replace("firmware/sticks3/", "")))).buffer });
flasher.listen((line) => { lines.push(line); if (verbose && !line.startsWith("row ")) console.log(`  | ${line.slice(0, 160)}`); });
const check = (what: string, ok: boolean, more = "") => { console.log(`${ok ? "ok" : "FAILED"}  ${what}${more && `: ${more}`}`); if (!ok) process.exitCode = 1; };
const parse = (line: string) => JSON.parse(line.slice("request bus ".length)) as { what: string; value: any };
/** waits for the runtime to have shown 60 frames, and for the app to be through with the ports */
async function ran(ports: boolean) {
  const through = () => lines.some((l) => /frames, \d+ errors/.test(l)) && (!ports || lines.some((l) => l.startsWith('request bus {"what":"end"')));
  for (let i = 0; i < 900 && !through(); i++) await sleep(100);
  const own = lines.splice(0); return { slot: own.find((l) => l.includes("slot:")) ?? "", frames: own.find((l) => /frames, \d+ errors/.test(l)) ?? "", picture: Bun.hash(own.filter((l) => l.startsWith("row ")).join("\n")).toString(16), bus: Object.fromEntries(own.filter((l) => l.startsWith("request bus ")).map(parse).map((r) => [r.what, r.value])) as Record<string, any>, own };
}

/** The app of firmware/qemu/app, compiled by `pocket compile` and packed as the page packs. */
async function image(change: (source: string) => string) {
  const from = join(ROOT, "firmware/qemu/app"), to = join(ROOT, "firmware/qemu/.app"); rmSync(to, { recursive: true, force: true }); cpSync(from, to, { recursive: true });
  try {
    writeFileSync(join(to, "App.tsx"), change(readFileSync(join(to, "App.tsx"), "utf8")));
    const run = Bun.spawnSync(["bun", join(ROOT, "node_modules/@pocketjs/framework/tools/pocket.ts"), "compile", "--config", join(to, "pocket.host.config.ts"), "--outdir", join(WORK, "app"), "--plan-dir", join(WORK, "app"), "--output", join(WORK, "app.pkb")], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
    if (!run.success) throw new Error(run.stderr.toString() + run.stdout.toString());
  } finally { rmSync(to, { recursive: true, force: true }); }
  const bundle = decodeBundle(new Uint8Array(readFileSync(join(WORK, "app.pkb")))), part = (kind: number) => findSection(bundle, kind)!;
  return pack({ js: new TextDecoder().decode(part(BUNDLE_SECTION.js)).replace(/\0+$/, ""), pak: part(BUNDLE_SECTION.pak) }, { id: "ports", title: "Ports" }, "sticks3");
}
/** What firmware/qemu/app/ports.ts found. What QEMU has no model for is printed and not judged. */
function checkPorts(b: Record<string, any>) {
  const got = (r: any) => (r && typeof r === "object" && "ok" in r ? r.ok : r?.status ?? r);  // null is an answer too
  const same = (what: string, value: unknown) => check(`pocketBus: ${what}`, Bun.deepEquals(got(b[what]), value), JSON.stringify(b[what]));
  const all = ["i2c", "gpio", "adc", "pwm", "pixels"]; same("ports", [{ name: "A", yellow: all, white: all }]);
  same("refused", { port: -3, op: -4, big: -4 }); same("thrown", "TypeError");
  same("high", true); same("low", false); same("order", [true, false, true]); same("busy", { done: 32, busy: 8 });
  for (const what of ["wire 2", "mode 9", "cut script", "empty", "pwm 1 Hz"]) same(what, -4);
  same("input", "boolean"); check("pocketBus: sleep takes its time", b.sleep?.ms >= 100 && b.sleep.ms < 400, JSON.stringify(b.sleep));
  for (const what of ["pwm", "servo", "pwm full", "two pwm"]) same(what, null); same("pwm off", false); same("wire after i2c", true); same("after pixels", true);
  for (const what of ["adc", "probe", "i2c", "pixels"]) console.log(`--  not judged, QEMU has no such part: ${what}: ${JSON.stringify(b[what])}`);
}

async function write(what: string, app: Uint8Array) {
  const steps: string[] = [], bytes = port.written, wrong: FlashProgress[] = []; let part = 0;
  const done = await flasher.flash("sticks3", app, (p) => { if (steps.at(-1) !== p.step) { steps.push(p.step); part = 0; } if ((p.part ?? 0) < part || (p.part ?? 0) > 1) wrong.push(p); part = p.part ?? 0; });
  console.log(`${what}: ${done.ms} ms with the start, ${port.written - bytes} bytes sent for an app of ${app.length}, steps ${steps.join(" ")}`); check("the progress only grows", !wrong.length); return done;
}
const manifest = JSON.parse(readFileSync(join(QEMU_OUT, "manifest.json"), "utf8")), start = manifest.slot.offset as number;
const holds = (app: Uint8Array) => Buffer.from(app).equals(readFileSync(FLASH).subarray(start, start + app.length));
try {
  const empty = await flasher.probe(); console.log(empty);
  check("an empty StickS3 is found", empty.chip === "ESP32-S3" && empty.flashBytes === 8 << 20 && empty.boards.join() === "sticks3,atoms3r" && !empty.runtime);

  const first = await image((s) => s); check("the first time writes the runtime", (await write("runtime and app", first)).runtime); check("the flash holds the app", holds(first));
  const one = await ran(true); check("the runtime admits the app", one.slot.includes("dev.pocketjs.toybox.ports") && one.slot.includes(`${first.length} bytes`), one.slot); check("it runs", / 0 errors/.test(one.frames), one.frames);

  if (Bun.argv.includes("--ports")) for (const [what, value] of Object.entries(one.bus)) console.log(`    ${what}: ${JSON.stringify(value)}`);
  checkPorts(one.bus);

  const again = await flasher.probe(); check("the runtime is recognised", again.runtime?.board === "sticks3" && again.runtime.version === manifest.version, JSON.stringify(again.runtime)); await flasher.leave();
  const same = await ran(true); check("leave() starts the same app", same.slot === one.slot || same.slot.includes(`${first.length} bytes`), same.slot);

  const second = await image((s) => s.replace("#1c0f08", "#0f2840")); check("the second time leaves the runtime alone", !(await write("app alone", second)).runtime); check("the flash holds the other app", holds(second) && !holds(first));
  const two = await ran(true); check("the runtime admits the other app", two.slot.includes(`${second.length} bytes`) && two.slot !== one.slot, two.slot); check("it runs", / 0 errors/.test(two.frames), two.frames); check("its picture is another one", two.picture !== one.picture && same.picture === one.picture);
  check("resets", port.starts.join() === "app,loader,app,loader,app,loader,app", port.starts.join());
} finally { await flasher.close(); await port.stop(); }
