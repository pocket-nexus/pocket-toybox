import { createSignal, For } from "solid-js";
import { View } from "@pocketjs/framework/solid/components";
import { onFrame } from "@pocketjs/framework/solid/lifecycle";
import { pir } from "./rig";

// Every letter is a light of the ATOM Matrix.
const ALARM = ["..#..", "..#..", "..#..", ".....", "..#.."];
const DUCK = [".##..", "###..", ".####", ".###.", "....."];
const PATROL = [[1, 0], [2, 0], [3, 0], [4, 1], [4, 2], [4, 3], [3, 4], [2, 4], [1, 4], [0, 3], [0, 2], [0, 1]];

export default function App() {
  const [t, setT] = createSignal(0);
  let alarm = 0;
  onFrame(() => { setT(t() + 1); alarm = pir.motion() ? 90 : Math.max(0, alarm - 1); });
  const light = (x: number, y: number) => {
    if (alarm) { const duck = Math.floor(t() / 24) % 2 === 1; return (duck ? DUCK : ALARM)[y][x] === "#" ? (duck ? (x === 0 ? "#ff5a10" : "#ffc020") : "#ff2010") : "#000000"; }
    const at = Math.floor(t() / 7) % PATROL.length, back = (n: number) => PATROL[(at - n + PATROL.length) % PATROL.length];
    return ["#20e0a0", "#108060", "#084030"][[0, 1, 2].findIndex((n) => back(n)[0] === x && back(n)[1] === y)] ?? "#000000";
  };
  return (
    <View class="w-full h-full bg-black">
      <For each={Array.from({ length: 25 }, (_, i) => i)}>{(i) => <View class="absolute w-[1] h-[1]" style={{ insetL: i % 5, insetT: Math.floor(i / 5), bgColor: light(i % 5, Math.floor(i / 5)) }} />}</For>
    </View>
  );
}
