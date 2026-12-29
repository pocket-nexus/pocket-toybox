// Finding out what is on the cable.
import { describe, expect, test } from "bun:test";
import { type FlashBoard } from "../../src/usb/firmware.ts";
import { FakeBoard, type Kind } from "./fake-board.ts";
import { ALIKE, KINDS, cleanUp, flasher, kind } from "./flasher-kit.ts";

cleanUp();

describe("probe", () => {
  test.each(Object.entries(KINDS) as [FlashBoard, Kind][])("%s", async (id, k) => { expect(await flasher(new FakeBoard(k)).probe()).toEqual({ chip: k.chip, flashBytes: k.flashBytes, boards: ALIKE(id) }); });
  test("chips that are on none of the boards", async () => {
    expect((await flasher(new FakeBoard({ ...KINDS.sticks3, psram: false })).probe()).boards).toEqual([]); expect(await flasher(new FakeBoard({ chip: "ESP32-C3", revision: 3, flashBytes: 4 << 20 })).probe()).toMatchObject({ chip: "ESP32-C3", boards: [] });
  });
  test("a board in its loader starts its app with leave() and with close()", async () => {
    const b = new FakeBoard(KINDS.sticks3), f = flasher(b); await f.probe(); await f.leave(); expect(b.mode).toBe("app"); await f.leave(); await f.probe(); expect(b.mode).toBe("stub"); await f.close(); expect(b.mode).toBe("app"); expect(b.log).toEqual(["rts:loader", "rts:app", "rts:loader", "rts:app"]);
  });
  test("a port that something else uses", async () => { const b = new FakeBoard(KINDS.sticks3); b.busy = true; expect(await kind(flasher(b).probe())).toBe("busy"); });
  test("a board that does not answer", async () => { const b = new FakeBoard(KINDS.sticks3); b.silent = true; const e = await flasher(b).probe().catch((x) => x); expect(e).toMatchObject({ kind: "no-loader" }); expect(e.message).toContain("hold its power button"); }, 20000);
});
