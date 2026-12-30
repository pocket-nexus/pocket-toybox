// The booklet's gadgets: a board, its parts with their places on the table, and an app of its own (src/apps/<id>).
import { nameFor, PAHUB, plug, type Gadget, type Place } from "../core/gadget.ts";

export interface Recipe { id: string; title: string; line: string; host: string; parts: [product: string, socket: string, x: number, z: number][] }
export const RECIPES: readonly Recipe[] = [
  { id: "breeze", title: "Breeze", line: "A thermostat with a real fan. Bring the candle close.", host: "cores3", parts: [["unit-env-iii", "A", -7.6, 3.6], ["unit-fan", "B", -6.2, -3.8], ["unit-relay", "C", 6.4, -3.4]] },
  { id: "theremin", title: "Duck theremin", line: "Slide the duck. Nobody asked for this instrument.", host: "fire-v27", parts: [["unit-tof", "A", -7.2, 2.8], ["unit-buzzer", "B", 5.8, -3]] },
  { id: "marble", title: "Marble", line: "Tilt the little board and the marble rolls on the big one.", host: "tab5", parts: [["unit-mini-imu", "A", -10, 0.4]] },
  { id: "snake", title: "Snake", line: "The one you know, with a proper joystick.", host: "sticks3", parts: [["unit-joystick2", "A", 5.4, 1]] },
  { id: "air", title: "Fresh air", line: "An e-paper note about the air you share with a candle.", host: "papers3", parts: [["unit-co2l", "A", 8, 2]] },
  { id: "guard", title: "Duck guard", line: "Twenty-five lights that notice every duck.", host: "atom-matrix-v11", parts: [["unit-pir", "A", 5, 1]] },
  { id: "conductor", title: "Conductor", line: "One knob, eight arms, a motor and a second screen on one port.", host: "stopwatch", parts: [["unit-pahub-v21", "A", 0.6, 7.8], ["unit-encoder", "A/1", -8, 8.4], ["unit-8servos", "A/5", 8.8, 0.8], ["unit-roller485-lite", "A/0", -8, 0.6], ["unit-oled", "A/4", 6.6, 9.2]] },
];
export function recipe(r: Recipe, apps: Record<string, Record<string, string>>): Gadget {
  const g: Gadget = { id: r.id, title: r.title, host: r.host, rig: {}, worlds: {}, files: apps[r.id]!, at: [0, 0, 0], places: {} };
  for (const [product, socket, x, z] of r.parts) { const id = nameFor(g, product); g.rig = plug(g.rig, socket, { id, product, ...(product === "unit-pahub-v21" && { address: PAHUB }) }); g.places[id] = [x, z, 0] as Place; } return g;
}
