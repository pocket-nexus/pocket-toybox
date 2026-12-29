// Writing a board; flasher-kit.ts says against what. Three files, so that bun test --parallel runs them side by side.
import { describe, expect, test } from "bun:test";
import type { FlashProgress } from "../../src/usb/flasher.ts";
import { RUNTIME_AT } from "../../src/usb/firmware.ts";
import { FakeBoard, type FakePort } from "./fake-board.ts";
import { KINDS, SLOT, cleanUp, firmware, flasher, holds, kind, loaded, noise, open, until } from "./flasher-kit.ts";

cleanUp();

describe("flash", () => {
  const app = noise(900_001, 3);
  test.each(["sticks3", "tab5", "cores3-se"] as const)("%s: the runtime once, then the app alone", async (id) => {
    const { files, manifest } = firmware(id), b = new FakeBoard(KINDS[id]), f = flasher(b, files), seen: FlashProgress[] = [];
    expect((await f.flash(id, app, (p) => seen.push(p))).runtime).toBe(true); for (const s of manifest.segments) expect(holds(b, s.offset, files[s.file]!)).toBe(true); expect(holds(b, SLOT.offset, app)).toBe(true); expect(b.mode).toBe("app");
    // NVS keeps what it holds, and so does everything between the parts.
    const covered = [...manifest.segments, { offset: SLOT.offset, size: app.length + 3 }]; expect(b.writes.every(([at, size]) => covered.some((c) => at >= c.offset && at + size <= c.offset + c.size))).toBe(true);
    expect([...new Set(seen.map((p) => p.step))]).toEqual(["connect", "check", "runtime", "app", "start"]); for (const step of ["runtime", "app"] as const) { const parts = seen.filter((p) => p.step === step).map((p) => p.part!); expect(parts).toEqual([...parts].sort((x, y) => x - y)); expect([parts[0], parts.at(-1)]).toEqual([0, 1]); }

    b.writes = []; loaded.length = 0; const next = app.slice(); next.fill(1, 300_000, 300_010); expect((await f.flash(id, next, () => {})).runtime).toBe(false); expect(holds(b, SLOT.offset, next)).toBe(true); expect(b.writes).toEqual([[SLOT.offset + 0x40000, 0x40000]]); expect(loaded).toEqual([`firmware/${id}/manifest.json`]);
    expect((await f.probe()).runtime).toEqual({ board: id, version: manifest.version });
  }, 20000);
  test("another version and another board's runtime are replaced", async () => {
    const b = new FakeBoard(KINDS.sticks3), two = firmware("sticks3", 2); await flasher(b, firmware("sticks3", 1).files).flash("sticks3", app, () => {}); await open[0]!.close(); const f = flasher(b, two.files);
    expect((await f.probe()).runtime?.version).toBe("010101010101"); expect((await f.flash("sticks3", app, () => {})).runtime).toBe(true); expect((await f.probe()).runtime?.version).toBe("020202020202"); expect(holds(b, SLOT.offset, app)).toBe(true);
  }, 20000);
  test("nothing is written to the wrong board, or when the app is too big", async () => {
    const b = new FakeBoard(KINDS.sticks3), f = flasher(b, firmware("sticks3").files); for (const id of ["tab5", "stopwatch", "atoms3"]) expect(await kind(f.flash(id, app, () => {}))).toBe("wrong-chip"); expect(await kind(f.flash("sticks3", new Uint8Array(SLOT.size + 1), () => {}))).toBe("too-big");
    expect(await kind(flasher(new FakeBoard({ ...KINDS.tab5, revision: 301 }), firmware("tab5").files).flash("tab5", app, () => {}))).toBe("wrong-chip"); expect(b.writes).toEqual([]);
  }, 20000);
  test("a damaged download is not written", async () => { const b = new FakeBoard(KINDS.sticks3), { files } = firmware("sticks3"); files["runtime.bin"] = files["runtime.bin"]!.slice(0, -1); expect(await kind(flasher(b, files).flash("sticks3", app, () => {}))).toBe("failed"); expect(b.writes).toEqual([]); });
  test("a flash that does not keep what is written", async () => { const b = new FakeBoard(KINDS.sticks3); b.stuck = true; expect(await kind(flasher(b, firmware("sticks3").files).flash("sticks3", app, () => {}))).toBe("verify"); });
  test("the cable comes out in the middle, and the next time finishes", async () => {
    const b = new FakeBoard(KINDS.sticks3), { files } = firmware("sticks3"); b.diesAfter = 5; expect(await kind(flasher(b, files).flash("sticks3", app, () => {}))).toBe("lost"); expect(holds(b, SLOT.offset, app)).toBe(false);
    b.diesAfter = Infinity; b.mode = "app"; b.port = new (b.port.constructor as typeof FakePort)(b); await flasher(b, files).flash("sticks3", app, () => {}); expect(holds(b, RUNTIME_AT, files["runtime.bin"]!)).toBe(true); expect(holds(b, SLOT.offset, app)).toBe(true);
  }, 20000);
  test("close() ends it", async () => { const b = new FakeBoard(KINDS.sticks3), f = flasher(b, firmware("sticks3").files), job = kind(f.flash("sticks3", app, (p) => { if (p.step === "app") b.silent = true; })); await until(() => b.silent); await f.close(); expect(await job).toBe("lost"); }, 20000);
});
