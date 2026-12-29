// The knobs of a part, for hands on a mouse or a finger. The room's card and the bench use the same ones.
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { product } from "../catalog/products.ts";
import { PARTS } from "../sim/index.ts";
import type { Control, Value } from "../sim/contract.ts";
import { sound } from "../app/sound.ts";
import * as toy from "../app/toybox.ts";
import { state } from "../app/toybox.ts";

const drag = (f: (x: number, y: number, e: PointerEvent) => void, end?: () => void) => (e: PointerEvent) => { const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect(), to = (m: PointerEvent) => f((m.clientX - r.left) / r.width, (m.clientY - r.top) / r.height, m); e.preventDefault(); el.setPointerCapture(e.pointerId); to(e); const up = () => { el.removeEventListener("pointermove", to); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); end?.(); }; el.addEventListener("pointermove", to); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up); };
const PAPERS: [string, number[]][] = [["Coral", [255, 107, 74]], ["Yellow", [255, 207, 46]], ["Mint", [96, 200, 160]], ["Blue", [60, 120, 200]], ["White", [250, 248, 240]], ["Black", [30, 28, 24]]];

export function Knob(p: { gadget: string; part: string; control: Control }) {
  const c = p.control, value = () => toy.worldOf(p.gadget, p.part, c.id) ?? c.initial, set = (v: Value) => toy.setWorld(p.gadget, p.part, c.id, v), clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  const min = c.min ?? 0, max = c.max ?? 1, step = c.step ?? 0.01, long = max / Math.max(1, min) > 20 && min > 0;
  const part = () => { const v = value() as number; return long ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min); }, from = (x: number) => { const v = long ? min * (max / min) ** clamp(x, 0, 1) : min + clamp(x, 0, 1) * (max - min); return clamp(Math.round(v / step) * step, min, max); };
  const text = () => { const v = value() as number, d = step < 0.1 ? 2 : step < 1 ? 1 : 0; return max <= 1 && !c.unit ? `${Math.round(v * 100)}%` : `${v.toFixed(d)}${c.unit ? ` ${c.unit}` : ""}`; };
  const nudge = (e: KeyboardEvent) => { const by = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0; if (!by) return; e.preventDefault(); e.stopPropagation(); if (c.kind === "slider") set(from(part() + by * 0.04)); else if (c.kind === "dial") { set((value() as number) + by); sound("key"); } };
  return (
    <div class={`knob knob-${c.kind}`} data-control={c.id}>
      <Switch>
        <Match when={c.kind === "slider"}>
          <div class="knob-head"><span>{c.label}</span><b>{text()}</b></div>
          <div class="rail" role="slider" tabindex="0" aria-label={c.label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value() as number} aria-valuetext={text()} onKeyDown={nudge} onPointerDown={drag((x) => set(from(x)))}><i style={{ width: `${part() * 100}%` }} /><em style={{ left: `${part() * 100}%` }} /></div>
        </Match>
        <Match when={c.kind === "press"}><button class="push" classList={{ on: !!value() }} onPointerDown={drag(() => { if (!value()) { set(true); sound("key"); } }, () => set(false))} onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { set(true); sound("key"); } }} onKeyUp={() => set(false)}>{c.label}</button></Match>
        <Match when={c.kind === "toggle"}><button class="switch" role="switch" aria-checked={!!value()} classList={{ on: !!value() }} onClick={() => { set(!value()); sound("key"); }}><i /><span>{c.label}</span></button></Match>
        <Match when={c.kind === "dial"}>
          <div class="knob-head"><span>{c.label}</span><b>{value() as number}</b></div>
          {(() => { let last = 0, rest = 0, first = true; return <div class="thumbwheel" role="spinbutton" tabindex="0" aria-label={c.label} aria-valuenow={value() as number} onKeyDown={nudge} style={{ "background-position-x": `${(value() as number) * 13}px` }} onPointerDown={drag((_x, _y, e) => { if (first) { last = e.clientX; first = false; return; } rest += e.clientX - last; last = e.clientX; const n = Math.trunc(rest / 13); if (n) { rest -= n * 13; set((value() as number) + n); sound("key"); } }, () => { first = true; rest = 0; })} />; })()}
        </Match>
        <Match when={c.kind === "stick" || c.kind === "tilt"}>
          {(() => { const tilt = c.kind === "tilt", v = () => value() as readonly number[], k = tilt ? 60 : 1; return (
            <div class="pad-row"><div class="pad" classList={{ tilt }} role="group" aria-label={c.label} onPointerDown={drag((x, y) => { let a = (x - 0.5) * 2.4, b = (0.5 - y) * 2.4; const l = Math.max(1, Math.hypot(a, b)); a /= l; b /= l; set([Math.round(a * k * 100) / 100, Math.round((tilt ? -b : b) * k * 100) / 100]); }, () => { if (!tilt) set([0, 0]); })} onDblClick={() => set([0, 0])}><i style={{ left: `${50 + ((v()[0] ?? 0) / k) * 36}%`, top: `${50 - (((tilt ? -1 : 1) * (v()[1] ?? 0)) / k) * 36}%` }} /></div><div class="pad-text"><span>{c.label}</span><b>{tilt ? `${Math.round(v()[0]!)}° ${Math.round(v()[1]!)}°` : `${v()[0]!.toFixed(1)} ${v()[1]!.toFixed(1)}`}</b><Show when={tilt}><button class="link" onClick={() => set([0, 0])}>Lay it flat</button></Show></div></div>
          ); })()}
        </Match>
        <Match when={c.kind === "color"}>
          <div class="knob-head"><span>{c.label}</span></div>
          <div class="papers"><For each={PAPERS}>{([name, rgb]) => <button aria-label={name} title={name} classList={{ on: rgb.join() === (value() as readonly number[]).join() }} style={{ background: `rgb(${rgb.join()})` }} onClick={() => { set(rgb); sound("key"); }} />}</For><input type="color" aria-label="Any colour" value={`#${(value() as readonly number[]).map((x) => x.toString(16).padStart(2, "0")).join("")}`} onInput={(e) => { const n = parseInt(e.currentTarget.value.slice(1), 16); set([n >> 16, (n >> 8) & 255, n & 255]); }} /></div>
        </Match>
      </Switch>
    </div>
  );
}
export const Knobs = (p: { gadget: string; part: string; product: string }) => <Show when={PARTS[p.product]?.controls.length}><div class="knobs"><For each={PARTS[p.product]!.controls}>{(c) => <Knob gadget={p.gadget} part={p.part} control={c} />}</For></div></Show>;

const show = (k: string, v: unknown, unit = ""): string => (typeof v === "boolean" ? (v ? "yes" : "no") : typeof v === "string" ? `"${v}"` : Array.isArray(v) ? v.map((x) => Math.round(x * 10) / 10).join(" ") : /rgb/i.test(k) ? `#${(v as number).toString(16).padStart(6, "0")}` : `${Number.isInteger(v) ? v : (v as number).toFixed(Math.abs(v as number) >= 100 ? 1 : 2)}${unit}`);
/** What the driver says, as the app reads it: env.temperature() */
export function Values(p: { gadget: string; part: string }) {
  const s = () => state.runs[p.gadget]?.states[p.part], keys = createMemo(() => Object.keys(s() ?? {}).filter((k) => k !== "online"), undefined, { equals: (a, b) => a.join() === b.join() });
  return <div class="values"><For each={keys()}>{(k) => <div><code>.{k}()</code><b>{show(k, s()?.[k])}</b></div>}</For></div>;
}
const START: Record<string, string> = { "fan.set.speed": "0.7", "buzzer.tone.hz": "880", "ms": "200", "servos.turn.degrees": "120", "motor.drive.speed": "0.6", "roller.spin.rpm": "120", "roller.moveTo.degrees": "90", "roller.push.milliamps": "200", "rgb": "0xffc933", "ground": "0x1d1b16", "text": "Hello", "size": "2", "level": "200", "percent": "60", "width": "40", "height": "12", "value": "0.5" };
/** The driver's methods, to be tried without the app: relay.set(true) */
export function Methods(p: { gadget: string; part: string; product: string }) {
  const all = createMemo(() => Object.entries(state.runs[p.gadget]?.about[p.part]?.methods ?? {}));
  return <Show when={all().length}><div class="methods"><For each={all()}>{([name, args]) => {
    const list = args.map((a) => a.split(":") as [string, string]), base = product(p.product).unit?.name ?? "", [vals, setVals] = createSignal(list.map(([n, k]) => START[`${base}.${name}.${n}`] ?? START[n] ?? (k === "bool" ? "true" : "0")));
    const go = () => { toy.call(p.gadget, p.part, name, list.map(([, k], i) => (k === "bool" ? vals()[i] === "true" : k === "string" ? vals()[i]! : Number(vals()[i]) || 0))); sound("key"); if (list.length === 1 && list[0]![1] === "bool") setVals([vals()[0] === "true" ? "false" : "true"]); };
    return <div class="method"><code>.{name}(</code><For each={list}>{([n, k], i) => <><Show when={i()}><code>,</code></Show><Show when={k === "bool"} fallback={<input aria-label={n} title={n} value={vals()[i()]} style={{ width: `${Math.max(2, vals()[i()]!.length) + 1}ch` }} onInput={(e) => setVals((v) => v.map((x, j) => (j === i() ? e.currentTarget.value : x)))} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") go(); }} />}><button class="arg" title={n} onClick={() => setVals((v) => v.map((x, j) => (j === i() ? (x === "true" ? "false" : "true") : x)))}>{vals()[i()]}</button></Show></>}</For><code>)</code><button class="go" aria-label={`Call ${name}`} onClick={go}>Try</button></div>;
  }}</For></div></Show>;
}
