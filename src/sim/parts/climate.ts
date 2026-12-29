// SHT30, QMP6988, SCD41 and TCS3472, from their data sheets.
import type { PartKind, World } from "../contract.ts";
import { clamp, list, num, Registers, words } from "./chip.ts";

type Clock = { now(): number; random(): number };
const noise = (random: () => number, size: number) => (random() - 0.5) * 2 * size;
const raw16 = (share: number) => Math.round(clamp(share, 0, 1) * 65535);

/** SHT30: a command of two bytes starts a measurement, the result is there up to 15 ms later. Until then a read is not acknowledged. */
export function sht30({ now, random }: Clock, world: () => World) {
  let ready = Infinity, result: Uint8Array | undefined, status = 0x8010;
  const single: Record<number, number> = { 0x2400: 15, 0x240b: 6, 0x2416: 4, 0x2c06: 15, 0x2c0d: 6, 0x2c10: 4 };
  return {
    write(b: Uint8Array): boolean {
      if (!b.length) return true;
      if (b.length < 2) return true;
      const command = (b[0]! << 8) | b[1]!;
      if (command in single) {
        ready = now() + single[command]!;
        result = words(raw16((num(world(), "temperature") + noise(random, 0.03) + 45) / 175), raw16((num(world(), "humidity") + noise(random, 0.1)) / 100));
      } else if (command === 0xf32d) { ready = now(); result = words(status); }
      else if (command === 0x30a2) { ready = Infinity; result = undefined; status = 0x8010; }
      else if (command === 0x3041) status = 0;
      else return false;
      return true;
    },
    read(length: number): Uint8Array | undefined {
      if (!result || now() < ready) return undefined;
      const out = new Uint8Array(length).fill(0xff);
      out.set(result.subarray(0, length));
      result = undefined;
      return out;
    },
  };
}

/** The numbers burnt into this QMP6988: b00 and a0 with twenty bits, the others with sixteen. */
const OTP = { b00: -18450, bt1: 5120, bt2: -2210, bp1: -6300, b11: 1480, bp2: -910, b12: 3050, b21: 770, bp3: -1660, a0: 104200, a1: -2470, a2: 1930 };
/** Data sheet, 5.3: conversion factors S and A of the coefficients. */
const real = (name: keyof typeof OTP, a: number, s: number) => a + (s * OTP[name]) / 32767;
const K = {
  b00: OTP.b00 / 16, bt1: real("bt1", 1e-1, 9.1e-2), bt2: real("bt2", 1.2e-8, 1.2e-6), bp1: real("bp1", 3.3e-2, 1.9e-2), b11: real("b11", 2.1e-7, 1.4e-7), bp2: real("bp2", -6.3e-10, 3.5e-10),
  b12: real("b12", 2.9e-13, 7.6e-13), b21: real("b21", 2.1e-15, 1.2e-14), bp3: real("bp3", 1.3e-16, 7.9e-17), a0: OTP.a0 / 16, a1: real("a1", -6.3e-3, 4.3e-4), a2: real("a2", -1.9e-11, 1.2e-10),
};
const trOf = (dt: number) => K.a0 + K.a1 * dt + K.a2 * dt ** 2;
const prOf = (dp: number, tr: number) => K.b00 + K.bt1 * tr + K.bp1 * dp + K.b11 * tr * dp + K.bt2 * tr ** 2 + K.bp2 * dp ** 2 + K.b12 * dp * tr ** 2 + K.b21 * dp ** 2 * tr + K.bp3 * dp ** 3;
/** The converter's count at which a rising (or falling) curve reaches `goal`. */
function solve(curve: (x: number) => number, goal: number): number {
  let lo = -0x800000, hi = 0x7fffff;
  const rising = curve(hi) > curve(lo);
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (curve(mid) < goal === rising) lo = mid; else hi = mid; }
  return hi;
}
const u24 = (dt: number) => { const v = dt + 0x800000; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };

export function qmp6988({ now, random }: Clock, world: () => World) {
  let started = Infinity;
  const reset = () => {
    chip.bytes.fill(0);
    chip.put(0xd1, [0x5c]);
    const be = (v: number) => [(v >> 8) & 255, v & 255];
    chip.put(0xa0, [...be(OTP.b00 >> 4), ...be(OTP.bt1), ...be(OTP.bt2), ...be(OTP.bp1), ...be(OTP.b11), ...be(OTP.bp2), ...be(OTP.b12), ...be(OTP.b21), ...be(OTP.bp3), ...be(OTP.a0 >> 4), ...be(OTP.a1), ...be(OTP.a2), ((OTP.b00 & 15) << 4) | (OTP.a0 & 15)]);
    chip.put(0xf7, [0x80, 0, 0, 0x80, 0, 0]);
    started = Infinity;
  };
  const measure = () => {
    const control = chip.bytes[0xf4]!;
    if (now() < started + 6 || !(control & 3)) return; // asleep, or in its first measurement
    const dt = solve(trOf, num(world(), "temperature") * 256), tr = trOf(dt);
    if (control >> 5) chip.put(0xfa, u24(dt));
    if ((control >> 2) & 7) chip.put(0xf7, u24(solve((x) => prOf(x, tr), num(world(), "pressure") * 100 + noise(random, 1.5))));
    if ((control & 3) !== 3) { started = Infinity; chip.bytes[0xf4]! &= ~3; } // forced: once, then back to sleep
  };
  const chip = new Registers({
    read(register) { if (register === 0xf7) measure(); },
    written(register, length) {
      if (register === 0xe0 && chip.bytes[0xe0] === 0xe6) reset();
      if (register <= 0xf4 && register + length > 0xf4) started = now();
    },
  });
  reset();
  return chip;
}
export const envIii: PartKind = {
  controls: [
    { id: "temperature", label: "Temperature", kind: "slider", min: -20, max: 60, step: 0.5, unit: "°C", initial: 23 },
    { id: "humidity", label: "Humidity", kind: "slider", min: 0, max: 100, step: 1, unit: "%", initial: 45 },
    { id: "pressure", label: "Air pressure", kind: "slider", min: 700, max: 1080, step: 1, unit: "hPa", initial: 1013 },
  ],
  create(options) {
    const part = { world: {} as World, shown: {} }, sht = sht30(options, () => part.world), qmp = qmp6988(options, () => part.world);
    return Object.assign(part, {
      addresses: () => [0x44, 0x70],
      i2cWrite: (address: number, bytes: Uint8Array) => (address === 0x44 ? sht.write(bytes) : qmp.write(bytes)),
      i2cRead: (address: number, length: number) => (address === 0x44 ? sht.read(length) : qmp.read(length)),
    });
  },
};

/** SCD41: while it measures it takes only the commands that go with that. Every command has its time before the answer can be read. */
export const co2l: PartKind = {
  controls: [
    { id: "co2", label: "CO₂", kind: "slider", min: 400, max: 5000, step: 10, unit: "ppm", initial: 620 },
    { id: "temperature", label: "Temperature", kind: "slider", min: -10, max: 60, step: 0.5, unit: "°C", initial: 23 },
    { id: "humidity", label: "Humidity", kind: "slider", min: 0, max: 100, step: 1, unit: "%", initial: 45 },
  ],
  create({ now, random }) {
    const born = now();
    let busy = born + 30, running: number | undefined, taken = 0, answer: Uint8Array | undefined;
    const fresh = () => running !== undefined && Math.floor((now() - running) / 5000) > taken;
    return {
      world: {}, shown: {}, addresses: () => [0x62],
      i2cWrite(_, b) {
        if (now() < busy) return false;
        if (b.length < 2) return true;
        const command = (b[0]! << 8) | b[1]!;
        answer = undefined;
        if (command === 0xe4b8) { answer = words(fresh() ? 0x8006 : 0x8000); busy = now() + 1; return true; }
        if (command === 0xec05) {
          if (fresh()) {
            taken = Math.floor((now() - running!) / 5000);
            answer = words(Math.round(num(this.world, "co2") + noise(random, 6)), raw16((num(this.world, "temperature") + noise(random, 0.05) + 45) / 175), raw16((num(this.world, "humidity") + noise(random, 0.2)) / 100));
          }
          busy = now() + 1;
          return true;
        }
        if (command === 0x3f86) { running = undefined; busy = now() + 500; return true; }
        if (running !== undefined) return false;
        if (command === 0x21b1) { running = now(); taken = 0; return true; }
        if (command === 0x3682) { answer = words(0xf896, 0x9f07, 0x3bbe); busy = now() + 1; return true; } // the serial number of the data sheet's example
        if (command === 0x3646) { busy = now() + 30; return true; }
        return false;
      },
      i2cRead(_, length) {
        if (now() < busy || !answer) return undefined;
        const out = new Uint8Array(length).fill(0xff);
        out.set(answer.subarray(0, length));
        answer = undefined;
        return out;
      },
    };
  },
};

/** TCS3472. Bit 7 of the first byte marks a command, bits 5 and 6 say whether the register number moves on. */
export const color: PartKind = {
  controls: [{ id: "color", label: "Card", kind: "color", initial: [230, 80, 40] }],
  create({ now, random }) {
    const regs = new Uint8Array(32);
    regs[0x01] = 0xff; regs[0x03] = 0xff; regs[0x12] = 0x44;
    let register = 0, moves = false, powered = Infinity, counting = Infinity;
    const cycles = () => 256 - regs[0x01]!, period = () => cycles() * 2.4;
    return {
      world: {}, shown: { light: 0xffffff }, addresses: () => [0x29],
      i2cWrite(_, b) {
        if (!b.length) return true;
        if (!(b[0]! & 0x80)) return true; // no command: goes nowhere
        if ((b[0]! & 0x60) === 0x60) return true; // special functions: clears the interrupt
        register = b[0]! & 0x1f; moves = (b[0]! & 0x60) === 0x20;
        for (const value of b.subarray(1)) {
          if (register < 0x12) {
            const before = regs[0]!;
            regs[register] = value;
            if (register === 0) {
              if (value & 1 && !(before & 1)) powered = now();
              if (!(value & 1)) powered = Infinity;
              if ((value & 3) === 3 && (before & 3) !== 3) counting = Math.max(now(), powered + 2.4);
              if ((value & 3) !== 3) { counting = Infinity; regs[0x13] = 0; }
            }
          }
          if (moves) register = (register + 1) & 31;
        }
        return true;
      },
      i2cRead(_, length) {
        if (now() >= counting + period()) {
          const gain = [1, 4, 16, 60][regs[0x0f]! & 3]!, full = Math.min(65535, cycles() * 1024);
          // Paper reflects what the sRGB value says; its lamp and filters turn full white into these counts at 43 cycles, times 4.
          const [r, g, bl] = list(this.world.color).map((v, i) => (([9000, 8000, 6500][i]! * (0.004 + 0.996 * (v / 255) ** 2.2)) * cycles() * gain) / (43 * 4) * (1 + noise(random, 0.004)));
          [r! + g! + bl!, r!, g!, bl!].forEach((n, i) => { const v = Math.round(Math.min(full, n)); regs[0x14 + 2 * i] = v & 255; regs[0x15 + 2 * i] = v >> 8; });
          regs[0x13] = 1;
        }
        return Uint8Array.from({ length }, () => { const v = regs[register]!; if (moves) register = (register + 1) & 31; return v; });
      },
    };
  },
};
