// What several chip models share.
import type { Value, World } from "../contract.ts";

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const num = (world: World, id: string) => Number(world[id] ?? 0);
export const pair = (world: World, id: string) => (Array.isArray(world[id]) ? world[id] : [0, 0]) as readonly number[];
export const list = (v: Value | undefined) => (Array.isArray(v) ? v : []) as readonly number[];

/** CRC-8 of Sensirion: polynomial 0x31, start 0xff. */
export function crc8(bytes: readonly number[]): number {
  let crc = 0xff;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x31) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}
/** 16 bit words, each followed by its checksum. */
export const words = (...values: number[]) => Uint8Array.from(values.flatMap((v) => { const w = [(v >> 8) & 255, v & 255]; return [...w, crc8(w)]; }));

export const u16le = (v: number) => [v & 255, (v >> 8) & 255];
export const i32le = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >> 24) & 255];
export const f32le = (v: number) => [...new Uint8Array(new Float32Array([v]).buffer)]; // every machine this runs on is little endian

/** A chip with 256 registers of one byte: the first byte written sets the pointer, further ones go to the registers, and the pointer moves on with every byte. */
export class Registers {
  readonly bytes = new Uint8Array(256);
  pointer = 0;
  constructor(private readonly hooks: { /** before a register is read */ read?(register: number): void; /** after a write that began at `register` */ written?(register: number, length: number): void } = {}) {}
  put(register: number, values: ArrayLike<number>): void { for (let i = 0; i < values.length; i++) this.bytes[(register + i) & 255] = values[i]!; }
  write(data: Uint8Array): boolean {
    if (!data.length) return true;
    this.pointer = data[0]!;
    if (data.length > 1) { this.put(this.pointer, data.subarray(1)); this.hooks.written?.(this.pointer, data.length - 1); this.pointer = (this.pointer + data.length - 1) & 255; }
    return true;
  }
  read(length: number): Uint8Array {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) { this.hooks.read?.(this.pointer); out[i] = this.bytes[this.pointer]!; this.pointer = (this.pointer + 1) & 255; }
    return out;
  }
}
