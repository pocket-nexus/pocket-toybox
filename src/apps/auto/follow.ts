// Plug in a knob and a fan, and the knob drives the fan. Whatever you touched last leads; everything that can move follows.
import { createEffect, createSignal } from "solid-js";
import { parts } from "./rig";
import { faces, kindOf, shown } from "./faces";

const FOLLOWS = ["relay", "fan", "buzzer", "servos8", "hbridge", "roller485", "oled", "lcd", "key"];
const leads = faces.filter((f, i) => f.level && (!FOLLOWS.includes(kindOf(shown[i])) || kindOf(shown[i]) === "key"));
const [who, setWho] = createSignal(0);
export const leader = { name: () => leads[who()]?.title ?? "", level: () => leads[who()]?.level!() ?? 0 };

export function follow() {
  // deno-lint-ignore no-explicit-any
  const units = (kind: string): any[] => parts.filter((p) => kindOf(p) === kind).map((p) => p.unit);
  leads.forEach((f, i) => { let last: number | undefined; createEffect(() => { const now = f.level!(); if (last !== undefined && Math.abs(now - last) > 0.03) setWho(i); if (last === undefined || Math.abs(now - last) > 0.03) last = now; }); });
  if (!leads.length) return screens(units);
  let was = -1;
  createEffect(() => {
    const x = Math.round(leader.level() * 50) / 50, first = was < 0; if (x === was) return; was = x;
    for (const u of units("fan")) u.set(x < 0.06 ? 0 : x);
    for (const u of units("relay")) u.set(x > 0.5);
    for (const u of units("hbridge")) u.drive(x < 0.06 ? 0 : x);
    for (const u of units("roller485")) u.moveTo(x * 360);
    for (const u of units("servos8")) for (let i = 0; i < 8; i++) u.turn(i, x * 180);
    if (!first) for (const u of [...units("buzzer"), ...units("voiceBase")]) u.tone(Math.round(220 * 2 ** (x * 2)), 90);
  });
  for (const u of units("key")) createEffect(() => u.light(u.pressed() ? 0xff6b4a : 0xffc933));
  screens(units);
}
/** The extra screens show the first four parts that have something to say. */
// deno-lint-ignore no-explicit-any
function screens(units: (kind: string) => any[]) {
  const lines = faces.filter((f, i) => !["oled", "lcd", "hub", "pahub"].includes(kindOf(shown[i]))).slice(0, 4);
  // Letters of the small screens are plain ASCII.
  const plain = (s: string) => s.replace(" °", " ").replace("°", "").replace(/[^ -~]/g, "").padEnd(10).slice(0, 10);
  for (const u of units("oled")) { u.clear(); if (!lines.length) u.text(4, 24, 2, "Hello!"); lines.forEach((f, i) => { u.text(0, i * 16, 1, f.title.slice(0, 10)); createEffect(() => u.text(64, i * 16, 1, plain(f.big()))); }); }
  for (const u of units("lcd")) { u.clear(0x1d1b16); if (!lines.length) u.text(20, 50, 4, 0xffc933, 0x1d1b16, "Hello!"); lines.forEach((f, i) => { u.text(8, 10 + i * 32, 1, 0xb5ab94, 0x1d1b16, f.title.slice(0, 14)); createEffect(() => u.text(100, 6 + i * 32, 2, [0xffc933, 0xff8a63, 0x8fd3bd, 0xf4a9b4][i], 0x1d1b16, plain(f.big()))); }); }
}
