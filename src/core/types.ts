// What the realms of the toybox say to each other: the page, one compiler worker, and one worker for every board.
import type { BusPortInfo } from "@pocketjs/targets/drivers/bus";
import type { BusTrace, Rig, Shown, Value, World } from "../sim/contract.ts";

/** The facts of a board that a build depends on. */
export interface Shape { host: string; width: number; height: number; density: number; hz: number; touch: boolean }
export interface Project { id: string; files: Record<string, string> }
/** `line` and `column` start at 1; 0 when the place is not known. */
export interface Diagnostic { file: string; line: number; column: number; message: string; severity: "error" | "warning" }
/** A classic script that installs globalThis.frame, and its styles and fonts. */
export interface Program { js: string; pak: Uint8Array }
export interface CompileRequest { id: number; project: Project; shape: Shape }
export interface CompileResult { id: number; ok: boolean; ms: number; program?: Program; diagnostics: Diagnostic[] }

export interface Contact { surface: 0; id: number; x: number; y: number; cancelled: boolean }
export type TextEvent = { kind: "key"; key: string; pressed: boolean; repeat: boolean } | { kind: "commit"; text: string };
export interface Facts { buttons: number; contacts?: Contact[]; text?: TextEvent[] }
export type Worlds = Record<string, World>;
/** Live values of the drivers the app uses: part name -> member -> value. */
export type States = Record<string, Record<string, Value | readonly number[]>>;

export type About = Record<string, { state: Record<string, string>; methods: Record<string, string[]> }>;

export type ToBoard =
  | { t: "boot"; wasm: ArrayBuffer; program: Program; shape: Shape; ports: BusPortInfo[]; rig: Rig; worlds: Worlds }
  | { t: "turn"; facts: Facts; turns: number; worlds?: Worlds }
  | { t: "rig"; rig: Rig }
  | { t: "buffer"; buffer: ArrayBuffer }
  /** calls a method of a driver, as the app would */
  | { t: "call"; part: string; method: string; args: Value[] }
  /** which extras to send: bus lines and driver values cost time */
  | { t: "watch"; trace: boolean; states: boolean };
export type FromBoard =
  | { t: "ready"; ms: number }
  /** `pixels` (RGBA, device pixels, top row first) and `shown` are absent when nothing changed */
  | { t: "turn"; pixels?: ArrayBuffer; shown?: Record<string, Shown>; trace?: BusTrace[]; states?: States; ms: number; frame: number }
  /** the drivers the app started: their state and what can be called, name -> kinds */
  | { t: "about"; drivers: About }
  | { t: "log"; level: Level; text: string; frame: number }
  | { t: "failed"; phase: "boot" | "frame"; message: string };
export type Level = "log" | "warn" | "error";
