import { createEffect, createMemo, createSignal, For } from "solid-js";
import { Focusable, Text, View } from "@pocketjs/framework/solid/components";
import { onFrame } from "@pocketjs/framework/solid/lifecycle";
import { env, fan, relay } from "./rig";

/** Warm air turns the fan on, cold air closes the relay of the heater. */
export default function App() {
  const [target, setTarget] = createSignal(24), [turn, setTurn] = createSignal(0);
  const over = () => (env.online() ? env.temperature() - target() : 0);
  // Two degrees too warm is half speed, five are full speed.
  const speed = createMemo(() => (over() < 0.5 ? 0 : Math.min(1, Math.round((0.25 + over() / 6) * 20) / 20)));
  createEffect(() => fan.set(speed()));
  let heating = false;
  createEffect(() => { heating = heating ? over() < 0 : over() < -1.5; relay.set(heating); });
  onFrame(() => { if (speed()) setTurn((turn() + 4 + speed() * 20) % 360); });

  const ground = () => (over() > 4 ? "#ff6b4a" : over() > 0.5 ? "#ffa04a" : over() < -1.5 ? "#a8d8ec" : "#8fd3bd");
  const word = () => (speed() ? "Have some wind" : relay.closed() ? "Heating up" : "Just right");
  const Step = (p: { x: number; by: number; sign: string }) => (
    <Focusable class="absolute top-[178] w-[48] h-[48] rounded-full bg-[#1d1b16] active:bg-[#4a4539] items-center justify-center" style={{ insetL: p.x }} onPress={() => setTarget(Math.max(10, Math.min(35, target() + p.by)))}>
      <Text class="text-2xl font-bold text-[#fff8e8]">{p.sign}</Text>
    </Focusable>
  );
  return (
    <View class="w-full h-full transition-colors duration-500" style={{ bgColor: ground() }}>
      <Text class="absolute left-[18] top-[16] text-base font-bold text-[#1d1b16]">{word()}</Text>
      <Text class="absolute left-[14] top-[42] text-[72px] font-display-bold text-[#1d1b16]">{env.online() ? env.temperature().toFixed(1) : "--"}</Text>
      <Text class="absolute left-[18] top-[126] text-sm font-bold text-[#1d1b16]">{`${Math.round(env.humidity())}% damp`}</Text>

      <View class="absolute left-[212] top-[46] w-[92] h-[92] rounded-full bg-[#1d1b16]">
        <View class="absolute left-[4] top-[4] w-[84] h-[84]" style={{ rotate: turn() }}>
          <For each={[0, 72, 144, 216, 288]}>{(a) => (
            <View class="absolute left-[0] top-[0] w-[84] h-[84]" style={{ rotate: a }}><View class="absolute left-[30] top-[4] w-[24] h-[34] rounded-[12] bg-[#fff8e8]" /></View>
          )}</For>
        </View>
        <View class="absolute left-[36] top-[36] w-[20] h-[20] rounded-full bg-[#ffc933]" />
      </View>
      <Text class="absolute left-[212] top-[144] w-[92] text-center text-sm font-bold text-[#1d1b16]">{speed() ? `${Math.round(speed() * 100)}%` : "off"}</Text>

      <Step x={18} by={-1} sign="-" />
      <Text class="absolute left-[72] top-[180] w-[72] text-center text-[28px] font-display-bold text-[#1d1b16]">{`${target()}°`}</Text>
      <Text class="absolute left-[72] top-[211] w-[72] text-center text-2xs font-bold text-[#1d1b16]">wanted</Text>
      <Step x={150} by={1} sign="+" />
    </View>
  );
}
