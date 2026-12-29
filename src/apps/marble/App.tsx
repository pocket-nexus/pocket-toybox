import { createSignal, For } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import { onFrame } from "@pocketjs/framework/solid/lifecycle";
import { imu } from "./rig";

const W = 640, H = 360, R = 17, WALL = 14;
/** x, y, width, height */
const WALLS = [[150, 0, 14, 210], [320, 150, 14, 210], [470, 0, 14, 220], [164, 280, 80, 14], [404, 206, 66, 14]];
const STARS = [[80, 80], [240, 90], [240, 330], [400, 70], [400, 300], [560, 80], [560, 300], [80, 300]];

/** The board in your hand is the tray under the marble. */
export default function App() {
  const [ball, setBall] = createSignal({ x: 60, y: 180 }), [star, setStar] = createSignal(0), [score, setScore] = createSignal(0), [pop, setPop] = createSignal(0);
  let vx = 0, vy = 0;
  onFrame(() => {
    const g = 0.42, slope = (deg: number) => Math.sin((Math.max(-60, Math.min(60, deg)) * Math.PI) / 180);
    if (imu.online()) { vx += slope(imu.roll()) * g; vy += slope(imu.pitch()) * g; }
    vx *= 0.988; vy *= 0.988;
    let { x, y } = ball(); x += vx; y += vy;
    if (x < WALL + R) { x = WALL + R; vx = -vx * 0.45; } if (x > W - WALL - R) { x = W - WALL - R; vx = -vx * 0.45; }
    if (y < WALL + R) { y = WALL + R; vy = -vy * 0.45; } if (y > H - WALL - R) { y = H - WALL - R; vy = -vy * 0.45; }
    for (const [wx, wy, ww, wh] of WALLS) {
      const nx = Math.max(wx, Math.min(x, wx + ww)), ny = Math.max(wy, Math.min(y, wy + wh)), dx = x - nx, dy = y - ny, d = Math.hypot(dx, dy);
      if (d >= R || d === 0) continue;
      const ux = dx / d, uy = dy / d, into = vx * ux + vy * uy; x = nx + ux * R; y = ny + uy * R; if (into < 0) { vx -= 1.45 * into * ux; vy -= 1.45 * into * uy; }
    }
    if (Math.abs(vx) + Math.abs(vy) > 0.02) setBall({ x, y });
    const [sx, sy] = STARS[star() % STARS.length]; if (Math.hypot(x - sx, y - sy) < R + 15) { setScore(score() + 1); setPop(18); setStar((star() * 3 + 1 + score()) % STARS.length); }
    if (pop()) setPop(pop() - 1);
  });
  const at = () => STARS[star() % STARS.length];
  return (
    <View class="w-full h-full bg-[#2f7d68]">
      <For each={Array.from({ length: 9 }, (_, i) => i)}>{(i) => <View class="absolute top-0 w-[2] h-[360] bg-[#3a8c76]" style={{ insetL: 64 + i * 64 }} />}</For>
      <Text class="absolute left-0 top-[122] w-[640] text-center text-[96px] font-display-bold" style={{ textColor: pop() ? "#ffc933" : "#418f7a" }}>{`${score()}`}</Text>
      <View class="absolute left-0 top-0 w-[640] h-[14] bg-[#1d1b16]" /><View class="absolute left-0 top-[346] w-[640] h-[14] bg-[#1d1b16]" /><View class="absolute left-0 top-0 w-[14] h-[360] bg-[#1d1b16]" /><View class="absolute left-[626] top-0 w-[14] h-[360] bg-[#1d1b16]" />
      <For each={WALLS}>{([x, y, w, h]) => <View class="absolute rounded-[4] bg-[#1d1b16]" style={{ insetL: x, insetT: y, width: w, height: h }} />}</For>
      <View class="absolute w-[30] h-[30] rounded-full bg-[#ffc933]" style={{ insetL: at()[0] - 15, insetT: at()[1] - 15 }}><View class="absolute left-[8] top-[8] w-[14] h-[14] rounded-full bg-[#2f7d68]" /></View>
      <View class="absolute w-[36] h-[36] rounded-full bg-[#1a5546]" style={{ translateX: ball().x - 15, translateY: ball().y - 13 }} />
      <View class="absolute w-[34] h-[34] rounded-full bg-[#ff6b4a]" style={{ translateX: ball().x - R, translateY: ball().y - R }}><View class="absolute left-[8] top-[6] w-[10] h-[8] rounded-[4] bg-[#ffd3c4]" /></View>
    </View>
  );
}
