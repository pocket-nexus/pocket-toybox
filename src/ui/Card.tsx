// The card at the right of the room: what is in your hand, its knobs, and what it can do.
import { createEffect, createSignal, For, on, Show } from "solid-js";
import { GROUPS, product, FLASHABLE } from "../catalog/products.ts";
import { parts, pathOf } from "../core/gadget.ts";
import * as toy from "../app/toybox.ts";
import { state } from "../app/toybox.ts";
import { Knobs, Methods, Values } from "./Controls.tsx";
import { thumb } from "./thumbs.ts";
import { stateWord } from "./Live.tsx";

export async function share(gid: string) { const g = toy.gadget(gid); if (!g) return; const url = `${location.origin}${location.pathname}#g=${await toy.pack(g)}`; try { await navigator.clipboard.writeText(url); toy.toast("Link copied. It holds the wiring and the code"); } catch { location.hash = url.split("#")[1]!; toy.toast("The link is in the address bar"); } }
const usage = (name: string, about: { state: Record<string, string>; methods: Record<string, string[]> } | undefined) => { const m = Object.entries(about?.methods ?? {})[0], s = Object.keys(about?.state ?? {}).find((k) => k !== "online"); return m ? `${name}.${m[0]}(${m[1].map((a) => (a.endsWith(":bool") ? "true" : a.endsWith(":string") ? '"Hi"' : "1")).join(", ")})` : s ? `${name}.${s}()` : name; };

export function Card(p: { back(): void }) {
  const s = () => state.selected, gid = () => { const x = s(); return x && x.kind !== "loose" ? x.gadget : undefined; }, g = () => (gid() ? toy.gadget(gid()!) : undefined);
  const id = () => { const x = s(); return !x ? undefined : x.kind === "loose" ? state.loose.find((l) => l.id === x.id)?.product : x.kind === "board" ? g()?.host : parts(g() ?? { rig: {} }).find((q) => q.id === x.part)?.product; }, pr = () => (id() ? product(id()!) : undefined), partId = () => { const x = s(); return x?.kind === "part" ? x.part : undefined; };
  const [more, setMore] = createSignal(false); createEffect(on(() => `${gid()}${partId()}`, () => setMore(false)));
  return (
    <Show when={pr()}>
      <aside class="card" aria-label={pr()!.name}>
        <button class="card-x" aria-label="Close the card" onClick={() => toy.select(undefined)}>×</button>
        <header><div class="card-pic"><Show when={thumb(id()!)()}>{(u) => <img src={u()} alt="" />}</Show></div><div><h2>{pr()!.name}</h2><p>{pr()!.line}</p></div></header>
        <Show when={s()?.kind === "part" && g()}>
          <p class="plugged">Port {pathOf(g()!.rig, partId()!)} of {product(g()!.host).name}</p>
          <Show when={state.runs[gid()!]?.states[partId()!]?.online === false && state.runs[gid()!]?.state === "running"}><p class="offline">The driver is looking for it</p></Show>
          <Knobs gadget={gid()!} part={partId()!} product={id()!} />
          <Values gadget={gid()!} part={partId()!} />
          <Methods gadget={gid()!} part={partId()!} product={id()!} />
          <p class="usage">In your code: <code>{usage(partId()!, state.runs[gid()!]?.about[partId()!])}</code></p>
          <div class="card-row"><button onClick={() => toy.pullOut(gid()!, partId()!)}>Unplug</button><button onClick={p.back}>Back to the shelf</button></div>
        </Show>
        <Show when={s()?.kind === "loose"}><p class="hint">Drag it close to a socket and let go. Or let it find one itself.</p><div class="card-row"><button class="main" onClick={() => { const x = s(); if (x?.kind !== "loose" || !toy.active()) { toy.toast("Pick a board from the shelf first", "no"); return; } const l = state.loose.find((q) => q.id === x.id)!, at = [...l.at] as [number, number, number], lid = x.id; if (toy.plugIn(state.active, l.product, undefined, at)) toy.removeLoose(lid); }}>Plug it in</button><button onClick={p.back}>Back to the shelf</button></div></Show>
        <Show when={s()?.kind === "board" && g()}>
          <input class="title" aria-label="Name of this gadget" value={g()!.title} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => toy.rename(gid()!, e.currentTarget.value)} />
          <p class="run-line" classList={{ bad: state.runs[gid()!]?.state === "failed" }}><i />{stateWord(gid()!)}<Show when={state.runs[gid()!]?.state === "failed"}>: {state.runs[gid()!]?.error}</Show></p>
          <Keys gadget={gid()!} />
          <ul class="ports"><For each={product(g()!.host).host!.ports}>{(q) => <li><b>{q.kind === "pins" ? "Pins" : `Port ${q.name}`}</b><span>{g()!.rig[q.name] ? product(g()!.rig[q.name]!.product).name.replace("Unit ", "") : "Free"}</span></li>}</For></ul>
          <div class="card-row"><button class="main" onClick={() => toy.setMode("bench")}>Open its code</button><Show when={(FLASHABLE as readonly string[]).includes(g()!.host)}><button onClick={() => toy.setState("panel", "flash")}>Put it on a real one</button></Show></div>
          <div class="card-row"><button onClick={() => void share(gid()!)}>Copy a link</button><Show when={g()!.base}><button onClick={() => toy.setBase(gid()!, undefined)}>Take the base off</button></Show><button onClick={p.back}>Back to the shelf</button></div>
        </Show>
        <button class="link" onClick={() => setMore(!more())}>{more() ? "Less" : "Facts"}</button>
        <Show when={more()}><dl class="facts"><dt>SKU</dt><dd>{pr()!.sku}</dd><dt>Kind</dt><dd>{GROUPS.find((x) => x.id === pr()!.group)!.name}</dd><Show when={pr()!.host}>{(h) => <><dt>Chip</dt><dd>{h().chip}{h().psram ? `, ${h().psram} MB PSRAM` : ", no PSRAM"}</dd><Show when={h().screen.width > 1}><dt>Screen</dt><dd>{h().screen.width * h().screen.density} × {h().screen.height * h().screen.density}</dd></Show><dt>Real board</dt><dd>{(FLASHABLE as readonly string[]).includes(id()!) ? "Takes the app from this page over USB" : h().psram ? "Simulated here. No runtime for it yet" : "Simulated here. Without PSRAM it cannot hold the JavaScript engine"}</dd></>}</Show><Show when={pr()!.unit}>{(u) => <><dt>Talks</dt><dd>{u().signal === "i2c" ? "I²C" : u().signal === "none" ? "Joins wires" : u().signal === "adc" ? "A voltage" : u().signal === "pwm" ? "PWM" : "On and off"}</dd></>}</Show><dt>Docs</dt><dd><a href={pr()!.docs} target="_blank" rel="noreferrer">docs.m5stack.com</a></dd></dl></Show>
      </aside>
    </Show>
  );
}
export function Keys(p: { gadget: string }) {
  const h = () => product(toy.gadget(p.gadget)?.host ?? "tab5").host!;
  return <Show when={h().keys.length || h().dial}><div class="keys"><For each={h().keys}>{(k) => <button onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); toy.run(p.gadget)?.press(k.bit, true); }} onPointerUp={() => toy.run(p.gadget)?.press(k.bit, false)} onPointerCancel={() => toy.run(p.gadget)?.press(k.bit, false)} onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.stopPropagation(); if (!e.repeat) toy.run(p.gadget)?.press(k.bit, true); } }} onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") toy.run(p.gadget)?.press(k.bit, false); }}>{k.label}</button>}</For><Show when={h().dial}><button aria-label="Turn left" onClick={() => toy.run(p.gadget)?.turnWheel(0x10)}>↺</button><button aria-label="Turn right" onClick={() => toy.run(p.gadget)?.turnWheel(0x40)}>↻</button></Show></div></Show>;
}
