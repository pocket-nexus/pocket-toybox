// The app after a write.
import { describe, expect, test } from "bun:test";
import { FakeBoard } from "./fake-board.ts";
import { KINDS, SLOT, cleanUp, firmware, flasher, hash, noise, until } from "./flasher-kit.ts";

cleanUp();

describe("the running app", () => {
  const app = noise(50_000, 4), says = (flash: Uint8Array) => [`slot ${hash("md5", flash.subarray(SLOT.offset, SLOT.offset + 48_000)).slice(0, 8)}`, "ready"], slot = (a: Uint8Array) => `slot ${hash("md5", a.subarray(0, 48_000)).slice(0, 8)}`;
  test("its lines come after flash() without colours, and stop", async () => {
    const b = new FakeBoard(KINDS.sticks3, says), f = flasher(b, firmware("sticks3").files), lines: string[] = [], stop = f.listen((l) => lines.push(l)); await f.flash("sticks3", app, () => {}); await until(() => lines.includes("ready")); expect(lines.slice(-2)).toEqual([slot(app), "ready"]); expect(b.log.at(-1)).toBe("rts:app");
    stop(); const n = lines.length; b.reset(false, "itself"); await Bun.sleep(100); expect(lines.length).toBe(n);
  });
  test("a board that was started with the button held restarts by its timer", async () => { const b = new FakeBoard(KINDS.tab5); b.held = true; const f = flasher(b, firmware("tab5").files); await f.flash("tab5", app, () => {}); expect(b.log).toEqual(["rts:loader", "timer:app"]); expect(b.registers.get(0x50110008)! & 4).toBe(0); });
  test("a reset that gives the board another port", async () => {
    const b = new FakeBoard(KINDS.sticks3, says), other = new FakeBoard(KINDS.sticks3); b.renumbers = true; Object.defineProperty(navigator, "serial", { configurable: true, value: { getPorts: async () => [other.port, b.port].filter((p) => p.plugged) } });
    const first = b.port, f = flasher(b, firmware("sticks3").files), lines: string[] = []; f.listen((l) => lines.push(l)); await f.flash("sticks3", app, () => {}); await until(() => lines.includes("ready")); expect(lines).toContain(slot(app)); expect(f.port).toBe(b.port as unknown as SerialPort); expect(b.port).not.toBe(first); expect(other.writes).toEqual([]);
    b.reset(false, "itself"); lines.length = 0; await until(() => lines.includes("ready")); expect(lines).toContain("ready");
  }, 20000);
});
