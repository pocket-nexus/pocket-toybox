// How the generic runtime differs from board to board. Everything else is the board's target in @pocketjs/targets.
import { m5stackAtomS3R, m5stackAtomS3RBus } from "@pocketjs/targets/m5stack-atoms3r";
import { m5stackCoreS3, m5stackCoreS3Bus, m5stackCoreS3SEBus } from "@pocketjs/targets/m5stack-cores3";
import { m5stackStickS3, m5stackStickS3Bus } from "@pocketjs/targets/m5stack-sticks3";
import { m5stackStopwatch, m5stackStopwatchBus } from "@pocketjs/targets/m5stack-stopwatch";
import { m5stackTab5, m5stackTab5Bus } from "@pocketjs/targets/m5stack-tab5";
import { createEspIdfBoardTarget, espIdfBus } from "@pocketjs/targets/kits/esp-idf";
import type { FlashBoard } from "../src/usb/types.ts";

export const TARGETS = { tab5: m5stackTab5, stopwatch: m5stackStopwatch, sticks3: m5stackStickS3, cores3: m5stackCoreS3, "cores3-se": m5stackCoreS3, "cores3-lite": m5stackCoreS3, atoms3r: m5stackAtomS3R };
/** The Grove ports of each board, with their 5 V. */
export const PORTS = { tab5: m5stackTab5Bus, stopwatch: m5stackStopwatchBus, sticks3: m5stackStickS3Bus, cores3: m5stackCoreS3Bus, "cores3-se": m5stackCoreS3SEBus, "cores3-lite": m5stackCoreS3SEBus, atoms3r: m5stackAtomS3RBus };
/** GPIO of the keys A and B: these targets leave the keys to the application's modules. */
export const KEYS: Partial<Record<FlashBoard, [a: number, b: number]>> = { stopwatch: [2, 1], sticks3: [11, 12] };
/** Bytes of JS heap where the target's limit is too low for the page's script: about 4.5 MB while it starts. */
export const HEAP: Partial<Record<FlashBoard, number>> = { sticks3: 6 << 20, cores3: 6 << 20, "cores3-se": 6 << 20, "cores3-lite": 6 << 20, atoms3r: 6 << 20 };

/** A StickS3 without its hardware, for tools/firmware-qemu.ts: the same chip settings, flash layout, slot and ports. */
export const QEMU = createEspIdfBoardTarget({
  id: "m5-sticks3", title: "ESP32-S3 in QEMU", chip: "esp32s3", root: import.meta.dir, defaultMode: "js", supportedModes: ["js"], baseModules: [],
  partitions: "partitions/sticks3.csv", mainEntry: "qemu/main.c", sdkconfigDefaults: [Bun.resolveSync("@pocketjs/targets/package.json", import.meta.dir).replace(/package\.json$/, "targets/m5stack-sticks3/sdkconfig.defaults")],
});
export const QEMU_PORTS = espIdfBus({ ports: { A: [9, 10] } });
