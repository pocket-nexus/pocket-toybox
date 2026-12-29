// Every part of the shelf that has a chip side, by its product id.
import type { PartKind } from "./contract.ts";
import { co2l, color, envIii } from "./parts/climate.ts";
import { tof, tof4m, ultrasonic } from "./parts/distance.ts";
import { encoder, joystick2, miniImu } from "./parts/hands.ts";
import { hbridge, roller485, servos8 } from "./parts/motion.ts";
import { pahub } from "./parts/pahub.ts";
import { lcd, oled, voiceBase } from "./parts/screens.ts";
import { angle, battery, button, buzzer, dualButton, fan, hub, key, light, pir, relay } from "./parts/wires.ts";

export const PARTS: Record<string, PartKind> = {
  "unit-8servos": servos8, "unit-angle": angle, "unit-button": button, "unit-buzzer": buzzer, "unit-co2l": co2l, "unit-color": color, "unit-dual-button": dualButton,
  "unit-encoder": encoder, "unit-env-iii": envIii, "unit-fan": fan, "unit-hbridge-v11": hbridge, "unit-hub": hub, "unit-joystick2": joystick2, "unit-key": key, "unit-lcd": lcd,
  "unit-light": light, "unit-mini-imu": miniImu, "unit-oled": oled, "unit-pahub-v21": pahub, "unit-pir": pir, "unit-relay": relay, "unit-roller485-lite": roller485,
  "unit-tof": tof, "unit-tof4m": tof4m, "unit-ultrasonic-i2c": ultrasonic, "atomic-battery-base": battery, "atomic-voice-base": voiceBase,
};
export { createSimBus, type SimBus } from "./bus.ts";
