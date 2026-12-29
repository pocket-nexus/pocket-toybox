// The whole M5Stack catalogue of the 3D library: 64 products. Facts of the boards (screen, keys, pins of the Grove ports,
// memory) are from docs.m5stack.com and M5GFX's extras/board_spec; those of the units from their drivers.
import type { BusPortInfo, BusSignal } from "@pocketjs/targets/drivers/bus";

export type Group = "core" | "stick" | "atom" | "stamp" | "tool" | "unit" | "base";
export const GROUPS: readonly { id: Group; name: string; line: string }[] = [
  { id: "core", name: "Cores", line: "Big screens, big plans" },
  { id: "stick", name: "Sticks", line: "Fits between two fingers" },
  { id: "atom", name: "Atoms", line: "24 millimetres of computer" },
  { id: "tool", name: "Gadgets", line: "Knobs, keyboards, meters" },
  { id: "stamp", name: "Stamps", line: "Solder me into something" },
  { id: "unit", name: "Units", line: "Plug in senses and muscles" },
  { id: "base", name: "Bases", line: "Clip under an Atom" },
];

/** PocketJS button bits (contracts/spec/spec.ts): a is CIRCLE, which confirms, b is CROSS. */
export const BIT = { up: 0x10, right: 0x20, down: 0x40, left: 0x80, a: 0x2000, b: 0x4000, c: 0x1000 } as const;
export interface Key { id: string; label: string; bit: number }
export interface Port {
  name: string; kind: "grove" | "pins";
  /** GPIO numbers of the yellow and the white wire */
  yellow: number; white: number;
  /** what the wires can do beside digital */
  adc: boolean;
}
/** lcd, oled, eink: a picture. matrix: 5 x 5 lights. led: one light, which PocketJS sees as a screen of one pixel. none: the board shows nothing */
export type ScreenKind = "lcd" | "oled" | "eink" | "matrix" | "led" | "none";
export interface Host {
  chip: string;
  screen: { kind: ScreenKind; width: number; height: number; density: number; round?: boolean };
  hz: number;
  touch: boolean;
  keys: readonly Key[];
  /** turning it sends up and down */
  dial?: boolean;
  keyboard?: boolean;
  ports: readonly Port[];
  /** megabytes of PSRAM. Without it QuickJS does not fit: such a board takes apps that MicroTS compiles ahead of time. */
  psram: number;
  /** host id in @pocketjs/targets */
  target?: string;
}
export interface Unit {
  /** the colour of its plug: A I2C, B plain wires */
  port: "A" | "B";
  signal: BusSignal | "none";
  /** file in @pocketjs/targets/drivers/m5stack, and the name its program uses */
  driver: string;
  name: string;
  sockets?: readonly string[];
}
export interface Product { id: string; sku: string; name: string; group: Group; line: string; host?: Host; unit?: Unit; /** clips under a 24 mm Atom */ base?: boolean; docs: string }

const A: Key = { id: "a", label: "A", bit: BIT.a }, B: Key = { id: "b", label: "B", bit: BIT.b }, C: Key = { id: "c", label: "C", bit: BIT.c }, BTN: Key = { id: "a", label: "Button", bit: BIT.a };
const grove = (name: string, yellow: number, white: number, adc = false): Port => ({ name, kind: "grove", yellow, white, adc });
const pins = (yellow: number, white: number, adc = false): Port => ({ name: "A", kind: "pins", yellow, white, adc });
const lcd = (width: number, height: number, density = 1, round = false) => ({ kind: "lcd" as ScreenKind, width, height, density, ...(round && { round }) });
const LED = { kind: "led" as ScreenKind, width: 1, height: 1, density: 1 }, DARK = { ...LED, kind: "none" as ScreenKind };
const host = (chip: string, screen: Host["screen"], ports: Port[], keys: Key[], more: Partial<Host> = {}): Host => ({ chip, screen, ports, keys, hz: 60, touch: false, psram: 0, ...more });
const S3 = "ESP32-S3", S3R = { psram: 8 };
const D = "https://docs.m5stack.com/en/";

const board = (id: string, sku: string, name: string, group: Group, line: string, docs: string, h: Host): Product => ({ id, sku, name, group, line, host: h, docs: D + docs });
const unit = (id: string, sku: string, name: string, line: string, docs: string, port: "A" | "B", signal: BusSignal | "none", call: string, sockets?: string[]): Product =>
  ({ id: `unit-${id}`, sku, name: `Unit ${name}`, group: "unit", line, docs: D + docs, unit: { port, signal, driver: id, name: call, ...(sockets && { sockets }) } });

export const PRODUCTS: readonly Product[] = [
  board("tab5", "C145", "Tab5", "core", "A five inch tablet with a RISC-V heart", "core/Tab5", host("ESP32-P4", lcd(640, 360, 2), [grove("A", 53, 54, true)], [], { touch: true, psram: 32, target: "m5stack-tab5" })),
  board("papers3", "C139", "PaperS3", "core", "E-paper as big as a postcard", "core/papers3", host(S3, { kind: "eink", width: 270, height: 480, density: 2 }, [grove("A", 2, 1, true)], [], { touch: true, ...S3R, hz: 30 })),
  board("fire-v27", "K007-V27", "Fire v2.7", "core", "Three buttons and three ports", "core/fire_v2.7", host("ESP32", lcd(320, 240), [grove("A", 21, 22), grove("B", 26, 36, true), grove("C", 17, 16)], [A, B, C], { psram: 8 })),
  board("core2-v11", "K010-V11", "Core2 v1.1", "core", "The classic touch cube", "core/Core2%20v1.1", host("ESP32", lcd(320, 240), [grove("A", 32, 33, true)], [], { touch: true, psram: 8 })),
  board("core2-v13", "K010-V13", "Core2 v1.3", "core", "The classic, once more improved", "core/Core2_v1.3", host("ESP32", lcd(320, 240), [grove("A", 32, 33, true)], [], { touch: true, psram: 8 })),
  board("cores3", "K128", "CoreS3", "core", "Camera, microphones, three ports", "core/CoreS3", host(S3, lcd(320, 240), [grove("A", 2, 1, true), grove("B", 9, 8, true), grove("C", 17, 18, true)], [], { touch: true, ...S3R, target: "m5stack-cores3" })),
  board("cores3-se", "K128-SE", "CoreS3 SE", "core", "CoreS3 on a diet", "core/M5CoreS3%20SE", host(S3, lcd(320, 240), [grove("A", 2, 1, true)], [], { touch: true, ...S3R, target: "m5stack-cores3" })),
  board("cores3-lite", "K128-Lite", "CoreS3 Lite", "core", "The dark one", "core/CoreS3-Lite", host(S3, lcd(320, 240), [grove("A", 2, 1, true)], [], { touch: true, ...S3R, target: "m5stack-cores3" })),
  board("tough", "K034", "Tough", "core", "Rain? Dust? Fine.", "core/tough", host("ESP32", lcd(320, 240), [grove("A", 32, 33, true), grove("B", 26, 36, true), grove("C", 14, 13)], [], { touch: true, psram: 8 })),
  board("coreink", "K048", "CoreInk", "core", "Ink that stays when the power goes", "core/coreink", host("ESP32", { kind: "eink", width: 200, height: 200, density: 1 }, [grove("A", 32, 33, true)], [{ id: "up", label: "Wheel up", bit: BIT.up }, { id: "a", label: "Wheel press", bit: BIT.a }, { id: "down", label: "Wheel down", bit: BIT.down }], { hz: 30 })),

  board("stickc-plus", "K016-P", "M5StickC Plus", "stick", "The orange original", "core/m5stickc_plus", host("ESP32", lcd(135, 240), [grove("A", 32, 33, true)], [A, B])),
  board("sticks3", "K150", "StickS3", "stick", "The new stick, with a blue key", "core/StickS3", host(S3, lcd(135, 240), [grove("A", 9, 10, true)], [A, B], { ...S3R, target: "m5-sticks3" })),
  board("stickt2", "K016-T2", "StickT2", "stick", "Sees heat", "core/StickT2", host("ESP32", lcd(135, 240), [grove("A", 32, 33, true)], [A, B], { dial: true })),
  board("stopwatch", "C152", "StopWatch", "stick", "A round AMOLED for the wrist", "core/StopWatch", host(S3, { ...lcd(466, 466, 1, true), kind: "oled" }, [grove("A", 10, 11, true)], [A, B], { touch: true, ...S3R, target: "m5stack-stopwatch" })),

  board("atom-lite", "C008", "ATOM Lite", "atom", "One button, one light", "core/ATOM%20Lite", host("ESP32", LED, [grove("A", 26, 32, true)], [BTN])),
  board("atom-matrix-v11", "C008-B-V11", "ATOM Matrix v1.1", "atom", "Twenty-five lights", "core/ATOM%20Matrix%20v1.1", host("ESP32", { kind: "matrix", width: 5, height: 5, density: 1 }, [grove("A", 26, 32, true)], [BTN])),
  board("atoms3", "C123", "AtomS3", "atom", "The screen is the button", "core/AtomS3", host(S3, lcd(128, 128), [grove("A", 2, 1, true)], [BTN], { hz: 30, target: "m5stack-atoms3" })),
  board("atoms3-lite", "C124", "AtomS3 Lite", "atom", "White, small, no screen", "core/AtomS3%20Lite", host(S3, LED, [grove("A", 2, 1, true)], [BTN])),
  board("atoms3r", "C126", "AtomS3R", "atom", "AtomS3 with room for JavaScript", "core/AtomS3R", host(S3, lcd(128, 128), [grove("A", 2, 1, true)], [BTN], { ...S3R, hz: 30, target: "m5stack-atoms3r" })),
  board("atoms3r-cam", "C126-CAM", "AtomS3R-CAM", "atom", "An eye", "core/AtomS3R%20Cam", host(S3, DARK, [grove("A", 2, 1, true)], [], S3R)),
  board("atoms3r-m12", "C126-M12", "AtomS3R-M12", "atom", "A bigger eye", "core/AtomS3R-M12", host(S3, DARK, [grove("A", 2, 1, true)], [], S3R)),
  board("atoms3u", "K125", "AtomS3U", "atom", "A USB stick that thinks", "core/AtomS3U", host(S3, LED, [grove("A", 2, 1, true)], [BTN])),
  board("atom-voices3r", "C126-ECHO", "Atom VoiceS3R", "atom", "Listens and answers", "core/Atom_VoiceS3R", host(S3, DARK, [grove("A", 2, 1, true)], [BTN], S3R)),
  board("nanoc6", "C125", "NanoC6", "atom", "The smallest one with a plug", "core/M5NanoC6", host("ESP32-C6", LED, [grove("A", 2, 1, true)], [BTN])),

  board("cardputer-v11", "K132-V11", "Cardputer v1.1", "tool", "A computer the size of a card", "core/Cardputer_V1.1", host(S3, lcd(240, 135), [grove("A", 2, 1, true)], [], { keyboard: true })),
  board("cardputer-adv", "K132-Adv", "Cardputer Adv", "tool", "The card, advanced", "core/Cardputer-Adv", host(S3, lcd(240, 135), [grove("A", 2, 1, true)], [], { keyboard: true })),
  board("dial-v11", "K130-V11", "Dial v1.1", "tool", "A round screen inside a knob", "core/M5Dial%20V1.1", host(S3, lcd(240, 240, 1, true), [grove("A", 13, 15, true), grove("B", 2, 1, true)], [BTN], { touch: true, dial: true })),
  board("dinmeter-v11", "K134-V11", "DinMeter v1.1", "tool", "For the front of a machine", "core/M5DinMeter%20v1.1", host(S3, lcd(135, 240), [grove("A", 13, 15, true), grove("B", 2, 1, true)], [BTN], { dial: true })),
  board("capsule-v11", "K129-V11", "Capsule v1.1", "tool", "Sleeps, wakes, writes it down", "core/M5Capsule%20v1.1", host(S3, LED, [grove("A", 13, 15, true)], [BTN])),
  board("vameter", "K136", "VAMeter", "tool", "Volts and amperes", "core/VAMeter", host(S3, lcd(240, 240), [grove("A", 8, 9, true)], [BTN], { dial: true })),
  board("stamplc", "K141", "StamPLC", "tool", "Runs the factory", "core/StamPLC", host(S3, lcd(240, 135), [grove("A", 2, 1, true), grove("C", 5, 4, true)], [A, B, C])),

  board("stamp-pico", "C050-B", "Stamp Pico", "stamp", "A postage stamp", "core/stamp_pico", host("ESP32", LED, [pins(32, 33, true)], [BTN])),
  board("stamp-c3", "C056-B", "Stamp C3", "stamp", "RISC-V, black", "core/stamp_c3", host("ESP32-C3", LED, [pins(0, 1, true)], [BTN])),
  board("stamp-c3u", "C122-B", "Stamp C3U", "stamp", "RISC-V, cream", "core/stamp_c3u", host("ESP32-C3", LED, [pins(0, 1, true)], [BTN])),
  board("stamp-s3", "S007", "Stamp S3", "stamp", "Inside half of this shelf", "core/StampS3", host(S3, LED, [pins(2, 1, true)], [BTN])),
  board("stamp-s3a", "S007-V033", "Stamp S3A", "stamp", "The same, better antenna", "core/Stamp-S3A", host(S3, LED, [pins(2, 1, true)], [BTN])),
  board("stamp-s3bat", "S015", "Stamp-S3Bat", "stamp", "Brings its own charger", "core/Stamp-S3Bat", host(S3, LED, [pins(2, 1, true)], [BTN], S3R)),

  unit("env-iii", "U001-C", "ENV-III", "Warmth, damp and air pressure", "unit/envIII", "A", "i2c", "env"),
  unit("co2l", "U104", "CO2L", "Is it stuffy in here?", "unit/co2l", "A", "i2c", "air"),
  unit("tof", "U010", "ToF", "Light there and back: 2 m", "unit/TOF", "A", "i2c", "tof"),
  unit("tof4m", "U172", "ToF4M", "Light there and back: 4 m", "unit/Unit-ToF4M", "A", "i2c", "tof"),
  unit("ultrasonic-i2c", "U098-B1", "Ultrasonic-I2C", "Measures like a bat", "unit/UNIT%20ULTRASONIC-IIC", "A", "i2c", "sonar"),
  unit("mini-imu", "U095", "Mini IMU", "Knows which way is up", "unit/imu", "A", "i2c", "imu"),
  unit("color", "U009", "Color", "Names a colour", "unit/color", "A", "i2c", "color"),
  unit("pir", "U004", "PIR", "Somebody there?", "unit/pir", "B", "gpio", "pir"),
  unit("light", "U021", "Light", "Bright or dark", "unit/light", "B", "adc", "light"),
  unit("angle", "U005", "Angle", "A knob with an end", "unit/angle", "B", "adc", "knob"),
  unit("button", "U027", "Button", "Press it", "unit/button", "B", "gpio", "button"),
  unit("dual-button", "U025", "Dual Button", "Red pill, blue pill", "unit/dual_button", "B", "gpio", "buttons"),
  unit("key", "U144", "Key", "One very good key", "unit/key", "B", "gpio", "key"),
  unit("encoder", "U135", "Encoder", "A knob without an end", "unit/encoder", "A", "i2c", "encoder"),
  unit("joystick2", "U024-V2", "Joystick2", "Up, down, everywhere", "unit/Unit-JoyStick2", "A", "i2c", "stick"),
  unit("relay", "U023", "Relay", "Clack.", "unit/relay", "B", "gpio", "relay"),
  unit("buzzer", "U132", "Buzzer", "Beep.", "unit/buzzer", "B", "pwm", "buzzer"),
  unit("fan", "U063", "Fan", "A small breeze", "unit/fan", "B", "pwm", "fan"),
  unit("oled", "U119", "OLED", "128 by 64 white dots", "unit/oled", "A", "i2c", "oled"),
  unit("lcd", "U120", "LCD", "A second screen", "unit/lcd", "A", "i2c", "lcd"),
  unit("8servos", "U165", "8Servos", "Eight arms", "unit/8Servos%20Unit", "A", "i2c", "servos"),
  unit("hbridge-v11", "U160-V11", "HBridge v1.1", "Forwards, backwards", "unit/Unit-Hbridge%20v1.1", "A", "i2c", "motor"),
  unit("roller485-lite", "U182-Lite", "Roller485 Lite", "A motor that knows its angle", "unit/Unit-Roller485%20Lite", "A", "i2c", "roller"),
  unit("hub", "U006", "Hub", "One port becomes three", "unit/hub", "A", "none", "hub", ["1", "2", "3"]),
  unit("pahub-v21", "U040-B-V21", "PaHub v2.1", "Six ports that do not quarrel", "unit/Unit-PaHub%20v2.1", "A", "i2c", "pahub", ["0", "1", "2", "3", "4", "5"]),

  { id: "atomic-battery-base", sku: "A151", name: "Atomic Battery Base", group: "base", line: "Cuts the cord", base: true, docs: D + "atom/Atomic_Battery_Base" },
  { id: "atomic-voice-base", sku: "A149", name: "Atomic Voice Base", group: "base", line: "A mouth and an ear", base: true, docs: D + "atom/Atomic%20Voice%20Base" },
];
const BY_ID = new Map(PRODUCTS.map((p) => [p.id, p]));
export const product = (id: string): Product => { const p = BY_ID.get(id); if (!p) throw new Error(`no product ${id}`); return p; };
export const isProduct = (id: string) => BY_ID.has(id);

export function busPortsOf(h: Host): BusPortInfo[] {
  // The white wire of the ESP32's Port B is GPIO 36, which only listens.
  const can = (pin: number, adc: boolean): BusSignal[] => (h.chip === "ESP32" && pin >= 34 ? ["gpio", "adc"] : ["i2c", "gpio", ...(adc ? (["adc"] as const) : []), "pwm", "pixels"]);
  return h.ports.map((p) => ({ name: p.name, yellow: can(p.yellow, p.adc), white: can(p.white, p.adc) }));
}
/** Boards the page can write to over USB: they have a runtime in firmware/. */
export const FLASHABLE = ["tab5", "stopwatch", "sticks3", "cores3", "cores3-se", "cores3-lite", "atoms3r"] as const;
