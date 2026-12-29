import { createSignal, For, Show } from "solid-js";
import { Focusable, Text, View } from "@pocketjs/framework/solid/components";
import { BTN } from "@pocketjs/framework/input";
import { onButtonPress } from "@pocketjs/framework/solid/lifecycle";
import { board } from "./board";
import { faces, type Face } from "./faces";
import { follow, leader } from "./follow";
import { Eyes, Smiley } from "./Eyes";

const PAPER = board.screen === "eink";
const GROUND = PAPER ? "#ffffff" : "#1d1b16", CARD = PAPER ? "#eeeeee" : "#2d2a23", INK = PAPER ? "#000000" : "#fff8e8", QUIET = PAPER ? "#555555" : "#b5ab94";
const COLORS = PAPER ? ["#000000"] : ["#ffc933", "#ff8a63", "#8fd3bd", "#f4a9b4", "#8cc3e8"];
const WIDE = board.width >= 600;
const color = (i: number) => COLORS[i % COLORS.length];

/** A bar that fills with the value. */
function Bar(p: { level: number; color: string; width: number }) {
  return (
    <View class="h-[6] rounded-[3] overflow-hidden" style={{ width: p.width, bgColor: PAPER ? "#cccccc" : "#4a4539" }}>
      <View class="h-[6] rounded-[3]" style={{ width: Math.max(0, Math.min(1, p.level)) * p.width, bgColor: p.color }} />
    </View>
  );
}

/** Many parts at once. A tap does what the part can do. */
function Cards() {
  const columns = WIDE ? 3 : board.width > board.height ? 2 : 1, gap = 8;
  const width = () => (board.width - gap * (columns + 1)) / columns, rows = () => Math.ceil(faces.length / columns);
  const height = () => Math.min(150, (board.height - 30 - gap * (rows() + 1)) / Math.max(1, rows()));
  return (
    <View class="w-full h-full" style={{ bgColor: GROUND }}>
      <Text class="absolute left-[10] top-[9] text-sm font-bold" style={{ textColor: INK }}>{board.name}</Text>
      <For each={faces}>{(f, i) => (
        <Focusable class="absolute rounded-xl active:opacity-70" onPress={() => f.act?.()} style={{
          insetL: gap + (i() % columns) * (width() + gap), insetT: 30 + gap + Math.floor(i() / columns) * (height() + gap), width: width(), height: height(), bgColor: CARD,
        }}>
          <View class="absolute left-[10] top-[9] w-[8] h-[8] rounded-full" style={{ bgColor: f.online() ? color(i()) : "#7a7264" }} />
          <Text class="absolute left-[24] top-[5] text-xs font-bold" style={{ textColor: QUIET }}>{f.title}</Text>
          <Text class={WIDE && height() > 90 ? "absolute left-[10] top-[26] text-4xl font-bold" : height() < 58 ? "absolute left-[10] top-[20] text-lg font-bold" : "absolute left-[10] top-[23] text-2xl font-bold"} style={{ textColor: f.online() ? color(i()) : "#7a7264" }}>
            {f.online() ? f.big() : "Unplugged"}
          </Text>
          <Show when={height() >= 72}><Text class={WIDE ? "absolute left-[10] top-[74] text-sm" : "absolute left-[10] top-[52] text-xs"} style={{ textColor: QUIET }}>{f.small()}</Text></Show>
          <Show when={f.level && height() >= 56}><View class="absolute left-[10]" style={{ insetT: height() - 14 }}><Bar level={f.level!()} color={color(i())} width={width() - 20} /></View></Show>
        </Focusable>
      )}</For>
    </View>
  );
}

/** One part at a time, for small and for round screens. */
function Pages() {
  const [at, setAt] = createSignal(0), f = (): Face => faces[at() % faces.length];
  const big = board.width >= 400, next = (by: number) => setAt((at() + by + faces.length) % faces.length);
  onButtonPress(BTN.CROSS, () => next(1)); onButtonPress(BTN.DOWN, () => next(1)); onButtonPress(BTN.UP, () => next(-1)); onButtonPress(BTN.RIGHT, () => next(1)); onButtonPress(BTN.LEFT, () => next(-1));
  // With a single key it does both: what the part can do, or else the next one.
  onButtonPress(BTN.CIRCLE, () => { if (f().act && (board.keys.length !== 1 || faces.length === 1)) f().act!(); else next(1); });
  const ring = () => Math.min(board.width, board.height) - (big ? 40 : 10), middle = () => board.height / 2;
  return (
    <Focusable class="w-full h-full" onPress={() => next(1)} style={{ bgColor: GROUND }}>
      <Show when={board.round}>
        <View class="absolute arc-start-[-130] arc-sweep-[260]" style={{ insetL: (board.width - ring()) / 2, insetT: (board.height - ring()) / 2, width: ring(), height: ring(), arcWidth: big ? 14 : 8, bgColor: "#3a362d" }} />
        <View class="absolute arc-start-[-130] arc-sweep-[10]" style={{ insetL: (board.width - ring()) / 2, insetT: (board.height - ring()) / 2, width: ring(), height: ring(), arcWidth: big ? 14 : 8, arcSweep: 260 * Math.max(0.01, Math.min(1, f().level?.() ?? 0)), bgColor: color(at()) }} />
      </Show>
      <Text class="absolute left-0 text-center text-sm font-bold" style={{ insetT: middle() - (big ? 84 : 46), width: board.width, textColor: QUIET }}>{f().title}</Text>
      <Text class={big ? "absolute left-0 text-center text-[56px] font-display-bold" : "absolute left-0 text-center text-[28px] font-display-bold"} style={{ insetT: middle() - (big ? 46 : 22), width: board.width, textColor: f().online() ? color(at()) : "#7a7264" }}>
        {f().online() ? f().big() : "Unplugged"}
      </Text>
      <Text class="absolute left-0 text-center text-xs" style={{ insetT: middle() + (big ? 36 : 18), width: board.width, textColor: QUIET }}>{f().small()}</Text>
      <Show when={!board.round && f().level}><View class="absolute" style={{ insetL: 14, insetT: board.height - 30 }}><Bar level={f().level!()} color={color(at())} width={board.width - 28} /></View></Show>
      <View class="absolute left-0 flex-row justify-center gap-[5]" style={{ insetT: board.height - (big ? 70 : 14), width: board.width }}>
        <For each={faces}>{(_, i) => <View class="w-[6] h-[6] rounded-full" style={{ bgColor: i() === at() % faces.length ? INK : PAPER ? "#bbbbbb" : "#4a4539" }} />}</For>
      </View>
    </Focusable>
  );
}

/** One light: it goes from mint to coral with the part that moved last. */
function Lamp() {
  const mix = (a: number, b: number) => Math.round(a + (b - a) * leader.level());
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return <View class="w-full h-full" style={{ bgColor: faces.length ? `#${hex(mix(20, 255))}${hex(mix(200, 70))}${hex(mix(140, 20))}` : "#ffb020" }} />;
}
/** Five by five lights: a level. */
function Dots() {
  return (
    <View class="w-full h-full bg-black">
      <For each={[0, 1, 2, 3, 4]}>{(row) => (
        <View class="absolute left-0 h-[1] w-[5]" style={{ insetT: 4 - row, bgColor: leader.level() * 5 > row + 0.01 ? ["#14c88c", "#7bd13a", "#ffc933", "#ff8a2a", "#ff4a28"][row] : "#0a0a0a" }} />
      )}</For>
    </View>
  );
}

export default function App() {
  follow();
  if (board.screen === "led" || board.screen === "none") return <Lamp />;
  if (board.screen === "matrix") return faces.length ? <Dots /> : <Smiley />;
  if (!faces.length) return <Eyes />;
  return board.round || Math.min(board.width, board.height) < 200 ? <Pages /> : <Cards />;
}
