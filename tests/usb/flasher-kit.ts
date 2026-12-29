// What flasher*.test.ts share: the flasher against a chip made of its loader's protocol. tools/firmware-qemu.ts does the same with the chip's real loader.
import { afterEach } from "bun:test";
import { createHash } from "node:crypto";
import { FlashError, Flasher } from "../../src/usb/flasher.ts";
import { FLASH_BOARDS, MARKER, RUNTIME_AT, runtimeName, SILICON, type FirmwareManifest, type FlashBoard, type Segment } from "../../src/usb/firmware.ts";
import { FakeBoard, type Kind } from "./fake-board.ts";

export const hash = (name: string, b: Uint8Array) => createHash(name).update(b).digest("hex");
/** Bytes that do not deflate to nothing, the same for the same seed. */
export const noise = (length: number, seed: number) => { const b = new Uint8Array(length); let x = seed * 7919 + 1; for (let i = 0; i < length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = i % 3 ? 0x40 : x >> 16; } return b; };
export const s3 = (mb: number): Kind => ({ chip: "ESP32-S3", revision: 2, flashBytes: mb << 20, psram: true });
export const KINDS: Record<FlashBoard, Kind> = { tab5: { chip: "ESP32-P4", revision: 103, flashBytes: 16 << 20 }, stopwatch: s3(16), sticks3: s3(8), cores3: s3(16), "cores3-se": s3(16), "cores3-lite": s3(16), atoms3r: s3(8) };
/** The boards that look like this one from the outside. */
export const ALIKE = (id: FlashBoard) => FLASH_BOARDS.filter((b) => KINDS[b].chip === KINDS[id].chip && KINDS[b].flashBytes === KINDS[id].flashBytes);
export const SLOT = { offset: 0x310000, size: 4 << 20 };

/** What tools/firmware.ts makes, with noise for code. */
export function firmware(board: FlashBoard, build = 1) {
  const runtime = noise(700_000, build), about = MARKER.offset - RUNTIME_AT; new DataView(runtime.buffer).setUint32(about, 0xabcd5432, true); runtime.fill(0, about + 48, about + 80); runtime.set(new TextEncoder().encode(runtimeName(board)), about + 48); runtime.fill(build, about + 144, about + 176);
  const files: Record<string, Uint8Array> = { "bootloader.bin": noise(20_000, 7), "partitions.bin": noise(3072, 8), "runtime.bin": runtime }, at = [SILICON[board].chip === "ESP32-P4" ? 0x2000 : 0, 0x8000, RUNTIME_AT];
  const segments = Object.entries(files).map(([file, b], i): Segment => ({ name: file.slice(0, -4) as Segment["name"], file, offset: at[i]!, size: b.length, sha256: hash("sha256", b), md5: hash("md5", b) }));
  const manifest: FirmwareManifest = { format: "toybox-firmware/1", board, chip: SILICON[board].chip, revisions: SILICON[board].revisions, flash: { mode: "dio", freq: "80m", bytes: SILICON[board].flashBytes }, version: build.toString(16).padStart(2, "0").repeat(6), segments, slot: SLOT, marker: MARKER };
  files["manifest.json"] = new TextEncoder().encode(JSON.stringify(manifest)); return { manifest, files };
}
export const loaded: string[] = [], open: Flasher[] = [];
export function flasher(board: FakeBoard, files: Record<string, Uint8Array> = {}) { const f = new Flasher(board.port as unknown as SerialPort, { load: async (path) => { const b = files[path.split("/").at(-1)!]; if (!b) throw new Error("404"); loaded.push(path); return b.slice().buffer; } }); open.push(f); return f; }
export const holds = (b: FakeBoard, at: number, data: Uint8Array) => Buffer.from(b.flash.subarray(at, at + data.length)).equals(data), until = async (what: () => boolean) => { for (let i = 0; i < 200 && !what(); i++) await Bun.sleep(20); };
export const kind = (job: Promise<unknown>) => job.then(() => "none", (e) => (e instanceof FlashError ? e.kind : `${e}`));
export const cleanUp = () => afterEach(async () => { loaded.length = 0; for (const f of open.splice(0)) await f.close(); delete (navigator as { serial?: unknown }).serial; });
