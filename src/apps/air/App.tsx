import { createEffect, createSignal, For } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import { air } from "./rig";

const BARS = 20, BOTTOM = 420;

/** Paper keeps its picture without power, so this one changes only when the air does. */
export default function App() {
  const [past, setPast] = createSignal<number[]>([]);
  air.on("measured", (ppm) => setPast([...past(), ppm].slice(-BARS)));
  createEffect(() => { if (!air.online()) setPast([]); });
  const now = () => past()[past().length - 1] ?? 0;
  const words = () => (!now() ? ["Taking a", "first breath"] : now() < 800 ? ["The air", "is lovely"] : now() < 1400 ? ["It is getting", "a bit stuffy"] : now() < 2200 ? ["Please open", "a window"] : ["Who lit", "the candle?"]);
  return (
    <View class="w-full h-full bg-white">
      <View class="absolute left-[16] top-[18] w-[238] h-[4] bg-black" />
      <Text class="absolute left-[16] top-[34] text-[40px] font-display-bold text-black">{words()[0]}</Text>
      <Text class="absolute left-[16] top-[78] text-[40px] font-display-bold text-black">{words()[1]}</Text>
      <Text class="absolute left-[14] top-[150] text-[72px] font-display-bold text-black">{now() ? `${now()}` : "..."}</Text>
      <Text class="absolute left-[18] top-[232] text-sm text-black">parts of CO2 in a million of air</Text>
      <For each={past()}>{(v, i) => { const h = () => Math.max(4, Math.min(140, ((v - 350) / 2600) * 140)); return <View class="absolute w-[8] bg-black" style={{ insetL: 16 + i() * 12, insetT: BOTTOM - h(), height: h() }} />; }}</For>
      <View class="absolute left-[16] w-[238] h-[2] bg-black" style={{ insetT: BOTTOM + 3 }} />
      <Text class="absolute left-[16] top-[438] text-base font-bold text-black">{air.online() ? `${air.temperature().toFixed(1)} °C, ${Math.round(air.humidity())}% damp` : "No sensor"}</Text>
    </View>
  );
}
