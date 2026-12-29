// The flat view: the same gadget on a strict grid. Every socket is a row, every part a card with its knobs and its driver's
// values, the code beside it, and below what the app says and what goes over the wires.
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { FLASHABLE, GROUPS, product, PRODUCTS } from "../catalog/products.ts";
import { refusal, sockets, type Place } from "../core/gadget.ts";
import type { RigPart } from "../sim/contract.ts";
import * as toy from "../app/toybox.ts";
import { state } from "../app/toybox.ts";
import { sound } from "../app/sound.ts";
import { Knobs, Methods, Values } from "../ui/Controls.tsx";
import { Keys, share } from "../ui/Card.tsx";
import { Glass, LiveBoard, stateWord } from "../ui/Live.tsx";
import { thumb } from "../ui/thumbs.ts";
import { Editor, setOpenFile } from "./Editor.tsx";

const [slot, setSlot] = createSignal<string | undefined>(), [carry, setCarry] = createSignal<{ id: string; x: number; y: number; over?: string } | undefined>();
export function Bench(p: { spot(id: string): Place; board(id: string): void }) {
  const g = () => toy.active(), [tab, setTab] = createSignal<"unit" | "board">("unit"), [find, setFind] = createSignal("");
  createEffect(() => { void state.active; setSlot(undefined); });
  const plug = (id: string, path?: string) => { if (!g()) return; const name = toy.plugIn(state.active, id, path, p.spot(id)); if (name) { setSlot(undefined); requestAnimationFrame(() => document.querySelector(`[data-part="${name}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" })); } };
  const list = createMemo(() => { const q = find().toLowerCase(); return PRODUCTS.filter((x) => (tab() === "unit" ? x.unit : x.host) && (!q || `${x.name} ${x.line} ${x.sku}`.toLowerCase().includes(q))); });
  const why = (id: string) => (slot() && g() && product(id).unit ? refusal(g()!, id, slot()!) : undefined);
  const lift = (id: string) => (e: PointerEvent) => { if (e.button) return; const x0 = e.clientX, y0 = e.clientY; let on = false; const move = (m: PointerEvent) => { if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; if (!on) { on = true; sound("pick"); } const el = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>("[data-socket]"); setCarry({ id, x: m.clientX, y: m.clientY, over: el?.dataset.socket }); }, up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); const c = carry(); setCarry(undefined); if (!on) { if (product(id).host) p.board(id); else plug(id, slot()); } else if (c?.over) plug(id, c.over); }; addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up); };
  return (
    <div class="bench">
      <aside class="tray" aria-label="Parts">
        <div class="tabs"><button classList={{ on: tab() === "unit" }} onClick={() => setTab("unit")}>Parts</button><button classList={{ on: tab() === "board" }} onClick={() => { setTab("board"); setSlot(undefined); }}>Boards</button></div>
        <input class="find" type="search" placeholder={tab() === "unit" ? "Find a part" : "Find a board"} aria-label="Find" value={find()} onInput={(e) => setFind(e.currentTarget.value)} onKeyDown={(e) => e.stopPropagation()} />
        <Show when={slot()}><p class="tray-note">For socket {slot()!.replace("/", " › ")} <button class="link" onClick={() => setSlot(undefined)}>Any socket</button></p></Show>
        <div class="tiles"><For each={GROUPS.filter((x) => (tab() === "unit" ? x.id === "unit" : x.id !== "unit" && x.id !== "base"))}>{(group) => <Show when={list().some((x) => x.group === group.id)}><Show when={tab() === "board"}><h4>{group.name}</h4></Show><For each={list().filter((x) => x.group === group.id)}>{(x) => <button class="tile" classList={{ no: !!why(x.id) }} title={why(x.id) ?? x.line} onPointerDown={lift(x.id)} onKeyDown={(e) => { if (e.key === "Enter") { if (x.host) p.board(x.id); else plug(x.id, slot()); } }}><Show when={thumb(x.id)()} fallback={<i />}>{(u) => <img src={u()} alt="" draggable={false} />}</Show><span>{x.name.replace("Unit ", "")}</span></button>}</For></Show>}</For></div>
      </aside>
      <main class="plan">
        <nav class="gadgets"><For each={state.gadgets}>{(x) => <button classList={{ on: x.id === state.active }} onClick={() => toy.select({ kind: "board", gadget: x.id })}><i classList={{ bad: state.runs[x.id]?.state === "failed" }} />{x.title}</button>}</For></nav>
        <Show when={g()} fallback={<p class="hint">Pick a board on the left to begin.</p>}>
          <div class="plan-grid">
            <section class="host" aria-label={product(g()!.host).name}>
              <div class="host-pic"><LiveBoard gadget={state.active} maxWidth={300} maxHeight={330} /></div>
              <h2>{product(g()!.host).name}</h2><p class="run-line" classList={{ bad: state.runs[state.active]?.state === "failed" }}><i />{stateWord(state.active)}<Show when={state.runs[state.active]?.state === "running"}><span>{state.runs[state.active]!.fps} fps</span><span>{state.runs[state.active]!.cost.toFixed(1)} ms a frame</span></Show></p>
              <Show when={state.runs[state.active]?.state === "failed"}><p class="offline">{state.runs[state.active]!.error}</p></Show>
              <Keys gadget={state.active} />
              <div class="card-row"><Show when={(FLASHABLE as readonly string[]).includes(g()!.host)}><button class="main" onClick={() => toy.setState("panel", "flash")}>Put it on a real one</button></Show><button onClick={() => void toy.build(state.active)}>Restart</button><button onClick={() => void share(state.active)}>Copy a link</button><button onClick={() => { if (confirm("Put the first app back? Your changes to the app go away.")) toy.autoApp(state.active); }}>First app</button><button onClick={() => toy.remove(state.active)}>Remove</button></div>
            </section>
            <section class="lanes" aria-label="Sockets"><For each={sockets(g()!).filter((s) => !s.path.includes("/"))}>{(s) => <Lane path={s.path} label={s.label} part={s.part} />}</For></section>
          </div>
        </Show>
      </main>
      <Show when={g()}><Editor gadget={state.active} /></Show>
      <Drawer />
      <Show when={carry()}>{(c) => <div class="ghost" style={{ left: `${c().x}px`, top: `${c().y}px` }}><img src={thumb(c().id)()} alt="" /></div>}</Show>
    </div>
  );
}
function Lane(p: { path: string; label: string; part?: RigPart }) {
  const id = () => p.part!.product, u = () => product(id()).unit!, no = () => (carry() && !p.part && toy.active() ? refusal(toy.active()!, carry()!.id, p.path) : undefined), online = () => state.runs[state.active]?.states[p.part!.id]?.online !== false;
  return (
    <div class="lane" classList={{ sub: p.path.includes("/") }}>
      <div class="lead"><b title={p.label}>{p.path.split("/").at(-1)}</b><i /></div>
      <Show when={p.part} fallback={<button class="empty" data-socket={p.path} classList={{ on: slot() === p.path, over: carry()?.over === p.path && !no(), no: !!no() }} onClick={() => setSlot(slot() === p.path ? undefined : p.path)}><strong>{p.label}</strong><span>{no() ?? (slot() === p.path ? "Now pick a part on the left" : "Drop a part here")}</span></button>}>
        <div class="lane-body"><article class="unit" data-part={p.part!.id} classList={{ on: state.selected?.kind === "part" && state.selected.part === p.part!.id }} onPointerDown={() => { const s = state.selected; if (s?.kind !== "part" || s.part !== p.part!.id) toy.select({ kind: "part", gadget: state.active, part: p.part!.id }); }}>
          <header><Show when={thumb(id())()} fallback={<i class="pic" />}>{(x) => <img class="pic" src={x()} alt="" />}</Show><div><h3>{product(id()).name.replace("Unit ", "")}</h3><p><code>{p.part!.id}</code><span class="dot" classList={{ off: !online() }}>{online() ? "online" : "no answer"}</span></p></div><div class="unit-acts"><button class="link" onClick={() => setOpenFile(`drivers/${u().driver}.ts`)}>Driver</button><button class="link" onClick={() => toy.pullOut(state.active, p.part!.id, false)}>Unplug</button></div></header>
          <Show when={id() === "unit-oled" || id() === "unit-lcd"}><Glass class={`mini ${id()}`} of={() => state.runs[state.active]?.shown[p.part!.id]?.screen} /></Show>
          <Outputs part={p.part!} />
          <div class="unit-cols"><Knobs gadget={state.active} part={p.part!.id} product={id()} /><Values gadget={state.active} part={p.part!.id} /></div>
          <Methods gadget={state.active} part={p.part!.id} product={id()} />
        </article>
        <Show when={u().sockets}><div class="subs"><For each={u().sockets}>{(s) => <Lane path={`${p.path}/${s}`} label={`Socket ${s}`} part={p.part!.sockets?.[s]} />}</For></div></Show></div>
      </Show>
    </div>
  );
}
/** What the part itself does, as a flat picture: turning, glowing, humming. */
function Outputs(p: { part: RigPart }) {
  const s = () => state.runs[state.active]?.shown[p.part.id], hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`, lights = () => (s()?.lights ?? (s()?.light !== undefined ? [s()!.light!] : [])).filter((x) => x !== undefined);
  return <Show when={s() && !s()!.screen && (s()!.spin !== undefined || s()!.angle !== undefined || s()!.angles || s()!.tone !== undefined || s()!.on !== undefined || lights().length)}><div class="outputs">
    <Show when={s()!.on !== undefined && !s()!.lights}><span class="bulb" classList={{ on: s()!.on }}>{s()!.on ? "on" : "off"}</span></Show>
    <Show when={s()!.spin !== undefined}><span class="turner"><i style={s()!.spin ? { "animation-duration": `${Math.max(0.12, 1.4 / Math.abs(s()!.spin!))}s`, "animation-direction": s()!.spin! < 0 ? "reverse" : "normal" } : { animation: "none" }} />{s()!.spin!.toFixed(1)} turns/s</span></Show>
    <Show when={s()!.angle !== undefined}><span class="turner arm"><i style={{ transform: `rotate(${s()!.angle}deg)`, animation: "none" }} />{Math.round(s()!.angle!)}°</span></Show>
    <Show when={s()!.angles}><span class="servos"><For each={[...s()!.angles!]}>{(a) => <i style={{ transform: `rotate(${a - 90}deg)` }} />}</For></span></Show>
    <Show when={s()!.tone !== undefined}><span class="tone" classList={{ on: s()!.tone! > 0 }}>{s()!.tone ? `${Math.round(s()!.tone!)} Hz` : "silent"}</span></Show>
    <For each={lights()}>{(l) => <span class="led" style={{ background: l ? hex(l) : "#e6dac0" }} />}</For>
  </div></Show>;
}

function Drawer() {
  const [tab, setTab] = createSignal<"bus" | "log">("bus"), [hold, setHold] = createSignal(false), log = () => state.runs[state.active]?.log ?? [], [lines, setLines] = createSignal<typeof toy.trace>([]); let end!: HTMLDivElement;
  createEffect(() => { toy.traceTick(); if (!hold() && tab() === "bus") setLines(toy.trace.slice(-60)); }); createEffect(() => { void log().length; if (tab() === "log") queueMicrotask(() => { if (end) end.scrollTop = end.scrollHeight; }); });
  return (
    <section class="drawer" aria-label="Wires and console">
      <div class="tabs"><button classList={{ on: tab() === "bus" }} onClick={() => setTab("bus")}>Wires</button><button classList={{ on: tab() === "log" }} onClick={() => setTab("log")}>Console<Show when={log().some((l) => l.level === "error")}><em>!</em></Show></button><span class="grow" /><Show when={tab() === "bus"}><button class="link" onClick={() => setHold(!hold())}>{hold() ? "Go on" : "Hold still"}</button></Show></div>
      <Show when={tab() === "bus"} fallback={<div class="log" ref={end}><For each={log()} fallback={<p class="hint">What the app prints with console.log comes here.</p>}>{(l) => <p class={l.level}><i>{l.frame}</i>{l.text}</p>}</For></div>}>
        <div class="bus"><Scope hold={hold()} /><div class="bus-list"><For each={lines().slice(-40).reverse()} fallback={<p class="hint">Nothing on the wires. Plug something in.</p>}>{(l) => <p classList={{ bad: !l.ok }}><i>{(l.at / 1000).toFixed(3)}</i><b>{l.port}</b>{l.text}</p>}</For></div></div>
      </Show>
    </section>
  );
}
/** The last second and a half on every port, like a logic analyser that already knows the language. */
function Scope(p: { hold: boolean }) {
  let c!: HTMLCanvasElement, raf = 0; const LONG = 1500, TINT = ["#ffc933", "#ff8a63", "#8fd3bd", "#f4a9b4", "#8cc3e8", "#d9c08a"];
  const draw = () => {
    raf = requestAnimationFrame(draw); if (p.hold) return; const w = c.clientWidth, h = c.clientHeight, k = Math.min(2, devicePixelRatio), g = toy.active(), x = c.getContext("2d")!; if (!w || !g) return; if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); } x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h);
    const ports = product(g.host).host!.ports, run = toy.run(g.id), now = run ? (run.frame * 1000) / run.options.shape.hz : 0, row = h / ports.length, at = (t: number) => 34 + (1 - (now - t) / LONG) * (w - 44);
    x.font = "600 11px 'JetBrains Mono', monospace"; x.textBaseline = "middle"; x.strokeStyle = "#e6dac0"; x.lineWidth = 1; for (let t = Math.ceil((now - LONG) / 250) * 250; t < now; t += 250) { x.beginPath(); x.moveTo(at(t), 0); x.lineTo(at(t), h); x.stroke(); }
    ports.forEach((port, i) => { const y = (i + 0.5) * row; x.fillStyle = "#1d1b16"; x.fillText(port.name, 12, y); x.strokeStyle = "#cbbd9d"; x.lineWidth = 2; x.beginPath(); x.moveTo(34, y); x.lineTo(w - 10, y); x.stroke(); let last = -99; for (const l of toy.trace) { if (l.port !== port.name || l.at < now - LONG) continue; const px = at(l.at), bh = Math.min(34, row - 8); if (px < 34) continue; const text = l.text, tw = Math.min(150, x.measureText(text).width + 10), room = px - last; x.fillStyle = l.ok ? TINT[(l.address ?? text.charCodeAt(0)) % TINT.length]! : "#e2543a"; const full = room > 6; x.beginPath(); if (full) x.roundRect(px, y - bh / 2, tw, bh - 5, 5); else x.rect(px, y + bh / 2 - 4, 2, 4); x.fill(); if (full) { x.fillStyle = l.ok ? "#1d1b16" : "#fff"; x.save(); x.beginPath(); x.rect(px, y - bh / 2, tw - 3, bh); x.clip(); x.fillText(text, px + 5, y - 1.5); x.restore(); last = px + tw; } } });
  };
  onMount(draw); onCleanup(() => cancelAnimationFrame(raf)); return <canvas class="scope" ref={c} aria-hidden="true" />;
}
