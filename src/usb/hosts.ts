// The host contracts of the boards an app can be sent to, as @pocketjs/targets ships them.
import type { PocketProfile } from "pocketjs/contracts/spec/profile.ts";
import atoms3r from "../../node_modules/@pocketjs/targets/targets/m5stack-atoms3r/pocket.host.json";
import cores3 from "../../node_modules/@pocketjs/targets/targets/m5stack-cores3/pocket.host.json";
import sticks3 from "../../node_modules/@pocketjs/targets/targets/m5stack-sticks3/pocket.host.json";
import stopwatch from "../../node_modules/@pocketjs/targets/targets/m5stack-stopwatch/pocket.host.json";
import tab5 from "../../node_modules/@pocketjs/targets/targets/m5stack-tab5/pocket.host.json";
import type { FlashBoard, HostFacts } from "./types.ts";

type Contract = PocketProfile & { readonly id: string };
export const CONTRACTS = { tab5, stopwatch, sticks3, cores3, "cores3-se": cores3, "cores3-lite": cores3, atoms3r } as unknown as Record<FlashBoard, Contract>;

const NAMES: Record<FlashBoard, string> = { tab5: "Tab5", stopwatch: "StopWatch", sticks3: "StickS3", cores3: "CoreS3", "cores3-se": "CoreS3 SE", "cores3-lite": "CoreS3 Lite", atoms3r: "AtomS3R" };
function facts(board: FlashBoard, c: { id: string; cadences: readonly number[]; display: { logicalViewports: readonly (readonly number[])[]; rasterDensity: number }; capabilities: readonly string[] }): HostFacts {
  const [width, height] = c.display.logicalViewports[0]!;
  return { target: c.id, name: NAMES[board], width: width!, height: height!, density: c.display.rasterDensity, hz: Math.max(...c.cadences), touch: c.capabilities.includes("input.touch") };
}
/** Logical size, density, frame rate and target id of each board. */
export const HOSTS = Object.fromEntries(Object.entries(CONTRACTS).map(([id, c]) => [id, facts(id as FlashBoard, c as never)])) as Record<FlashBoard, HostFacts>;
