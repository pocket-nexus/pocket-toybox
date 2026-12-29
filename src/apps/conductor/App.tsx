import { createEffect, createSignal, For } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import { onFrame } from "@pocketjs/framework/solid/lifecycle";
import { encoder, oled, roller, servos } from "./rig";

const COLORS = ["#ffc933", "#ff8a63", "#8fd3bd", "#f4a9b4", "#8cc3e8", "#ffc933", "#ff8a63", "#8fd3bd"];

/** The knob leads. Push it, and the arms go on by themselves. */
export default function App() {
  const [alone, setAlone] = createSignal(true), [beat, setBeat] = createSignal(0);
  encoder.on("press", () => setAlone(!alone()));
  let frame = 0;
  onFrame(() => { if (alone() && ++frame % 4 === 0) setBeat(beat() + 0.16); });
  const arm = (i: number) => Math.round(90 + 62 * Math.sin((alone() ? beat() : 0) + encoder.position() * 0.35 + i * 0.7));
  createEffect(() => { for (let i = 0; i < 8; i++) servos.turn(i, arm(i)); });
  createEffect(() => roller.moveTo(encoder.position() * 12));
  createEffect(() => void encoder.light(0, alone() ? 0x18c090 : 0xff7a20));
  oled.clear(); oled.text(0, 0, 1, "CONDUCTOR");
  let drawn = 0;
  onFrame(() => { if (++drawn % 12) return; for (let i = 0; i < 8; i++) { const h = Math.round((arm(i) / 180) * 44); oled.fill(i * 16 + 1, 16, 13, 48 - h, false); oled.fill(i * 16 + 1, 64 - h, 13, h, true); } });
  return (
    <View class="w-full h-full bg-[#1d1b16]">
      <For each={COLORS}>{(color, i) => {
        const around = i() * 45;
        return (
          <View class="absolute left-[33] top-[33] w-[400] h-[400]" style={{ rotate: around }}>
            <View class="absolute left-[188] top-[16] w-[24] h-[104]" style={{ rotate: arm(i()) - 90 }}><View class="absolute left-[4] top-[0] w-[16] h-[60] rounded-[8]" style={{ bgColor: color }} /><View class="absolute left-[2] top-[42] w-[20] h-[20] rounded-full bg-[#fff8e8]" /></View>
          </View>
        );
      }}</For>
      <Text class="absolute left-0 top-[180] w-[466] text-center text-[72px] font-display-bold text-[#fff8e8]">{encoder.online() ? `${encoder.position()}` : "?"}</Text>
      <Text class="absolute left-0 top-[262] w-[466] text-center text-sm text-[#b5ab94]">{alone() ? "Push the knob to lead" : "You lead"}</Text>
    </View>
  );
}
