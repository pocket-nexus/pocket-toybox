// The app that tools/firmware-qemu.ts sends to the runtime, compiled for the contract that runtime is built with.
import { defineHostConfig } from "@pocketjs/framework/host-config";
import { CONTRACTS, HOSTS } from "../../../src/usb/hosts.ts";
import { TARGETS } from "../../boards.ts";

const { width, height, hz } = HOSTS.sticks3;
export default defineHostConfig({
  host: TARGETS.sticks3,
  app: {
    id: "dev.pocketjs.toybox.ports", title: "Ports", output: "ports", entry: "main.tsx", framework: "solid", tickHz: hz,
    viewport: { fixed: { logical: [width, height], presentation: "native" } }, features: CONTRACTS.sticks3.capabilities as never,
  },
});
