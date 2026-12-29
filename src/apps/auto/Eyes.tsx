import { createSignal } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import { onFrame } from "@pocketjs/framework/solid/lifecycle";
import { board } from "./board";

/** A board with nothing plugged in looks round and waits. */
export function Eyes() {
  const paper = board.screen === "eink", [t, setT] = createSignal(0);
  onFrame(() => { if (!paper || t() === 0) setT(t() + 1); });
  const size = Math.min(board.width, board.height) * 0.26, blink = () => { const f = t() % 210; return f > 200 ? Math.abs(f - 205) / 5 : 1; };
  const look = () => [0, 0, 1, 1, 0, -1, -1, 0][Math.floor(t() / 70) % 8];
  const [x, setX] = createSignal(0);
  onFrame(() => { if (!paper) setX(x() + (look() * size * 0.3 - x()) * 0.14); });
  const ground = paper ? "#ffffff" : "#1d1b16", ink = paper ? "#000000" : "#ffc933", middle = board.height * 0.42;
  const Eye = (p: { side: number }) => (
    <View class="absolute" style={{ insetL: board.width / 2 + p.side * size * 0.78 - size / 2 + x(), insetT: middle - (size * blink()) / 2, width: size, height: Math.max(3, size * blink()), bgColor: ink, radius: Math.max(1.5, (size * blink()) / 2) }}>
      <View class="absolute" style={{ insetL: size * 0.2, insetT: size * 0.18 * blink(), width: size * 0.26, height: size * 0.26 * blink(), bgColor: ground, radius: size * 0.13 * blink() }} />
    </View>
  );
  return (
    <View class="w-full h-full" style={{ bgColor: ground }}>
      <Eye side={-1} /><Eye side={1} />
      <Text class={board.width >= 400 ? "absolute left-0 text-center text-2xl font-bold" : "absolute left-0 text-center text-xs font-bold"} style={{ insetT: board.height * 0.78, width: board.width, textColor: paper ? "#000000" : "#fff8e8" }}>Plug something in</Text>
    </View>
  );
}

/** The same on 25 lights. */
export function Smiley() {
  const [t, setT] = createSignal(0);
  onFrame(() => setT(t() + 1));
  const dot = (x: number, y: number, on: () => boolean) => <View class="absolute w-[1] h-[1]" style={{ insetL: x, insetT: y, bgColor: on() ? "#ffc933" : "#000000" }} />;
  const open = () => t() % 180 < 168, yes = () => true;
  return <View class="w-full h-full bg-black">{dot(1, 1, open)}{dot(3, 1, open)}{dot(0, 3, yes)}{dot(1, 4, yes)}{dot(2, 4, yes)}{dot(3, 4, yes)}{dot(4, 3, yes)}</View>;
}
