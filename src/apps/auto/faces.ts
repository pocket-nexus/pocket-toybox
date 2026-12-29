// What to show of each part, and what a tap on it does. The parts come from rig.ts, which follows the cables.
import { parts } from "./rig";

export interface Face {
  id: string; title: string;
  online(): boolean;
  big(): string; small(): string;
  /** 0 to 1, when the part has something to measure or to follow */
  level?(): number;
  act?(): void;
}
// deno-lint-ignore no-explicit-any
type Client = any;
const cut = (x: number) => Math.min(1, Math.max(0, x));
const deg = (x: number) => `${Math.round(x)}°`;

const FACES: Record<string, (u: Client) => Omit<Face, "id" | "title" | "online">> = {
  envIii: (u) => ({ big: () => `${u.temperature().toFixed(1)} °C`, small: () => `${Math.round(u.humidity())}% damp, ${Math.round(u.pressure())} hPa`, level: () => cut((u.temperature() - 15) / 25) }),
  co2l: (u) => ({ big: () => (u.co2() ? `${u.co2()} ppm` : "Sniffing"), small: () => (!u.co2() ? "The first breath takes 5 s" : u.co2() > 1400 ? "Open a window" : u.co2() > 900 ? "Getting stuffy" : "Fresh air"), level: () => cut((u.co2() - 400) / 2000) }),
  tof: (u) => ({ big: () => (u.inRange() ? `${(u.distance() / 10).toFixed(1)} cm` : "Far away"), small: () => "By light", level: () => cut(1 - u.distance() / 400) }),
  tof4m: (u) => ({ big: () => (u.inRange() ? `${(u.distance() / 10).toFixed(1)} cm` : "Far away"), small: () => "By light", level: () => cut(1 - u.distance() / 400) }),
  ultrasonic: (u) => ({ big: () => (u.inRange() ? `${(u.distance() / 10).toFixed(1)} cm` : "Far away"), small: () => "By echo", level: () => cut(1 - u.distance() / 400) }),
  miniImu: (u) => ({ big: () => `${deg(u.roll())} ${deg(u.pitch())}`, small: () => "Roll and pitch", level: () => cut(0.5 + u.roll() / 180) }),
  color: (u) => ({ big: () => `#${u.rgb().toString(16).padStart(6, "0").toUpperCase()}`, small: () => "Tap to take it as white", act: () => u.balance() }),
  pir: (u) => ({ big: () => (u.motion() ? "Hello!" : "All quiet"), small: () => "Motion", level: () => (u.motion() ? 1 : 0) }),
  light: (u) => ({ big: () => `${Math.round(u.brightness() * 100)}%`, small: () => (u.bright() ? "Bright" : "Dim"), level: () => u.brightness() }),
  angle: (u) => ({ big: () => `${Math.round(u.position() * 100)}%`, small: () => `${u.millivolts()} mV`, level: () => u.position() }),
  button: (u) => ({ big: () => (u.pressed() ? "Pressed" : "Up"), small: () => "Push it", level: () => (u.pressed() ? 1 : 0) }),
  key: (u) => ({ big: () => (u.pressed() ? "Clack" : "Up"), small: () => "Push it", level: () => (u.pressed() ? 1 : 0) }),
  dualButton: (u) => ({ big: () => (u.red() && u.blue() ? "Both" : u.red() ? "Red" : u.blue() ? "Blue" : "Neither"), small: () => "Red is all, blue is half", level: () => (u.red() ? 1 : u.blue() ? 0.5 : 0) }),
  encoder: (u) => ({ big: () => `${u.position()}`, small: () => "Tap for zero", level: () => cut(u.position() / 24), act: () => u.zero() }),
  joystick2: (u) => ({ big: () => `${u.x().toFixed(1)}  ${u.y().toFixed(1)}`, small: () => (u.pressed() ? "Pushed" : "Push it, too"), level: () => (u.pressed() ? 1 : cut(Math.hypot(u.x(), u.y()))) }),
  relay: (u) => ({ big: () => (u.closed() ? "On" : "Off"), small: () => "Tap to switch", act: () => u.set(!u.closed()) }),
  fan: (u) => ({ big: () => (u.speed() ? `${Math.round(u.speed() * 100)}%` : "Still"), small: () => "Tap for wind", level: () => u.speed(), act: () => u.set(u.speed() > 0 ? 0 : 0.8) }),
  buzzer: (u) => ({ big: () => (u.hz() ? `${u.hz()} Hz` : "Silent"), small: () => "Tap to beep", act: () => u.tone(880, 160) }),
  voiceBase: (u) => ({ big: () => (u.hz() ? `${u.hz()} Hz` : "Silent"), small: () => "Tap for a tone", act: () => u.tone(523, 220) }),
  servos8: (u) => ({ big: () => deg(u.angles()[0] ?? 90), small: () => "Tap to wave", level: () => (u.angles()[0] ?? 90) / 180, act: () => { const to = (u.angles()[0] ?? 90) > 90 ? 20 : 160; for (let i = 0; i < 8; i++) u.turn(i, to); } }),
  hbridge: (u) => ({ big: () => (u.speed() ? `${Math.round(u.speed() * 100)}%` : "Still"), small: () => `${(u.current() * 1000).toFixed(0)} mA`, level: () => cut(Math.abs(u.speed())), act: () => u.drive(u.speed() ? 0 : 0.7) }),
  roller485: (u) => ({ big: () => (Math.abs(u.rpm()) > 2 ? `${Math.round(u.rpm())} rpm` : deg(u.position())), small: () => "Tap to spin", level: () => cut(Math.abs(u.rpm()) / 300), act: () => (Math.abs(u.rpm()) > 2 ? u.stop() : u.spin(120)) }),
  oled: () => ({ big: () => "128 x 64", small: () => "Shows the others" }),
  lcd: () => ({ big: () => "240 x 135", small: () => "Shows the others" }),
  hub: () => ({ big: () => "3 sockets", small: () => "One pair of wires" }),
  pahub: () => ({ big: () => "6 sockets", small: () => "Each with its own wires" }),
};
export const kindOf = (p: { driver: { interface: { id: string } } }) => p.driver.interface.id.split(".")[1];
/** Hubs have nothing to say of their own, so they come only when they are alone. */
const HUBS = ["hub", "pahub"], talking = parts.filter((p) => !HUBS.includes(kindOf(p)));
export const shown = talking.length ? talking : [...parts];
export const faces: Face[] = shown.map((p) => ({ id: p.name, title: p.title, online: () => (p.unit as Client).online(), ...(FACES[kindOf(p)] ?? (() => ({ big: () => "Here", small: () => "" })))(p.unit) }));
