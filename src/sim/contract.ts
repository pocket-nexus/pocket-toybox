// Between the simulated parts (src/sim) and everything else. The parts of a gadget live in the worker of its board:
// the guest's drivers reach them through `globalThis.pocketBus` (drivers/bus.ts in @pocketjs/targets), byte for byte
// what they would send to the real chips; the page turns their knobs (`World`) and shows what they do (`Shown`).

/** A part on a port, and what hangs on its own sockets. */
export interface RigPart {
  /** its name in the gadget: "env", "relay2" */
  id: string;
  /** product id in the catalogue: "unit-env-iii" */
  product: string;
  address?: number;
  /** socket name ("0" to "5" on a PaHub, "1" to "3" on a Hub) -> part */
  sockets?: Record<string, RigPart>;
}
/** What is plugged into a board: port letter -> part. */
export type Rig = Record<string, RigPart>;

/** What somebody can do to a part, or to the air round it. */
export interface Control {
  id: string;
  label: string;
  /** slider: number. toggle: boolean that stays. press: boolean while held. stick: [x, y] from -1 to 1, springs back. dial: number of steps, without end. tilt: [x, y] in degrees. color: [r, g, b] of 255 */
  kind: "slider" | "toggle" | "press" | "stick" | "dial" | "tilt" | "color";
  min?: number; max?: number; step?: number; unit?: string;
  initial: Value;
}
export type Value = number | boolean | string | readonly number[];
/** Settings of a part's controls, by control id. */
export type World = Record<string, Value>;
/** What a part shows. light: 0xRRGGBB. lights: a list of them. spin: turns a second, signed. angle: degrees. tone: Hz, 0 is silence. on: boolean. angles: degrees. screen: see Picture */
export interface Shown {
  light?: number; lights?: readonly number[]; spin?: number; angle?: number; angles?: readonly number[]; tone?: number; on?: boolean;
  screen?: Picture;
}
export interface Picture { width: number; height: number; rgba: Uint8Array; /** counts up with every change */ version: number }

/** The chip side of a part, written from its data sheet. */
export interface PartModel {
  world: World;
  readonly shown: Shown;
  /** The addresses its chips acknowledge. */
  addresses?(): readonly number[];
  /** START, address, `bytes`. Returns false when the chip does not acknowledge. */
  i2cWrite?(address: number, bytes: Uint8Array): boolean;
  /** A read of `length` bytes that follows what was written last. undefined: not acknowledged. */
  i2cRead?(address: number, length: number): Uint8Array | undefined;
  /** What the part puts on a wire: 0 or 1, undefined when it lets go. */
  level?(wire: 0 | 1): 0 | 1 | undefined;
  /** Volts x 1000 on a wire, undefined when it puts nothing there. */
  millivolts?(wire: 0 | 1): number | undefined;
  /** The board drives a wire. */
  drive?(wire: 0 | 1, level: 0 | 1): void;
  pwm?(wire: 0 | 1, hz: number, duty: number): void;
  /** Bytes as WS2812 lights take them: green, red, blue. */
  pixels?(wire: 0 | 1, bytes: Uint8Array): void;
  /** Samples for its audio codec: a steady tone, 0 is silence (BusOp.tone). */
  sound?(hz: number): void;
  /** A hub: does the bus reach the part in this socket at present? Parts on the same wires (Unit Hub): always. */
  reaches?(socket: string): boolean;
  tick?(ms: number): void;
}
/** One kind of part: `PARTS[product]`. */
export interface PartKind {
  controls: readonly Control[];
  create(options: { address?: number; now(): number; random(): number }): PartModel;
}

/** One line of the logic analyser. */
export interface BusTrace { at: number; port: string; address?: number; /** "44 W 24 00", "44 R 63 0A …", "Y=1", "PWM 440 Hz 50%" */ text: string; ok: boolean }
