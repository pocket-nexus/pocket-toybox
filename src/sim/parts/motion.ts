// What moves: eight servos, an H bridge, a brushless motor. Their processors are programmed by M5Stack; the registers are those of its libraries.
import type { Control, PartKind, Shown } from "../contract.ts";
import { clamp, f32le, i32le, num, Registers, u16le } from "./chip.ts";

const terminal: Control = { id: "power", label: "Power at the terminal", kind: "toggle", initial: true };

export const servos8: PartKind = {
  controls: [terminal],
  create({ random }) {
    const at = Array<number>(8).fill(90);
    let moving = 0;
    const chip: Registers = new Registers({
      written(register, length) {
        for (let r = register; r < register + length; r++) {
          if (r >= 0x50 && r < 0x58) { chip.bytes[r] = Math.min(180, chip.bytes[r]!); chip.put(0x60 + 2 * (r - 0x50), u16le(500 + Math.round((chip.bytes[r]! * 2000) / 180))); }
          if (r >= 0x60 && r < 0x70) { const i = (r - 0x60) >> 1, pulse = chip.bytes[0x60 + 2 * i]! | (chip.bytes[0x61 + 2 * i]! << 8); chip.bytes[0x50 + i] = clamp(Math.round(((pulse - 500) * 180) / 2000), 0, 180); }
        }
      },
    });
    chip.bytes[0xfe] = 1; chip.bytes[0xff] = 0x25;
    return {
      world: {}, get shown(): Shown { return { angles: at.map((a) => Math.round(a)) }; },
      addresses: () => [0x25], i2cWrite: (_, b) => chip.write(b),
      i2cRead(_, length) { chip.put(0xa0, f32le(this.world.power ? 0.02 + moving * 0.18 + random() * 0.01 : 0)); return chip.read(length); },
      tick(ms) {
        moving = 0;
        if (!this.world.power) return;
        for (let i = 0; i < 8; i++) {
          if (chip.bytes[i] !== 3) continue; // only a socket set to "servo" gets pulses
          const pulse = chip.bytes[0x60 + 2 * i]! | (chip.bytes[0x61 + 2 * i]! << 8);
          if (!pulse) continue;
          const goal = clamp(((pulse - 500) * 180) / 2000, 0, 180), step = (ms * 60) / 120; // 60° in 0.12 s
          if (Math.abs(goal - at[i]!) > step) { at[i]! += Math.sign(goal - at[i]!) * step; moving++; } else at[i] = goal;
        }
      },
    };
  },
};

export const hbridge: PartKind = {
  controls: [terminal, { id: "hold", label: "Hold the shaft", kind: "press", initial: false }],
  create({ address = 0x20, random }) {
    let spin = 0, drive = 0;
    const chip: Registers = new Registers({
      written(register, length) {
        const covers = (r: number) => register <= r && r < register + length;
        if (covers(0x01)) chip.put(0x02, u16le(chip.bytes[1]! * 257)); // the two speeds are one number
        else if (covers(0x02) || covers(0x03)) chip.bytes[1] = chip.bytes[3]!;
        const speed = (chip.bytes[2]! | (chip.bytes[3]! << 8)) / 65535;
        drive = chip.bytes[0] === 1 ? speed : chip.bytes[0] === 2 ? -speed : 0;
      },
    });
    chip.put(0x04, u16le(1000)); chip.bytes[0xfe] = 1; chip.bytes[0xff] = address;
    const goal = (world: Record<string, unknown>) => (world.power && Math.abs(drive) > 0.08 ? drive * 8 : 0);
    return {
      world: {}, get shown(): Shown { return { spin: Math.round(spin * 100) / 100 }; },
      addresses: () => [address], i2cWrite: (_, b) => chip.write(b),
      i2cRead(_, length) {
        const slip = Math.abs(goal(this.world) - spin) / 8; // a motor that cannot turn takes the most
        chip.put(0x30, f32le(this.world.power && drive ? 0.06 + slip * 0.9 + random() * 0.005 : 0));
        return chip.read(length);
      },
      tick(ms) { const to = this.world.hold ? 0 : goal(this.world); spin += (to - spin) * Math.min(1, ms / (this.world.hold ? 30 : 180)); if (Math.abs(to - spin) < 0.01) spin = to; },
    };
  },
};

const TOP = 1000; // turns a minute without load at 5 V: 200 a volt
export const roller485: PartKind = {
  controls: [{ id: "load", label: "Load", kind: "slider", min: 0, max: 500, step: 10, unit: "g", initial: 0 }, { id: "hold", label: "Hold it", kind: "press", initial: false }],
  create({ address = 0x64, random }) {
    let rpm = 0, degrees = 0, milliamps = 0, stuck = 0;
    const chip: Registers = new Registers({
      written(register, length) {
        if (register === 0x0b && chip.bytes[0x0b] === 1) { chip.bytes[0x0d] = 0; stuck = 0; }
        if (register <= 0x00 && length) { stuck = 0; chip.bytes[0x0d] = 0; }
      },
    });
    const get = (r: number) => new DataView(chip.bytes.buffer).getInt32(r, true) / 100;
    chip.bytes[0x01] = 1; chip.bytes[0x0f] = 1; chip.bytes[0x12] = 100; chip.bytes[0xfe] = 1; chip.bytes[0xff] = address;
    chip.put(0x20, i32le(100000)); chip.put(0x50, i32le(100000));
    return {
      world: {},
      get shown(): Shown {
        const on = chip.bytes[0] === 1, user = chip.bytes[0x33] === 1, c = user ? (chip.bytes[0x32]! << 16) | (chip.bytes[0x31]! << 8) | chip.bytes[0x30]! : chip.bytes[0x0d] ? 0xff0000 : on ? 0x0040ff : 0x00ff40;
        return { spin: Math.round(rpm / 0.6) / 100, angle: Math.round(degrees * 10) / 10, lights: [c, c] };
      },
      addresses: () => [address], i2cWrite: (_, b) => chip.write(b),
      i2cRead(_, length) {
        chip.bytes[0x0c] = chip.bytes[0x0d] ? 2 : chip.bytes[0] ? 1 : 0;
        chip.put(0x34, i32le(Math.round((5 - Math.abs(milliamps) * 0.0006) * 100)));
        chip.put(0x38, i32le(31 + Math.round(Math.abs(milliamps) / 60)));
        chip.put(0x60, i32le(Math.round((rpm + (rpm ? random() - 0.5 : 0)) * 100)));
        chip.put(0x90, i32le(Math.round(degrees * 100)));
        chip.put(0xc0, i32le(Math.round(milliamps * 100)));
        return chip.read(length);
      },
      tick(ms) {
        const on = chip.bytes[0] === 1 && !chip.bytes[0x0d], mode = chip.bytes[1]!, dt = Math.min(100, ms);
        const load = num(this.world, "load"), top = TOP * (1 - load / 700);
        const limit = Math.min(500, Math.abs(mode === 2 ? get(0x20) : get(0x50))); // more does not come out of a Grove port
        let want = 0;
        if (on && mode === 1) want = get(0x40);
        if (on && mode === 2) want = clamp((get(0x80) - degrees) * 1.6, -top, top);
        if (on && mode === 3) want = (Math.sign(get(0xb0)) * top * Math.min(1, Math.abs(get(0xb0)) / 350));
        want = clamp(want, -top, top);
        if (mode !== 3) want = clamp(want, -top * limit / 100, top * limit / 100);
        const before = rpm;
        if (this.world.hold) rpm = 0;
        else rpm += (want - rpm) * Math.min(1, dt / (60 + load / 4 + (on ? 0 : 200)));
        if (Math.abs(rpm - want) < 0.05) rpm = want;
        // Close to its goal it stops on it and does not swing.
        const step = (rpm * 6 * dt) / 1000, left = get(0x80) - degrees;
        if (on && mode === 2 && !this.world.hold && Math.abs(step) >= Math.abs(left)) { degrees = get(0x80); rpm = 0; } else degrees += step;
        const pushing = on && Math.abs(want - rpm) > 20;
        milliamps = !on ? 0 : this.world.hold && Math.abs(want) > 1 ? Math.sign(want) * (mode === 3 ? Math.min(500, Math.abs(get(0xb0))) : limit) : clamp((rpm / TOP) * (60 + load) + ((rpm - before) / dt) * 40, -limit, limit);
        stuck = this.world.hold && pushing ? stuck + ms : 0;
        if (stuck > 2000 && chip.bytes[0x0f]) { chip.bytes[0x0d] = 2; chip.bytes[0] = 0; milliamps = 0; }
      },
    };
  },
};
