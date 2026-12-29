import { createEffect, createSignal, For, Show } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import { BTN } from "@pocketjs/framework/input";
import { onButtonPress, onFrame } from "@pocketjs/framework/solid/lifecycle";
import { stick } from "./rig";

const CELL = 15, W = 9, H = 14;
type Dot = { x: number; y: number };

export default function App() {
  const start = (): Dot[] => [{ x: 4, y: 7 }, { x: 4, y: 8 }, { x: 4, y: 9 }];
  const [snake, setSnake] = createSignal(start()), [fruit, setFruit] = createSignal<Dot>({ x: 4, y: 3 }), [over, setOver] = createSignal(false), [best, setBest] = createSignal(0);
  let dir: Dot = { x: 0, y: -1 }, next = dir, frame = 0, seed = 7;
  const random = (n: number) => { seed = (seed * 1103515245 + 12345 + frame) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const again = () => { if (!over()) return; setSnake(start()); dir = next = { x: 0, y: -1 }; setOver(false); };
  onButtonPress(BTN.CIRCLE, again); stick.on("press", again);
  createEffect(() => {
    const x = stick.x(), y = stick.y(); if (Math.hypot(x, y) < 0.5) return;
    const to = Math.abs(x) > Math.abs(y) ? { x: Math.sign(x), y: 0 } : { x: 0, y: -Math.sign(y) }; if (to.x !== -dir.x || to.y !== -dir.y) next = to;
  });
  createEffect(() => void stick.light(over() ? 0xff2a10 : 0x18c060));
  onFrame(() => {
    if (++frame % Math.max(7, 16 - Math.floor(snake().length / 3)) || over() || !stick.online()) return;
    dir = next; const head = { x: (snake()[0].x + dir.x + W) % W, y: (snake()[0].y + dir.y + H) % H }, ate = head.x === fruit().x && head.y === fruit().y, body = ate ? snake() : snake().slice(0, -1);
    if (body.some((d) => d.x === head.x && d.y === head.y)) { setBest(Math.max(best(), snake().length - 3)); setOver(true); return; }
    setSnake([head, ...body]);
    if (ate) { let f: Dot; do f = { x: random(W), y: random(H) }; while (snake().some((d) => d.x === f.x && d.y === f.y)); setFruit(f); }
  });
  return (
    <View class="w-full h-full bg-[#1d1b16]">
      <Text class="absolute left-[8] top-[7] text-sm font-bold text-[#ffc933]">{`${snake().length - 3}`}</Text>
      <Text class="absolute left-[60] top-[8] w-[67] text-right text-xs text-[#b5ab94]">{`best ${best()}`}</Text>
      <View class="absolute left-0 top-[30] w-[135] h-[210] bg-[#24443a]">
        <View class="absolute w-[13] h-[13] rounded-full bg-[#ff6b4a]" style={{ insetL: fruit().x * CELL + 1, insetT: fruit().y * CELL + 1 }} />
        <For each={snake()}>{(d, i) => <View class="absolute w-[14] h-[14] rounded-[4]" style={{ insetL: d.x * CELL, insetT: d.y * CELL, bgColor: i() === 0 ? "#fff8e8" : i() % 2 ? "#8fd3bd" : "#6fc0a6" }} />}</For>
        <Show when={over() || !stick.online()}>
          <View class="absolute left-[8] top-[70] w-[119] h-[66] rounded-xl bg-[#ffc933]">
            <Text class="absolute left-0 top-[12] w-[119] text-center text-base font-bold text-[#1d1b16]">{over() ? "Ouch" : "No joystick"}</Text>
            <Text class="absolute left-0 top-[36] w-[119] text-center text-xs text-[#1d1b16]">{over() ? "Push it to go again" : "Plug it back in"}</Text>
          </View>
        </Show>
      </View>
    </View>
  );
}
