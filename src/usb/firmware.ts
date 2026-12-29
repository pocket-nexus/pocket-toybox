// Adapted from pocket-workbench.
// The generic runtime of a board: what tools/firmware.ts writes and the flasher reads. One runtime per board, built ahead
// of time; the app lies in a flash partition of its own, which the runtime maps and reads in place (firmware/).
import type { FlashBoard } from "./types.ts";
export type { FlashBoard };

/** Boards with a JS engine and an Espressif chip: the ids of the catalogue. */
export const FLASH_BOARDS = ["tab5", "stopwatch", "sticks3", "cores3", "cores3-se", "cores3-lite", "atoms3r"] as const satisfies readonly FlashBoard[];
export const isFlashBoard = (id: string): id is FlashBoard => (FLASH_BOARDS as readonly string[]).includes(id);

/** What tells the boards apart from the outside. The Tab5 has the first production silicon of the ESP32-P4. Boards of one kind,
 *  such as the three CoreS3, cannot be told apart: Found.boards has them all. */
export const SILICON: Record<FlashBoard, { chip: "ESP32-S3" | "ESP32-P4"; revisions: [min: number, max: number]; flashBytes: number }> = {
  tab5: { chip: "ESP32-P4", revisions: [100, 199], flashBytes: 16 << 20 },
  stopwatch: { chip: "ESP32-S3", revisions: [0, 99], flashBytes: 16 << 20 },
  sticks3: { chip: "ESP32-S3", revisions: [0, 99], flashBytes: 8 << 20 },
  cores3: { chip: "ESP32-S3", revisions: [0, 99], flashBytes: 16 << 20 },
  "cores3-se": { chip: "ESP32-S3", revisions: [0, 99], flashBytes: 16 << 20 },
  "cores3-lite": { chip: "ESP32-S3", revisions: [0, 99], flashBytes: 16 << 20 },
  atoms3r: { chip: "ESP32-S3", revisions: [0, 99], flashBytes: 8 << 20 },
};

export interface Segment {
  name: "bootloader" | "partitions" | "runtime";
  /** beside the manifest */
  file: string;
  offset: number;
  size: number;
  /** hex: what the file is, and what the board's loader has to find in its flash */
  sha256: string;
  md5: string;
}
/** .build/firmware/<board>/manifest.json, on the site firmware/<board>/manifest.json among the page's files */
export interface FirmwareManifest {
  format: "toybox-firmware/1";
  board: FlashBoard;
  chip: "ESP32-S3" | "ESP32-P4";
  /** chip revisions the bootloader starts on, major * 100 + minor */
  revisions: [min: number, max: number];
  /** what the bootloader's header says; the segments are written as they are */
  flash: { mode: string; freq: string; bytes: number };
  /** first 12 hex digits of the SHA-256 of the runtime's ELF file, which ESP-IDF also puts into the image */
  version: string;
  segments: Segment[];
  /** the partition the app goes to: a `pocket compile` bundle from its first byte on */
  slot: { offset: number; size: number };
  /** where a board says which runtime it has: ESP-IDF's application description, see readMarker() */
  marker: { offset: number; size: number };
}

const NAME = "toybox_";
/** Project name of a board's runtime: the marker holds it. */
export const runtimeName = (board: FlashBoard) => NAME + board.replaceAll("-", "_");

/** Where the runtime lies, on all boards. Its esp_app_desc_t follows the image's header (24 bytes) and that of the first
 *  segment (8). */
export const RUNTIME_AT = 0x10000, MARKER = { offset: RUNTIME_AT + 32, size: 256 } as const;
const MAGIC = 0xabcd5432, PROJECT = 48, ELF_SHA256 = 144;
/** The runtime that the bytes at MARKER describe, if it is one of ours. */
export function readMarker(bytes: Uint8Array): { board: FlashBoard; version: string } | undefined {
  if (bytes.length < MARKER.size || new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) !== MAGIC) return;
  const name = new TextDecoder().decode(bytes.subarray(PROJECT, PROJECT + 32)).replace(/\0.*$/s, ""), board = name.slice(NAME.length).replaceAll("_", "-");
  if (!name.startsWith(NAME) || !isFlashBoard(board)) return;
  return { board, version: hex(bytes.subarray(ELF_SHA256, ELF_SHA256 + 6)) };
}
export const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (bytes: Uint8Array) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>)));
