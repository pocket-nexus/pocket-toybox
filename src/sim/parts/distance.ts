// Three ways to measure a distance: VL53L0X, VL53L1X, RCWL-9620.
import type { Control, PartKind } from "../contract.ts";
import { num } from "./chip.ts";

const far = (max: number, initial: number): Control => ({ id: "distance", label: "Distance", kind: "slider", min: 20, max, step: 5, unit: "mm", initial });

/** VL53L0X. Register 0xff turns the page; the pages other than 0 are ST's own. */
export const tof: PartKind = {
  controls: [far(2400, 400)],
  create({ now, random }) {
    const pages = new Map<number, Uint8Array>();
    const page = (n: number) => { let p = pages.get(n); if (!p) pages.set(n, (p = new Uint8Array(256))); return p; };
    const main = page(0);
    main.set([0xee, 0xaa, 0x10], 0xc0);
    main.set([0xff, 0xff, 0xff, 0x0f, 0, 0], 0xb0);
    page(1)[0x91] = 0x3c; // the "stop variable", different in every chip
    page(7)[0x92] = 0x80 | 12;
    const STOP = 0x3c;
    let current = 0, pointer = 0, strobe = Infinity, done = Infinity, again = 0, calibrated = 0;
    const settle = () => {
      if (now() >= strobe) { page(7)[0x83] = 0x01; strobe = Infinity; }
      if (now() < done) return;
      if (main[0x01] === 0x01 || main[0x01] === 0x02) { calibrated |= main[0x01]!; main[0x13]! |= 1; done = Infinity; return; } // a calibration, no range
      const mm = Math.round(num(world(), "distance") + (random() - 0.5) * 6), seen = mm <= 2000;
      const value = seen ? mm : 8190;
      main.set([value >> 8, value & 255], 0x1e);
      main[0x14] = (seen ? 11 : 4) << 3;
      main[0x13] = (main[0x13]! & ~7) | (main[0x0a]! & 7);
      if (again) while (done <= now()) done += again; else { done = Infinity; main[0]! &= ~1; }
    };
    const start = (mode: number) => {
      const sequence = main[0x01]!;
      again = 0; done = Infinity;
      if (!(mode & 0x43)) return;
      if (sequence === 0x01 || sequence === 0x02) { done = now() + 3; return; }
      // Without the calibrations, or with a wrong stop variable, the readings mean nothing: it does not finish one.
      if (calibrated !== 3 || page(1)[0x91] !== STOP) return;
      done = now() + 33;
      if (mode & 2) again = 33;
    };
    const model = {
      world: {} as Record<string, never>, shown: {}, addresses: () => [0x29],
      i2cWrite(_: number, b: Uint8Array) {
        if (!b.length) return true;
        settle();
        pointer = b[0]!;
        for (const value of b.subarray(1)) {
          if (pointer === 0xff) current = value;
          else {
            const bank = page(current), readOnly = current === 0 && pointer >= 0xc0 && pointer <= 0xc2;
            if (!readOnly) bank[pointer] = value;
            if (current === 7 && pointer === 0x83 && value === 0) strobe = now() + 1;
            if (current === 0 && pointer === 0x0b && value & 1) main[0x13]! &= ~7;
            if (current === 0 && pointer === 0x00 && !main[0x80]) start(value);
          }
          pointer = (pointer + 1) & 255;
        }
        return true;
      },
      i2cRead(_: number, length: number) {
        settle();
        return Uint8Array.from({ length }, () => { const v = pointer === 0xff ? current : page(current)[pointer]!; pointer = (pointer + 1) & 255; return v; });
      },
    };
    const world = () => model.world;
    return model;
  },
};

/** VL53L1X: register numbers of two bytes. */
export const tof4m: PartKind = {
  controls: [far(4600, 900)],
  create({ now, random }) {
    const regs = new Uint8Array(0x400), born = now();
    regs.set([0xea, 0xcc, 0x10], 0x010f);
    regs[0x30] = 0x11;
    let pointer = 0, done = Infinity;
    return {
      world: {}, shown: {}, addresses: () => (now() - born < 1.2 ? [] : [0x29]), // it boots for a millisecond
      i2cWrite(_, b) {
        if (b.length < 2) return true;
        pointer = (b[0]! << 8) | b[1]!;
        for (const value of b.subarray(2)) {
          if (pointer < 0x010f || pointer > 0x0111) regs[pointer & 0x3ff] = value;
          if (pointer === 0x86 && value & 1) regs[0x31] = (regs[0x31]! & ~1) | (regs[0x30]! & 0x10 ? 1 : 0);
          // It ranges once its set-up is there: the periods of the laser come from it and are 0 after power-up.
          if (pointer === 0x87) done = value & 0x40 && regs[0x60] && regs[0x63] ? now() + 50 : Infinity;
          pointer++;
        }
        return true;
      },
      i2cRead(_, length) {
        regs[0xe5] = 3;
        if (now() >= done) {
          const mm = Math.round(num(this.world, "distance") + (random() - 0.5) * 8), seen = mm <= 4000, value = seen ? mm : 0;
          regs[0x89] = seen ? 9 : 4; // 4: the signal is too weak
          regs[0x96] = value >> 8; regs[0x97] = value & 255;
          regs[0x31] = (regs[0x31]! & ~1) | (regs[0x30]! & 0x10 ? 0 : 1);
          while (done <= now()) done += 50;
        }
        return Uint8Array.from({ length }, () => regs[pointer++ & 0x3ff]!);
      },
    };
  },
};

/** RCWL-9620: 0x01 starts it, the micrometres are there about 100 ms later. */
export const ultrasonic: PartKind = {
  controls: [far(5000, 700)],
  create({ now, random }) {
    let ready = Infinity, um = 0;
    return {
      world: {}, shown: {}, addresses: () => [0x57],
      i2cWrite(_, b) { if (b[0] === 1) { ready = now() + 100; um = Math.min(4_500_000, Math.round((num(this.world, "distance") + (random() - 0.5) * 3) * 1000)); } return true; },
      i2cRead(_, length) { if (now() < ready) return undefined; return Uint8Array.from([um >> 16, (um >> 8) & 255, um & 255, ...Array<number>(Math.max(0, length - 3)).fill(0xff)]).slice(0, length); },
    };
  },
};
