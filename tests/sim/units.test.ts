// Every driver of @pocketjs/targets/drivers/m5stack against the model of its unit, through the wires.
import { beforeAll, expect, test } from "bun:test";
import * as m5 from "@pocketjs/targets/drivers/m5stack";
import { useUnit } from "@pocketjs/targets/drivers/unit";
import { PARTS } from "../../src/sim/index.ts";
import type { Picture } from "../../src/sim/contract.ts";
import { bench, quiet } from "./bench.ts";

beforeAll(() => { quiet(); });
const near = (value: number, goal: number, by: number) => expect(Math.abs(value - goal)).toBeLessThanOrEqual(by);
const lit = (s: Picture, x: number, y: number) => s.rgba[(y * s.width + x) * 4 + 2]! > 60;

test("there is a model for every unit and both bases", () => {
  expect(Object.keys(PARTS)).toHaveLength(27);
  for (const kind of Object.values(PARTS)) for (const c of kind.controls) expect(c.initial).toBeDefined();
});

test("buttons and key", async () => {
  const b = bench({ id: "b", product: "unit-button" }), u = useUnit(m5.button, { port: b.port, name: b.unique("button") });
  let presses = 0; u.on("press", () => presses++);
  await b.run(200); expect(u.pressed()).toBe(false);
  b.world("b", { pressed: true }); await b.run(100); expect(u.pressed()).toBe(true);
  b.world("b", { pressed: false }); await b.run(100); expect(u.pressed()).toBe(false); expect(presses).toBe(1);
  b.world("b", { pressed: true }); b.plug(); await b.run(200); expect(u.pressed()).toBe(false); // an empty port reads as released

  const d = bench({ id: "d", product: "unit-dual-button" }), v = useUnit(m5.dualButton, { port: d.port, name: d.unique("dual") });
  d.world("d", { blue: true }); await d.run(200); expect([v.red(), v.blue()]).toEqual([false, true]);
  d.world("d", { blue: false, red: true }); await d.run(200); expect([v.red(), v.blue()]).toEqual([true, false]);

  const k = bench({ id: "k", product: "unit-key" }), w = useUnit(m5.key, { port: k.port, name: k.unique("key") });
  w.light(0x123456); k.world("k", { pressed: true }); await k.run(200);
  expect(w.pressed()).toBe(true); expect(k.shown("k")!.light).toBe(0x123456);
  k.plug(); await k.run(100); k.plug({ id: "k", product: "unit-key" }); await k.run(100);
  expect(k.shown("k")!.light).toBe(0); // lights of this kind cannot tell that they are gone: the next `light` sets them again
});

test("knob, light, motion", async () => {
  const a = bench({ id: "a", product: "unit-angle" }), u = useUnit(m5.angle, { port: a.port, name: a.unique("angle") });
  a.world("a", { position: 0.75 }); await a.run(200); near(u.position(), 0.75, 0.01); near(u.millivolts(), 1875, 5);
  const l = bench({ id: "l", product: "unit-light" }), v = useUnit(m5.light, { port: l.port, name: l.unique("light") });
  l.world("l", { light: 0.9 }); await l.run(300); near(v.brightness(), 0.9, 0.01); expect(v.bright()).toBe(true);
  l.world("l", { light: 0.1 }); await l.run(300); near(v.brightness(), 0.1, 0.01); expect(v.bright()).toBe(false);
  const p = bench({ id: "p", product: "unit-pir" }), w = useUnit(m5.pir, { port: p.port, name: p.unique("pir") });
  await p.run(200); expect(w.motion()).toBe(false);
  p.world("p", { motion: true }); await p.run(100); p.world("p", { motion: false }); await p.run(1500); expect(w.motion()).toBe(true);
  await p.run(1000); expect(w.motion()).toBe(false);
});

test("relay, buzzer, fan", async () => {
  const part = { id: "r", product: "unit-relay" }, r = bench(part), u = useUnit(m5.relay, { port: r.port, name: r.unique("relay") });
  await r.run(100); u.set(true); await r.run(100); expect(u.closed()).toBe(true); expect(r.shown("r")!.on).toBe(true);
  r.plug(); await r.run(500); r.plug(part); await r.run(100); expect(r.shown("r")!.on).toBe(true); // the board still holds the wire high

  const b = bench({ id: "b", product: "unit-buzzer" }), v = useUnit(m5.buzzer, { port: b.port, name: b.unique("buzzer") });
  await b.run(50); v.tone(440, 200); await b.run(100); expect(v.hz()).toBe(440); expect(b.shown("b")!.tone).toBe(440);
  await b.run(300); expect(v.hz()).toBe(0); expect(b.shown("b")!.tone).toBe(0);
  v.tone(500, 100); await b.run(48); v.tone(900, 0); await b.run(400); expect(b.shown("b")!.tone).toBe(900);

  const f = bench({ id: "f", product: "unit-fan" }), w = useUnit(m5.fan, { port: f.port, name: f.unique("fan") });
  w.set(0.5); await f.run(4000); near(f.shown("f")!.spin!, 20, 0.5); w.set(0); await f.run(5000); expect(f.shown("f")!.spin).toBe(0);
});

test("ENV-III", async () => {
  const b = bench({ id: "e", product: "unit-env-iii" }), u = useUnit(m5.envIii, { port: b.port, name: b.unique("env") });
  for (const [temperature, humidity, pressure] of [[23, 45, 1013], [-12, 80, 720], [55, 5, 1075]] as const) {
    b.world("e", { temperature, humidity, pressure }); await b.run(1500);
    expect(u.online()).toBe(true); near(u.temperature(), temperature, 0.1); near(u.humidity(), humidity, 0.3); near(u.pressure(), pressure, 0.2);
  }
});
test("ENV-III: a checksum that is wrong puts it off line until it is right again", async () => {
  let bad = false;
  const b = bench({ id: "e", product: "unit-env-iii" }, { disturb: (_, address, data) => { if (bad && address === 0x44) data[0]! ^= 4; } });
  const u = useUnit(m5.envIii, { port: b.port, name: b.unique("env") });
  await b.run(1000); expect(u.online()).toBe(true); const before = u.temperature();
  bad = true; b.world("e", { temperature: 50 }); await b.run(1500); expect(u.online()).toBe(false); expect(u.temperature()).toBe(before);
  bad = false; await b.run(2500); expect(u.online()).toBe(true); near(u.temperature(), 50, 0.1);
});

test("CO2L", async () => {
  const b = bench({ id: "c", product: "unit-co2l" }), u = useUnit(m5.co2l, { port: b.port, name: b.unique("co2l") });
  let count = 0; u.on("measured", () => count++);
  b.world("c", { co2: 1200, temperature: 21, humidity: 60 });
  await b.run(4000); expect(u.online()).toBe(true); expect(count).toBe(0); // nothing before the first five seconds
  await b.run(14000); expect(count).toBe(3); near(u.co2(), 1200, 7); near(u.temperature(), 21, 0.1); near(u.humidity(), 60, 0.3);
});

test("Color", async () => {
  const b = bench({ id: "c", product: "unit-color" }), u = useUnit(m5.color, { port: b.port, name: b.unique("color") });
  b.world("c", { color: [230, 80, 40] }); await b.run(600);
  near(u.red(), 230, 3); near(u.green(), 80, 4); near(u.blue(), 40, 6);
  expect(u.rgb()).toBe((u.red() << 16) | (u.green() << 8) | u.blue());
  b.world("c", { color: [128, 128, 128] }); await b.run(400); u.balance(); await b.run(300); near(u.red(), 255, 2); near(u.blue(), 255, 2);
});

test("distance: ToF, ToF4M, ultrasonic", async () => {
  for (const [driver, product, limit] of [[m5.tof, "unit-tof", 2000], [m5.tof4m, "unit-tof4m", 4000], [m5.ultrasonic, "unit-ultrasonic-i2c", 4500]] as const) {
    const part = { id: "d", product }, b = bench(part), u = useUnit(driver as typeof m5.tof, { port: b.port, name: b.unique("distance") });
    b.world("d", { distance: 333 }); await b.run(2500);
    expect(u.online()).toBe(true); near(u.distance(), 333, 6); expect(u.inRange()).toBe(true);
    b.world("d", { distance: limit + 200 }); await b.run(500); expect(u.inRange()).toBe(false); near(u.distance(), limit, 5);
    b.world("d", { distance: 120 }); b.plug(); await b.run(1200); expect(u.online()).toBe(false);
    b.plug(part); await b.run(4000); expect(u.online()).toBe(true); near(u.distance(), 120, 6);
  }
});

test("Encoder keeps its position over a replug and past 16 bits", async () => {
  const part = { id: "k", product: "unit-encoder" }, b = bench(part), u = useUnit(m5.encoder, { port: b.port, name: b.unique("encoder") });
  await b.run(300); u.light(0, 0x0000ff); u.light(2, 0xff0000);
  b.world("k", { turn: 7, pressed: true }); await b.run(200); expect(u.position()).toBe(7); expect(u.pressed()).toBe(true);
  expect(b.shown("k")!.lights).toEqual([0x0000ff, 0xff0000]);
  b.plug(); await b.run(1000); expect(u.online()).toBe(false); b.plug(part); await b.run(2500);
  expect(u.position()).toBe(7); expect(b.shown("k")!.lights).toEqual([0x0000ff, 0xff0000]);
  b.world("k", { turn: 4 }); await b.run(200); expect(u.position()).toBe(4);
  b.world("k", { turn: 30004 }); await b.run(200); b.world("k", { turn: 40004 }); await b.run(200); expect(u.position()).toBe(40004);
  u.zero(); expect(u.position()).toBe(0);
});

test("Joystick2 and Mini IMU", async () => {
  const b = bench({ id: "j", product: "unit-joystick2" }), u = useUnit(m5.joystick2, { port: b.port, name: b.unique("stick") });
  await b.run(200); expect([u.x(), u.y()]).toEqual([0, 0]);
  b.world("j", { stick: [1, -0.5], pressed: true }); u.light(0xff8000); await b.run(200);
  near(u.x(), 1, 0.03); near(u.y(), -0.5, 0.05); expect(u.pressed()).toBe(true); expect(b.shown("j")!.light).toBe(0xff8000);

  const m = bench({ id: "m", product: "unit-mini-imu" }), v = useUnit(m5.miniImu, { port: m.port, name: m.unique("imu") });
  await m.run(300); near(v.az(), 1, 0.02); near(v.roll(), 0, 1);
  m.world("m", { tilt: [30, 0] }); await m.run(200); near(v.roll(), 30, 1); near(v.pitch(), 0, 1);
  m.world("m", { tilt: [0, -45] }); await m.run(200); near(v.pitch(), -45, 1); near(v.gx(), 0, 1);
  near(v.temperature(), 31, 0.1);
});

test("8Servos", async () => {
  const part = { id: "s", product: "unit-8servos" }, b = bench(part), u = useUnit(m5.servos8, { port: b.port, name: b.unique("servos") });
  u.turn(0, 180); u.turn(7, 45); await b.run(1000);
  const a = b.shown("s")!.angles!; expect([a[0], a[1], a[7]]).toEqual([180, 90, 45]); expect(u.angles()[7]).toBe(45); near(u.current(), 0.02, 0.02);
  b.plug(); await b.run(800); b.plug(part); await b.run(3000); expect(b.shown("s")!.angles![0]).toBe(180);
  b.world("s", { power: false }); u.turn(0, 0); await b.run(1000); expect(b.sim.shown().s).toBeUndefined(); expect(u.current()).toBe(0);
});

test("HBridge at another address", async () => {
  const b = bench({ id: "h", product: "unit-hbridge-v11", address: 0x25 }), u = useUnit(m5.hbridge, { port: b.port, address: 0x25, name: b.unique("bridge") });
  u.drive(-0.5); await b.run(2000); near(b.shown("h")!.spin!, -4, 0.1); near(u.current(), 0.06, 0.03);
  b.world("h", { hold: true }); await b.run(1000); expect(u.current()).toBeGreaterThan(0.4);
});

test("Roller485: speed, position, stall", async () => {
  const b = bench({ id: "r", product: "unit-roller485-lite" }), u = useUnit(m5.roller485, { port: b.port, name: b.unique("roller") });
  await b.run(200); u.light(0x00ff10); u.spin(300); await b.run(1500); near(u.rpm(), 300, 2); near(b.shown("r")!.spin!, 5, 0.05); expect(b.sim.shown()).toBeDefined();
  u.moveTo(-720); await b.run(8000); near(u.position(), -720, 0.5); expect(u.rpm()).toBe(0);
  u.spin(200); b.world("r", { hold: true }); await b.run(3000); expect(u.stalled()).toBe(true); b.world("r", { hold: false });
  u.spin(200); await b.run(1500); expect(u.stalled()).toBe(false); near(u.rpm(), 200, 2);
  u.stop(); await b.run(4000); expect(u.rpm()).toBe(0); near(u.volts(), 5, 0.05);
});

test("OLED shows what was drawn, the right way up, also after a replug", async () => {
  const part = { id: "o", product: "unit-oled" }, b = bench(part), u = useUnit(m5.oled, { port: b.port, name: b.unique("oled") });
  u.fill(0, 0, 10, 4, true); u.text(20, 30, 1, "L"); await b.run(1000);
  const check = () => {
    const s = b.shown("o")!.screen!;
    expect([s.width, s.height]).toEqual([128, 64]);
    expect([lit(s, 0, 0), lit(s, 9, 3), lit(s, 10, 3), lit(s, 9, 4), lit(s, 127, 63)]).toEqual([true, true, false, false, false]);
    expect([lit(s, 20, 30), lit(s, 20, 36), lit(s, 24, 36), lit(s, 24, 30)]).toEqual([true, true, true, false]);
  };
  check();
  b.plug(); await b.run(1000); expect(u.online()).toBe(false); b.plug(part); await b.run(3000); expect(u.online()).toBe(true); check();
});

test("LCD draws, keeps its queue from running over, and comes back", async () => {
  const part = { id: "l", product: "unit-lcd" }, b = bench(part), u = useUnit(m5.lcd, { port: b.port, name: b.unique("lcd") });
  u.brightness(255); u.clear(0x101820); u.text(4, 4, 2, 0xffffff, 0x203040, "HELLO TOYBOX 1234567890"); u.fill(200, 100, 40, 35, 0xff0000); u.bar(0, 120, 100, 10, 0.5, 0x00ff00, 0x000000);
  for (let i = 0; i < 8; i++) u.text(4, 30 + i * 8, 1, 0xffffff, 0, "0123456789 abcdefghijklmnopqrstuvw");
  await b.run(4000); expect(u.settled()).toBe(true);
  const rgb = (s: Picture, x: number, y: number) => { const i = (y * s.width + x) * 4; return (s.rgba[i]! << 16) | (s.rgba[i + 1]! << 8) | s.rgba[i + 2]!; };
  const check = () => {
    const s = b.shown("l")!.screen!;
    expect(rgb(s, 239, 0)).toBe(0x101820); expect(rgb(s, 239, 134)).toBe(0xff0000); expect(rgb(s, 49, 125)).toBe(0x00ff00); expect(rgb(s, 50, 125)).toBe(0);
    expect(rgb(s, 4, 4)).toBe(0xffffff); expect(rgb(s, 6, 4)).toBe(0x203040); // the H: two uprights, nothing between
    expect(rgb(s, 5, 86 + 7)).toBe(0); expect(rgb(s, 5, 86)).toBe(0xffffff); // the last line, "0"
  };
  check();
  b.plug(); await b.run(600); b.plug(part); await b.run(5000); expect(u.settled()).toBe(true); check();
});

test("Voice Base sounds only when codec and amplifier are set up", async () => {
  const b = bench({ id: "v", product: "atomic-voice-base" }), u = useUnit(m5.voiceBase, { port: b.port, name: b.unique("voice") });
  await b.run(300); u.tone(660, 0); await b.run(100); expect(u.speaks()).toBe(true); expect(b.shown("v")!.tone).toBe(660);
  u.mute(true); await b.run(100); expect(b.shown("v")!.tone).toBe(0); u.mute(false); u.setVolume(0); await b.run(100); expect(b.sim.shown().v).toBeUndefined();
  u.setVolume(50); await b.run(100); expect(b.shown("v")!.tone).toBe(660);
});

test("two units with one address on a PaHub, and a replug of the hub", async () => {
  const part = { id: "h", product: "unit-pahub-v21", sockets: { "0": { id: "t0", product: "unit-tof" }, "3": { id: "t3", product: "unit-tof" }, "5": { id: "c", product: "unit-color" } } };
  const b = bench(part), hub = useUnit(m5.pahub, { port: b.port, name: b.unique("hub") });
  const t0 = useUnit(m5.tof, { port: hub.channel(0), name: b.unique("t0x") }), t3 = useUnit(m5.tof, { port: hub.channel(3), name: b.unique("t3x") }), c = useUnit(m5.color, { port: hub.channel(5), name: b.unique("cx") });
  b.world("t0", { distance: 200 }); b.world("t3", { distance: 900 }); b.world("c", { color: [20, 200, 20] });
  await b.run(4000);
  expect([hub.online(), t0.online(), t3.online(), c.online()]).toEqual([true, true, true, true]);
  near(t0.distance(), 200, 6); near(t3.distance(), 900, 6); near(c.green(), 200, 4);
  b.plug(); await b.run(1500); expect([hub.online(), t0.online(), t3.online()]).toEqual([false, false, false]);
  b.plug(part); await b.run(5000); expect([hub.online(), t0.online(), t3.online(), c.online()]).toEqual([true, true, true, true]); near(t3.distance(), 900, 6);
  expect(() => hub.channel(6)).toThrow();
});

test("a PaHub on a PaHub", async () => {
  const b = bench({ id: "h", product: "unit-pahub-v21", sockets: { "2": { id: "i", product: "unit-pahub-v21", address: 0x71, sockets: { "4": { id: "e", product: "unit-encoder" } } } } });
  const outer = useUnit(m5.pahub, { port: b.port, name: b.unique("outer") }), inner = useUnit(m5.pahub, { port: outer.channel(2), address: 0x71, name: b.unique("inner") });
  const u = useUnit(m5.encoder, { port: inner.channel(4), name: b.unique("deep") });
  await b.run(1500); b.world("e", { turn: 3 }); await b.run(500); expect(u.position()).toBe(3);
});

test("ENV-III on a PaHub: 0x70 is taken twice; at 0x71 it works", async () => {
  for (const [address, works] of [[0x70, false], [0x71, true]] as const) {
    const b = bench({ id: "h", product: "unit-pahub-v21", address, sockets: { "1": { id: "e", product: "unit-env-iii" } } });
    const hub = useUnit(m5.pahub, { port: b.port, address, name: b.unique("hub") }), u = useUnit(m5.envIii, { port: hub.channel(1), name: b.unique("env") });
    await b.run(5000); expect(u.online()).toBe(works);
  }
});

test("Unit Hub: different addresses share it, equal ones do not", async () => {
  const b = bench({ id: "h", product: "unit-hub", sockets: { "1": { id: "e", product: "unit-encoder" }, "2": { id: "o", product: "unit-joystick2" } } });
  const hub = useUnit(m5.hub, { port: b.port, name: b.unique("hub") });
  const e = useUnit(m5.encoder, { port: hub.channel(1), name: b.unique("e") }), j = useUnit(m5.joystick2, { port: hub.channel(2), name: b.unique("j") });
  await b.run(500); expect([e.online(), j.online()]).toEqual([true, true]);
  const c = bench({ id: "h", product: "unit-hub", sockets: { "1": { id: "a", product: "unit-tof" }, "2": { id: "b", product: "unit-color" } } });
  const hub2 = useUnit(m5.hub, { port: c.port, name: c.unique("hub") }), t = useUnit(m5.tof, { port: hub2.channel(1), name: c.unique("t") });
  await c.run(3000); expect(t.online()).toBe(false);
});

test("a wrong address, an empty port, a port that cannot do it", async () => {
  const b = bench({ id: "h", product: "unit-hbridge-v11", address: 0x21 }), u = useUnit(m5.hbridge, { port: b.port, name: b.unique("bridge") });
  await b.run(2500); expect(u.online()).toBe(false);
  const c = bench(); const e = useUnit(m5.envIii, { port: c.port, name: c.unique("env") }); await c.run(2500); expect(e.online()).toBe(false);
  const d = bench({ id: "a", product: "unit-angle" }, { ports: [{ name: "GP", yellow: ["i2c", "gpio"], white: ["i2c", "gpio"] }], rig: { GP: { id: "a", product: "unit-angle" } } });
  const a = useUnit(m5.angle, { port: "GP", name: d.unique("angle") }); await d.run(500); expect(a.online()).toBe(false);
});
