// Units without a chip on the bus: buttons, knobs, a relay, a fan.
import type { PartKind, Shown } from "../contract.ts";
import { clamp, num } from "./chip.ts";

const press = (id: string, label: string) => ({ id, label, kind: "press", initial: false }) as const;

/** The board of the unit pulls the wire up; the button takes it to ground. */
export const button: PartKind = {
  controls: [press("pressed", "Button")],
  create: () => ({ world: {}, get shown(): Shown { return { on: !!this.world.pressed }; }, level(wire) { return wire === 1 ? (this.world.pressed ? 0 : 1) : undefined; } }),
};
export const dualButton: PartKind = {
  controls: [press("red", "Red"), press("blue", "Blue")],
  create: () => ({ world: {}, shown: {}, level(wire) { return this.world[wire ? "blue" : "red"] ? 0 : 1; } }),
};
export const key: PartKind = {
  controls: [press("pressed", "Key")],
  create() {
    const shown: Shown = { light: 0 };
    return {
      world: {}, shown,
      level(wire) { return wire === 1 ? (this.world.pressed ? 0 : 1) : undefined; },
      pixels(wire, b) { if (wire === 0 && b.length >= 3) shown.light = (b[1]! << 16) | (b[0]! << 8) | b[2]!; },
    };
  },
};
/** A potentiometer across 2.5 V. */
export const angle: PartKind = {
  controls: [{ id: "position", label: "Knob", kind: "slider", min: 0, max: 1, step: 0.01, initial: 0.3 }],
  create: ({ random }) => ({
    world: {},
    get shown(): Shown { return { angle: Math.round(num(this.world, "position") * 270) }; },
    millivolts(wire) { return wire === 1 ? clamp(num(this.world, "position") * 2500 + (random() - 0.5) * 6, 0, 2500) : undefined; },
  }),
};
/** A photoresistor against 10 k at 3.3 V, and a comparator that pulls the yellow wire down past the set threshold. */
export const light: PartKind = {
  controls: [
    { id: "light", label: "Light", kind: "slider", min: 0, max: 1, step: 0.01, initial: 0.5 },
    { id: "threshold", label: "Screw", kind: "slider", min: 0, max: 1, step: 0.01, initial: 0.6 },
  ],
  create: ({ random }) => ({
    world: {}, get shown(): Shown { return { on: num(this.world, "light") > num(this.world, "threshold") }; },
    level(wire) { return wire === 0 ? (num(this.world, "light") > num(this.world, "threshold") ? 0 : 1) : undefined; },
    millivolts(wire) { return wire === 1 ? clamp(3300 * (1 - num(this.world, "light")) + (random() - 0.5) * 8, 0, 3300) : undefined; },
  }),
};
export const pir: PartKind = {
  controls: [press("motion", "Move")],
  create({ now }) {
    let until = -1;
    return {
      world: {},
      get shown(): Shown { return { on: this.level!(1) === 1 }; },
      level(wire) { if (wire === 0) return undefined; if (this.world.motion) until = now() + 2000; return now() < until ? 1 : 0; },
      tick() { this.level!(1); },
    };
  },
};
/** The coil takes 6 ms to pull in and 4 ms to let go. */
export const relay: PartKind = {
  controls: [],
  create({ now }) {
    let level = 0, since = -100, closed = false;
    const settle = () => { if (level !== +closed && now() - since >= (level ? 6 : 4)) closed = !closed; };
    return {
      world: {}, get shown(): Shown { settle(); return { on: closed, light: level ? 0xff2020 : 0 }; },
      drive(wire, value) { if (wire === 0 && value !== level) { settle(); level = value; since = now(); } },
      tick: settle,
    };
  },
};
/** Needs changes to make a sound: a wire that stands still is silent. */
export const buzzer: PartKind = {
  controls: [],
  create() {
    const shown: Shown = { tone: 0 };
    return { world: {}, shown, drive(wire) { if (wire === 0) shown.tone = 0; }, pwm(wire, hz, duty) { if (wire === 0) shown.tone = duty > 0 && duty < 1 ? hz : 0; } };
  },
};
export const fan: PartKind = {
  controls: [press("finger", "Hold it")],
  create() {
    const shown: Shown = { spin: 0 };
    let power = 0, spin = 0;
    return {
      world: {}, shown,
      drive(wire, level) { if (wire === 0) power = level; },
      pwm(wire, hz, duty) { if (wire === 0) power = hz ? duty : 0; },
      tick(ms) {
        const goal = this.world.finger || power < 0.12 ? 0 : power * 40; // too little does not get it going
        spin += (goal - spin) * Math.min(1, ms / (this.world.finger ? 40 : 500));
        if (Math.abs(goal - spin) < 0.05) spin = goal;
        shown.spin = Math.round(spin * 10) / 10;
      },
    };
  },
};
/** Three sockets, the same wires. */
export const hub: PartKind = { controls: [], create: () => ({ world: {}, shown: {}, reaches: () => true }) };
/** A battery under an Atom: power and nothing else. */
export const battery: PartKind = { controls: [], create: () => ({ world: {}, shown: {} }) };
