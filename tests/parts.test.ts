// Every unit on a real port of a board: its driver finds it, feels the world, and moves what it can move. The whole way: compiled app, worker, wires, chip.
import { describe, expect, test } from "bun:test";
import { PRODUCTS } from "../src/catalog/products.ts";
import type { Value, World } from "../src/sim/contract.ts";
import { gadget, Lab } from "../tools/lab.ts";

const FEEL: Record<string, [World, member: string]> = {
  "unit-angle": [{ position: 0.9 }, "position"], "unit-button": [{ pressed: true }, "pressed"], "unit-key": [{ pressed: true }, "pressed"], "unit-dual-button": [{ red: true }, "red"], "unit-co2l": [{ co2: 3000 }, "co2"], "unit-color": [{ color: [20, 40, 230] }, "rgb"], "unit-encoder": [{ turn: 5 }, "position"],
  "unit-env-iii": [{ temperature: 41 }, "temperature"], "unit-joystick2": [{ stick: [1, 0] }, "x"], "unit-light": [{ light: 0.95 }, "brightness"], "unit-mini-imu": [{ tilt: [30, 10] }, "roll"], "unit-pir": [{ motion: true }, "motion"], "unit-tof": [{ distance: 150 }, "distance"], "unit-tof4m": [{ distance: 2500 }, "distance"], "unit-ultrasonic-i2c": [{ distance: 1500 }, "distance"],
};
const MOVE: Record<string, [method: string, ...args: Value[]]> = {
  "unit-8servos": ["turn", 3, 20], "unit-buzzer": ["tone", 880, 0], "unit-fan": ["set", 0.8], "unit-hbridge-v11": ["drive", 0.7], "unit-lcd": ["fill", 0, 0, 60, 60, 0xff0000], "unit-oled": ["fill", 0, 0, 40, 40, true], "unit-relay": ["set", true], "unit-roller485-lite": ["spin", 300], "unit-key": ["light", 0x00ff00], "unit-encoder": ["light", 0, 0x00ff00], "unit-joystick2": ["light", 0x00ff00],
};
// An app that uses the part and touches nothing: what moves, moves because the test says so.
const quiet = { "main.tsx": `import { mount } from "@pocketjs/framework/solid"; import { Text } from "@pocketjs/framework/solid/components"; import { connectDrivers } from "@pocketjs/targets/drivers/runtime"; import { parts } from "./rig";\nmount(() => { connectDrivers(); return <Text class="text-white">{String(parts.length)}</Text>; });\n` };
const units = PRODUCTS.filter((p) => p.unit);
test("each unit is covered", () => expect(units.filter((u) => !(u.id in FEEL) && !(u.id in MOVE)).map((u) => u.id)).toEqual(["unit-hub", "unit-pahub-v21"]));
describe.each(units.map((u) => [u.id] as const))("%s", (id) => {
  test("is found, feels and moves", async () => {
    const g = gadget("cores3", [id], quiet), name = g.rig[Object.keys(g.rig)[0]!]!.id, lab = await Lab.start(g); await lab.run(180);
    if (id !== "unit-hub") expect(lab.states[name]?.online).toBe(true);
    const feel = FEEL[id]; if (feel) { const was = JSON.stringify(lab.states[name]![feel[1]]); expect(was).toBeDefined(); lab.world(name, feel[0]); await lab.run(420); expect(JSON.stringify(lab.states[name]![feel[1]])).not.toBe(was); }
    const move = MOVE[id]; if (move) { const was = JSON.stringify(lab.shown[name]); const [method, ...args] = move; lab.post({ t: "call", part: name, method, args }); await lab.run(120); expect(JSON.stringify(lab.shown[name])).not.toBe(was); }
    expect(lab.logs.filter((l) => !l.startsWith("log"))).toEqual([]); lab.stop();
  }, 20000);
});
