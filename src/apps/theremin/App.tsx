import { createEffect, createMemo, createSignal, For } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import { BTN } from "@pocketjs/framework/input";
import { onButtonPress, onFrame } from "@pocketjs/framework/solid/lifecycle";
import { buzzer, tof } from "./rig";

const NAMES = ["C", "D", "E", "G", "A"], STEPS = [0, 2, 4, 7, 9], NOTES = 15, REACH = 300;
const hz = (note: number, octave: number) => 440 * 2 ** ((60 + octave * 12 + Math.floor(note / 5) * 12 + STEPS[note % 5] - 69) / 12);

/** Five notes that never sound wrong together, fifteen of them over 30 cm. Near is high. */
export default function App() {
  const [quiet, setQuiet] = createSignal(false), [octave, setOctave] = createSignal(0), [t, setT] = createSignal(0);
  const here = () => tof.online() && tof.inRange() && tof.distance() < REACH;
  const note = createMemo(() => (here() ? Math.max(0, Math.min(NOTES - 1, NOTES - 1 - Math.floor((tof.distance() / REACH) * NOTES))) : -1));
  createEffect(() => { if (note() < 0 || quiet()) buzzer.silence(); else buzzer.tone(Math.round(hz(note(), octave())), 0); });
  onButtonPress(BTN.CIRCLE, () => setQuiet(!quiet())); onButtonPress(BTN.CROSS, () => setOctave(0)); onButtonPress(BTN.TRIANGLE, () => setOctave((octave() + 1) % 3));
  onFrame(() => setT(t() + 1));

  const x = () => 24 + (Math.max(0, note()) / (NOTES - 1)) * 224, bob = () => (note() < 0 ? 0 : Math.round(Math.sin(t() / 5) * 4));
  return (
    <View class="w-full h-full bg-[#ffc933]">
      <Text class="absolute left-[16] top-[10] text-[72px] font-display-bold text-[#1d1b16]">{note() < 0 ? "..." : NAMES[note() % 5]}</Text>
      <Text class="absolute left-[130] top-[30] text-lg font-bold text-[#1d1b16]">{note() < 0 ? "Bring a duck" : quiet() ? "Muted" : `${Math.round(hz(note(), octave()))} Hz`}</Text>
      <Text class="absolute left-[130] top-[54] text-sm text-[#1d1b16]">{here() ? `${(tof.distance() / 10).toFixed(1)} cm away` : "within 30 cm"}</Text>
      <For each={Array.from({ length: NOTES }, (_, i) => i)}>{(i) => (
        <View class="absolute w-[15] rounded-[4]" style={{ insetL: 12 + i * 20, insetT: 176 - i * 2, height: 28 + i * 2, bgColor: i === note() ? "#ff5a36" : i % 5 === 0 ? "#1d1b16" : "#7a5c00" }} />
      )}</For>
      <View class="absolute w-[56] h-[44] transition duration-150 ease-out" style={{ translateX: x(), translateY: 118 + bob() }}>
        <View class="absolute left-[14] top-[16] w-[38] h-[24] rounded-[12] bg-white" />
        <View class="absolute left-[6] top-[2] w-[24] h-[24] rounded-full bg-white" />
        <View class="absolute left-[0] top-[13] w-[12] h-[7] rounded-[3] bg-[#ff5a36]" />
        <View class="absolute left-[12] top-[8] w-[5] h-[5] rounded-full bg-[#1d1b16]" />
      </View>
      <View class="absolute left-0 top-[212] w-[320] h-[28] bg-[#1d1b16]">
        <Text class="absolute left-[18] top-[7] w-[90] text-center text-xs font-bold text-[#ffc933]">{quiet() ? "Play" : "Mute"}</Text>
        <Text class="absolute left-[115] top-[7] w-[90] text-center text-xs font-bold text-[#ffc933]">Low</Text>
        <Text class="absolute left-[212] top-[7] w-[90] text-center text-xs font-bold text-[#ffc933]">Octave up</Text>
      </View>
    </View>
  );
}
