// A board as a flat picture at true scale, with its live screen in it: the bench's board, and small previews.
import { For, onCleanup, onMount, Show } from "solid-js";
import { product } from "../catalog/products.ts";
import { boxOf, makeModel } from "../room/models.ts";
import { SPOTS, WHEEL } from "../catalog/shapes.ts";
import * as toy from "../app/toybox.ts";
import { state } from "../app/toybox.ts";
import { sound } from "../app/sound.ts";
import { BIT } from "../catalog/products.ts";
import { thumb } from "./thumbs.ts";

/** Draws a picture into a canvas whenever it changes. */
export function Glass(p: { of: () => { width: number; height: number; rgba: Uint8Array; version: number } | undefined; class?: string; style?: string; turned?: boolean; ref?: (c: HTMLCanvasElement) => void }) {
  let c!: HTMLCanvasElement; let seen = -1, image: ImageData | undefined, raf = 0;
  const draw = () => { raf = requestAnimationFrame(draw); const s = p.of(); if (!s) { if (seen !== -1) { c.getContext("2d")!.clearRect(0, 0, c.width, c.height); seen = -1; } return; } if (s.version === seen) return; seen = s.version; if (c.width !== s.width || c.height !== s.height || !image) { c.width = s.width; c.height = s.height; image = new ImageData(s.width, s.height); } image.data.set(s.rgba); c.getContext("2d")!.putImageData(image, 0, 0); };
  onMount(() => { p.ref?.(c); draw(); }); onCleanup(() => cancelAnimationFrame(raf));
  return <canvas ref={c} class={p.class} style={p.style} />;
}
export function LiveBoard(p: { gadget: string; maxWidth: number; maxHeight: number }) {
  const g = () => toy.gadget(p.gadget)!, id = () => g().host, h = () => product(id()).host!, box = () => boxOf(id()), scale = () => Math.min(p.maxWidth / (box()[3] - box()[0]), p.maxHeight / (box()[4] - box()[1]), 9), model = () => makeModel(id());
  const px = (x: number, y: number, w: number, hh: number) => { const b = box(), k = scale(); return `left:${(x - w / 2 - b[0]) * k}px;top:${(b[4] - y - hh / 2) * k}px;width:${w * k}px;height:${hh * k}px`; };
  const key = (bit: number) => ({ onPointerDown: (e: PointerEvent) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); toy.run(p.gadget)?.press(bit, true); sound("key"); }, onPointerUp: () => toy.run(p.gadget)?.press(bit, false), onPointerCancel: () => toy.run(p.gadget)?.press(bit, false) });
  const touch = (phase: "down" | "move" | "up" | "cancel") => (e: PointerEvent) => { const el = e.currentTarget as HTMLElement; if (phase === "down") el.setPointerCapture(e.pointerId); const r = el.getBoundingClientRect(); toy.run(p.gadget)?.touch(1, phase, ((e.clientX - r.left) / r.width) * h().screen.width, ((e.clientY - r.top) / r.height) * h().screen.height); };
  const s = () => model().screen, kind = () => h().screen.kind; let rest = 0; const wheel = (e: WheelEvent) => { if (!h().dial) return; e.preventDefault(); rest += e.deltaY; if (Math.abs(rest) > 30) { toy.run(p.gadget)?.turnWheel(rest > 0 ? BIT.down : BIT.up); rest = 0; sound("key"); } };
  const pic = () => toy.pictures.get(p.gadget);
  return (
    <div class="live" style={{ width: `${(box()[3] - box()[0]) * scale()}px`, height: `${(box()[4] - box()[1]) * scale()}px` }} onWheel={wheel}>
      <Show when={thumb(id(), true, 6)()}>{(u) => <img src={u()} alt="" draggable={false} />}</Show>
      <Show when={s() && kind() !== "matrix"}><div class="live-screen" classList={{ round: !!s()!.round, eink: kind() === "eink", touch: h().touch }} style={px(s()!.x, s()!.y, s()!.w, s()!.h)} onPointerDown={h().touch ? touch("down") : h().keys[0] ? key(h().keys[0]!.bit).onPointerDown : undefined} onPointerMove={h().touch ? touch("move") : undefined} onPointerUp={h().touch ? touch("up") : h().keys[0] ? key(h().keys[0]!.bit).onPointerUp : undefined}><Glass of={pic} /></div></Show>
      <Show when={kind() === "matrix"}><div class="live-matrix" style={px(0, 0, 15.4, 15.4)}><Glass of={pic} /></div></Show>
      <Show when={kind() === "led" || kind() === "none"}><div class="live-led" style={px(0, 0, 9, 9)}><Glass of={pic} /></div></Show>
      <For each={SPOTS[id()] ?? []}>{(spot) => { const k = h().keys.find((x) => x.id === spot.key), m = spot.mesh ? model().live[spot.mesh] : undefined, bb = () => { if (!m) return spot.at ? px(spot.at[0], spot.at[1], Math.max(5, spot.size![0]), Math.max(5, spot.size![1])) : ""; const b = m.geometry.boundingBox!, q = m.scale.x * 10; return px(((b.min.x + b.max.x) / 2) * q, ((b.min.y + b.max.y) / 2) * q, (b.max.x - b.min.x) * q, (b.max.y - b.min.y) * q); }; return <Show when={k && !(s() && !h().touch && spot.size?.[0] === 20)}><button class="live-key" aria-label={k!.label} style={bb()} {...key(k!.bit)} /></Show>; }}</For>
      <Show when={WHEEL[id()]}><span class="live-note">Scroll to turn</span></Show>
    </div>
  );
}
export const stateWord = (gid: string) => { const r = state.runs[gid]; return !r ? "" : r.state === "building" ? "Starting" : r.state === "failed" ? (r.diagnostics.length && toy.run(gid)?.state === "running" ? "Not compiled yet, the last app goes on" : "Stopped") : "Running"; };
