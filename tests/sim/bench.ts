// A bench for one unit: a port, a clock that the test turns, and the real runtime of the drivers.
import type { BusPort, BusPortInfo } from "@pocketjs/targets/drivers/bus";
import { pumpBus } from "@pocketjs/targets/drivers/bus";
import { createSimBus, type SimBusOptions } from "../../src/sim/bus.ts";
import type { BusTrace, RigPart, World } from "../../src/sim/contract.ts";

const ALL = ["i2c", "gpio", "adc", "pwm", "pixels"] as const;
let benches = 0, time = 0; // the clock never goes back: the runtime keeps running between tests

export function bench(part?: RigPart, options: Partial<SimBusOptions> = {}) {
  // Drivers of earlier tests go on looking for their port, so every bench has a port of its own name.
  const port = `P${++benches}`;
  const info: BusPortInfo = { name: port, yellow: ALL, white: ALL };
  const log: BusTrace[] = [];
  let seed = 7;
  const sim = createSimBus({ ports: [info], rig: part ? { [port]: part } : {}, now: () => time, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647, trace: (line) => void log.push(line), ...options });
  globalThis.pocketBus = sim.bus;
  return {
    port, sim, log,
    unique: (name: string) => `${name}${benches}`,
    plug: (p?: RigPart) => sim.setRig(p ? { [port]: p } : {}),
    world: (id: string, world: World) => sim.setWorld(id, world),
    shown: (id: string) => sim.shown()[id],
    /** Frames of 16 ms. */
    async run(ms: number) {
      for (const end = time + ms; time < end; ) {
        time += 16;
        sim.tick(16);
        pumpBus();
        for (let i = 0; i < 12; i++) await Promise.resolve();
      }
    },
  };
}
export const quiet = () => { const warn = console.warn; console.warn = () => {}; return () => void (console.warn = warn); };
export type { BusPort };
