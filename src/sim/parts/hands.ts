// What hands hold: encoder, joystick, motion sensor.
import type { PartKind, Shown } from "../contract.ts";
import { clamp, num, pair, Registers, u16le } from "./chip.ts";

export const encoder: PartKind = {
  controls: [{ id: "turn", label: "Knob", kind: "dial", initial: 0 }, { id: "pressed", label: "Push", kind: "press", initial: false }],
  create() {
    const lights = [0, 0];
    let start: number | undefined;
    const chip: Registers = new Registers({
      written(register, length) {
        if (register !== 0x30 || length < 4) return;
        const [index, r, g, b] = chip.bytes.subarray(0x30, 0x34) as unknown as [number, number, number, number];
        for (const i of index === 0 ? [0, 1] : [index - 1]) if (i < 2) lights[i] = (r << 16) | (g << 8) | b;
      },
    });
    return {
      world: {},
      get shown(): Shown { return { lights: [...lights], angle: num(this.world, "turn") * 12 }; },
      addresses: () => [0x40],
      i2cWrite: (_, b) => chip.write(b),
      i2cRead(_, length) {
        const turn = Math.round(num(this.world, "turn"));
        start ??= turn; // it counts from 0 when it gets power
        chip.put(0x10, u16le(turn - start));
        chip.bytes[0x20] = this.world.pressed ? 0 : 1;
        chip.bytes[0xfe] = 1; chip.bytes[0xff] = 0x40;
        return chip.read(length);
      },
      tick() { start ??= Math.round(num(this.world, "turn")); },
    };
  },
};

export const joystick2: PartKind = {
  controls: [{ id: "stick", label: "Stick", kind: "stick", initial: [0, 0] }, { id: "pressed", label: "Push", kind: "press", initial: false }],
  create({ random }) {
    let light = 0;
    const middle = [(random() - 0.5) * 1200, (random() - 0.5) * 1200]; // no two sticks rest at the same place
    const chip: Registers = new Registers({ written(register, length) { if (register <= 0x30 && register + length > 0x32) light = (chip.bytes[0x32]! << 16) | (chip.bytes[0x31]! << 8) | chip.bytes[0x30]!; } });
    return {
      world: {}, get shown(): Shown { return { light, angles: pair(this.world, "stick").map((v) => Math.round(v * 25)) }; },
      addresses: () => [0x63],
      i2cWrite: (_, b) => chip.write(b),
      i2cRead(_, length) {
        pair(this.world, "stick").forEach((v, i) => {
          const raw = Math.round(clamp(32768 + middle[i]! + v * 32768 + (random() - 0.5) * 60, 0, 65535));
          chip.put(0x00 + 2 * i, u16le(raw)); chip.bytes[0x10 + i] = raw >> 8;
        });
        chip.bytes[0x20] = this.world.pressed ? 0 : 1;
        chip.bytes[0xfe] = 1; chip.bytes[0xff] = 0x63;
        return chip.read(length);
      },
    };
  },
};

/** MPU6886: asleep after power-up, and then its data registers stay 0. */
export const miniImu: PartKind = {
  controls: [{ id: "tilt", label: "Tilt", kind: "tilt", min: -90, max: 90, initial: [0, 0] }, { id: "shake", label: "Shake", kind: "press", initial: false }],
  create({ now, random }) {
    let last: readonly number[] | undefined, rate = [0, 0], awake = Infinity;
    const reset = () => { chip.bytes.fill(0); chip.bytes[0x75] = 0x19; chip.bytes[0x6b] = 0x41; awake = Infinity; };
    const be = (v: number) => { const n = clamp(Math.round(v), -32768, 32767); return [(n >> 8) & 255, n & 255]; };
    const chip: Registers = new Registers({
      written(register) {
        chip.bytes[0x75] = 0x19;
        if (register !== 0x6b) return;
        if (chip.bytes[0x6b]! & 0x80) reset(); else awake = chip.bytes[0x6b]! & 0x40 ? Infinity : Math.min(awake, now() + 5);
      },
    });
    reset();
    return {
      world: {}, get shown(): Shown { return { angles: pair(this.world, "tilt") }; },
      addresses: () => [0x68],
      i2cWrite: (_, b) => chip.write(b),
      i2cRead(_, length) {
        if (now() >= awake) {
          const [x, y] = pair(this.world, "tilt").map((d) => (d * Math.PI) / 180) as [number, number];
          const shake = this.world.shake ? 1.5 : 0, n = (size: number) => (random() - 0.5) * 2 * size;
          const g = 16384 >> ((chip.bytes[0x1c]! >> 3) & 3), dps = 131 / (1 << ((chip.bytes[0x1b]! >> 3) & 3));
          // Right side down by x, then front down by y; the chip feels the table push back.
          const a = [-Math.sin(x) * Math.cos(y), Math.sin(y), Math.cos(x) * Math.cos(y)];
          chip.put(0x3b, [...a.flatMap((v) => be((v + n(0.004 + shake)) * g)), ...be((31 - 25) * 326.8), ...[rate[1]!, rate[0]!, 0].flatMap((v) => be((v + n(0.1 + shake * 60)) * dps))]);
        } else if (chip.bytes[0x6b]! & 0x40) chip.put(0x3b, new Uint8Array(14));
        return chip.read(length);
      },
      tick(ms) {
        const tilt = pair(this.world, "tilt");
        if (last && ms > 0) rate = tilt.map((v, i) => ((v - last![i]!) * 1000) / ms);
        last = [...tilt];
      },
    };
  },
};
