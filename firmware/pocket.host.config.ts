// Adapted from pocket-workbench. The generic runtime of one board: its target from @pocketjs/targets, its ports, a partition for the app, and toybox_slot, which
// runs the bundle in it. tools/firmware.ts builds this once for each board, named by TOYBOX_BOARD. The kit makes the
// ESP-IDF project's name from `output`: toybox_<board>, which src/usb/firmware.ts looks for on a board.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineHostConfig } from "@pocketjs/framework/host-config";
import { defineNativeModule } from "@pocketjs/targets/core";
import { isFlashBoard } from "../src/usb/firmware.ts";
import { CONTRACTS, HOSTS } from "../src/usb/hosts.ts";
import { HEAP, KEYS, PORTS, QEMU, QEMU_PORTS, TARGETS } from "./boards.ts";

const id = process.env.TOYBOX_BOARD ?? "", out = process.env.TOYBOX_OUT ?? "";
if (!isFlashBoard(id) || !out) throw new Error("run bun tools/firmware.ts");
const qemu = process.env.TOYBOX_QEMU === "1", facts = HOSTS[id], host = CONTRACTS[id], keys = qemu ? undefined : KEYS[id];
const { version } = await Bun.file(join(import.meta.dir, "../node_modules/@pocketjs/framework/package.json")).json();

const slot = defineNativeModule({
  id: "toybox-slot",
  root: import.meta.dir,
  espIdf: {
    components: ["toybox_slot", ...(qemu ? ["toybox_qemu"] : [])],
    requires: ["toybox_slot", ...(qemu ? ["toybox_qemu"] : [])],
    sdkconfig: [
      // The same sources give the same version, wherever and whenever they are built.
      "CONFIG_APP_REPRODUCIBLE_BUILD=y", "CONFIG_APP_PROJECT_VER_FROM_CONFIG=y", `CONFIG_APP_PROJECT_VER="pocketjs-${version}"`,
      // QEMU has a UART, and its flash chip does not do quad I/O.
      ...(qemu ? ["# CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG is not set", "CONFIG_ESP_CONSOLE_UART_DEFAULT=y", "# CONFIG_ESPTOOLPY_FLASHMODE_QIO is not set", "CONFIG_ESPTOOLPY_FLASHMODE_DIO=y"] : []),
      ...(HEAP[id] ? [`CONFIG_TOYBOX_JS_HEAP=${HEAP[id]}`] : []),
      ...(keys ? [`CONFIG_TOYBOX_KEY_A=${keys[0]}`, `CONFIG_TOYBOX_KEY_B=${keys[1]}`] : []),
    ],
  },
  hooks: { headers: ["toybox_slot.h"], onGuestReady: "toybox_on_guest_ready", ...(keys && { buttons: "toybox_buttons" }) },
});

// Without `bytecode`: the waiting app then needs no QuickJS compiler on the machine that builds this.
const { bytecode: _, ...contract } = host;
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "host.json"), JSON.stringify(contract));

export default defineHostConfig({
  host: (qemu ? QEMU : TARGETS[id]).compose({ mode: "js", host: join(out, "host.json"), partitions: join(import.meta.dir, `partitions/${id}.csv`), modules: [qemu ? QEMU_PORTS : PORTS[id], slot] }),
  app: {
    id: "dev.pocketjs.toybox.waiting", title: "Pocket Toybox", output: `toybox-${id}`, entry: "waiting/main.tsx", framework: "solid", tickHz: facts.hz,
    viewport: { fixed: { logical: [facts.width, facts.height], presentation: "native" } }, features: host.capabilities as never,
  },
});
