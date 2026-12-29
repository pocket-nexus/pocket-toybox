// The models against facts that do not come from our drivers: examples of the data sheets, and other people's libraries.
import { expect, test } from "bun:test";
import { BusOp, BusStatus, encodeI2c, read, receive, write, type I2cStep } from "@pocketjs/targets/drivers/bus";
import { PARTS } from "../../src/sim/index.ts";
import type { PartModel, World } from "../../src/sim/contract.ts";
import { crc8 } from "../../src/sim/parts/chip.ts";
import { bench } from "./bench.ts";

function chip(product: string, world: World = {}) {
  let t = 1000;
  const kind = PARTS[product]!, model: PartModel = kind.create({ now: () => t, random: () => 0.5 });
  model.world = { ...Object.fromEntries(kind.controls.map((c) => [c.id, c.initial])), ...world };
  return { model, wait: (ms: number) => { t += ms; model.tick?.(ms); }, w: (a: number, ...b: number[]) => model.i2cWrite!(a, Uint8Array.from(b)), r: (a: number, n: number) => model.i2cRead!(a, n) };
}

test("Sensirion: CRC of 0xBEEF is 0x92 (SHT3x data sheet, 4.12)", () => expect(crc8([0xbe, 0xef])).toBe(0x92));

test("SHT30: raw values by the formula of the data sheet, no answer while it measures, one answer for one command", () => {
  const c = chip("unit-env-iii", { temperature: 25, humidity: 50 });
  expect(c.w(0x44, 0x24, 0x00)).toBe(true); c.wait(5); expect(c.r(0x44, 6)).toBeUndefined(); c.wait(10);
  const b = c.r(0x44, 6)!; expect([b[0], b[1]]).toEqual([0x66, 0x66]); expect(b[2]).toBe(crc8([0x66, 0x66])); expect((b[3]! << 8) | b[4]!).toBe(0x8000);
  expect(c.r(0x44, 6)).toBeUndefined(); expect(c.w(0x44, 0x12, 0x34)).toBe(false);
});

test("SCD41: the example of the data sheet, 500 ppm, 25 °C, 37 %", () => {
  const c = chip("unit-co2l", { co2: 500, temperature: 25, humidity: 37 });
  c.wait(1000); c.w(0x62, 0x21, 0xb1); c.wait(4900); c.w(0x62, 0xe4, 0xb8); expect(c.r(0x62, 3)).toBeUndefined(); c.wait(1); expect(c.r(0x62, 3)![1]! & 0xff).toBe(0);
  c.wait(200); c.w(0x62, 0xec, 0x05); c.wait(1);
  const b = c.r(0x62, 9)!; expect([...b.subarray(0, 6)]).toEqual([0x01, 0xf4, 0x33, 0x66, 0x66, 0x93].map((v, i) => (i === 5 ? crc8([0x66, 0x66]) : v)));
  expect((b[6]! << 8) | b[7]!).toBeCloseTo(0.37 * 65535, -1);
  expect(c.w(0x62, 0x36, 0x82)).toBe(false); // no serial number while it measures
  c.w(0x62, 0x3f, 0x86); expect(c.w(0x62, 0x36, 0x82)).toBe(false); c.wait(500); expect(c.w(0x62, 0x36, 0x82)).toBe(true); c.wait(1);
  expect([...c.r(0x62, 9)!]).toEqual([0xf8, 0x96, 0x31, 0x9f, 0x07, 0xc2, 0x3b, 0xbe, 0x89]);
});

test("TCS3472: without the increment bit one register repeats; nothing before the count is full", () => {
  const c = chip("unit-color", { color: [255, 255, 255] });
  c.w(0x29, 0x92); expect([...c.r(0x29, 2)!]).toEqual([0x44, 0x44]);
  c.w(0x29, 0x81, 0xd5); c.w(0x29, 0x80, 0x03); c.wait(100); c.w(0x29, 0x93); expect(c.r(0x29, 1)![0]! & 1).toBe(0);
  c.wait(10); c.w(0x29, 0x93); expect(c.r(0x29, 1)![0]! & 1).toBe(1);
});

test("MPU6886: asleep it measures nothing; 16384 counts are 1 g after power-up", () => {
  const c = chip("unit-mini-imu"); const z = () => { c.w(0x68, 0x3f); const b = c.r(0x68, 2)!; return (b[0]! << 8) | b[1]!; };
  expect(z()).toBe(0); c.w(0x68, 0x6b, 0x01); c.wait(10); expect(z()).toBe(16384); c.w(0x68, 0x1c, 0x18); expect(z()).toBe(2048);
});

test("VL53L1X: Pololu's check of the id, and no range without a set-up", () => {
  const c = chip("unit-tof4m"); c.wait(5); c.w(0x29, 0x01, 0x0f); expect([...c.r(0x29, 2)!]).toEqual([0xea, 0xcc]);
  c.w(0x29, 0x00, 0xe5); expect(c.r(0x29, 1)![0]! & 1).toBe(1);
  c.w(0x29, 0x00, 0x87, 0x40); c.wait(500); c.w(0x29, 0x00, 0x89); expect(c.r(0x29, 1)![0]).toBe(0);
});

test("VL53L0X: ids of the data sheet, 3.2; no range before the calibrations", () => {
  const c = chip("unit-tof"); c.w(0x29, 0xc0); expect([...c.r(0x29, 3)!]).toEqual([0xee, 0xaa, 0x10]);
  c.w(0x29, 0x0a, 0x04); c.w(0x29, 0x00, 0x02); c.wait(200); c.w(0x29, 0x13); expect(c.r(0x29, 1)![0]! & 7).toBe(0);
});

test("SH1107: single commands (0x80) and streams, upright column 32 is the edge of the glass", () => {
  const c = chip("unit-oled"); c.w(0x3c, 0x00, 0xae); c.w(0x3c, 0x80, 0xaf, 0x80, 0xb0, 0x00, 0x12, 0x00);
  for (let page = 0; page < 16; page++) { c.w(0x3c, 0x00, 0xb0 | page, 0x12, 0x00); c.w(0x3c, 0x40, ...Array(64).fill(0)); }
  c.w(0x3c, 0x00, 0xb0, 0x12, 0x00); c.w(0x3c, 0x40, 0x01);
  const s = c.model.shown.screen!, on = []; for (let i = 0; i < 128 * 64; i++) if (s.rgba[i * 4]) on.push([i % 128, i >> 7]); expect(on).toEqual([[127, 0]]);
});

test("Unit LCD: colours of 8, 16 and 24 bits, as M5GFX sends them", () => {
  const c = chip("unit-lcd"); c.w(0x3e, 0x04); expect([...c.r(0x3e, 2)!]).toEqual([0x77, 0x89]);
  c.w(0x3e, 0x36, 1); c.w(0x3e, 0x22, 255); c.w(0x3e, 0x69, 0, 0, 0, 0, 0xe0); c.w(0x3e, 0x6a, 1, 0, 1, 0, 0x07, 0xe0); c.w(0x3e, 0x6b, 2, 0, 2, 0, 1, 2, 3);
  c.w(0x3e, 0x2a, 3, 4); c.w(0x3e, 0x2b, 0, 0); c.w(0x3e, 0x42, 0x00, 0x1f, 0xff, 0xff); c.wait(100);
  expect([...c.model.shown.screen!.rgba.subarray(0, 20)]).toEqual([255, 0, 0, 255, 0, 255, 0, 255, 1, 2, 3, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
});

test("servos: 1500 µs is the middle; the pulse and the angle are one setting", () => {
  const c = chip("unit-8servos"); c.w(0x25, 0x00, 3); c.w(0x25, 0x60, 0xdc, 0x05); c.w(0x25, 0x50); expect(c.r(0x25, 1)![0]).toBe(90);
  c.w(0x25, 0x51, 180); c.w(0x25, 0x62); expect([...c.r(0x25, 2)!]).toEqual([0xc4, 0x09]);
});

// ---- the wires

const submit = (b: ReturnType<typeof bench>, op: number, ...data: number[]) => b.sim.bus.submit(b.port, op, Uint8Array.from(data));
const script = (b: ReturnType<typeof bench>, address: number, ...steps: I2cStep[]) => b.sim.bus.submit(b.port, BusOp.i2c, encodeI2c(address, steps));

test("bus: in order, not before its time, and refused when it is wrong", () => {
  let t = 0; const b = bench({ id: "e", product: "unit-encoder" }, { now: () => t, hz: 100_000 });
  const first = script(b, 0x40, write(0x10), receive(2)), second = submit(b, BusOp.read, 0);
  expect(b.sim.bus.take()).toBeUndefined(); t = 0.2; expect(b.sim.bus.take()).toBeUndefined();
  t = 1; expect(b.sim.bus.take()).toMatchObject({ id: first, status: 0 }); expect(b.sim.bus.take()!.id).toBe(second); expect(b.sim.bus.take()).toBeUndefined();
  expect(b.sim.bus.submit("Z", BusOp.read, Uint8Array.of(0))).toBe(BusStatus.unsupported);
  expect(submit(b, BusOp.i2c, 0x40, 1, 1, 0, 0, 2, 0, 9, 0)).toBe(BusStatus.invalid); expect(submit(b, 99, 0)).toBe(BusStatus.invalid);
  for (let i = 0; i < 32; i++) expect(submit(b, BusOp.read, 0)).toBeGreaterThan(0); expect(submit(b, BusOp.read, 0)).toBe(BusStatus.busy);
});

test("bus: two chips at one address both answer, and zeros win", () => {
  let t = 0; const b = bench({ id: "h", product: "unit-hub", sockets: { "1": { id: "a", product: "unit-encoder" }, "2": { id: "b", product: "unit-encoder" } } }, { now: () => t });
  t = 10; b.sim.tick(10); b.world("a", { turn: 0b0110 }); b.world("b", { turn: 0b0011 });
  script(b, 0x40, read(0x10, 2)); t = 20; expect([...b.sim.bus.take()!.data]).toEqual([0b0010, 0]);
});

test("bus: pulls, a wire held low, and an open wire", () => {
  let t = 0; const b = bench(undefined, { now: () => t }); const get = () => { t += 1; let last; for (let c = b.sim.bus.take(); c; c = b.sim.bus.take()) last = c; return last!; };
  submit(b, BusOp.mode, 1, 1); submit(b, BusOp.read, 1); expect(get().data[0]).toBe(1);
  submit(b, BusOp.mode, 1, 2); submit(b, BusOp.read, 1); expect(get().data[0]).toBe(0);
  submit(b, BusOp.mode, 1, 0); const seen = new Set<number>(); for (let i = 0; i < 40; i++) { submit(b, BusOp.read, 1); seen.add(get().data[0]!); } expect(seen.size).toBe(2);
  b.plug({ id: "d", product: "unit-dual-button" }); b.world("d", { red: true }); submit(b, BusOp.probe, 0x40, 20, 0); expect(get().status).toBe(BusStatus.timeout);
  b.world("d", { red: false }); submit(b, BusOp.probe, 0x40, 20, 0); expect(get().status).toBe(BusStatus.nack);
});

test("bus: parts that stay keep their state, parts that move start again", () => {
  let t = 0; const relay = { id: "r", product: "unit-relay" }, b = bench({ id: "k", product: "unit-encoder" }, { now: () => t });
  b.world("k", { turn: 5 }); script(b, 0x40, write(0x30, 1, 9, 9, 9)); t = 5; b.sim.bus.take(); expect(b.shown("k")!.lights![0]).toBe(0x090909);
  b.plug({ id: "k", product: "unit-encoder" }); expect(b.sim.shown()).toEqual({});
  b.plug({ id: "h", product: "unit-hub", sockets: { "1": { id: "k", product: "unit-encoder" }, "2": relay } }); expect(b.shown("k")).toEqual({ lights: [0, 0], angle: 60 });
});

test("trace reads like a logic analyser", () => {
  let t = 0; const b = bench({ id: "e", product: "unit-env-iii" }, { now: () => t });
  script(b, 0x44, write(0x24, 0x00)); script(b, 0x45, receive(6)); submit(b, BusOp.pwm, 0, 0xb8, 1, 0, 0, 0xff, 0x7f); t = 5; b.sim.bus.take();
  expect(b.log.map((l) => l.text)).toEqual(["44 W 24 00", "45 R no answer", "Y PWM 440 Hz 50%"]); expect(b.log[1]!.ok).toBe(false);
});
