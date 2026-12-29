// The page: loads, puts the room and the bench over one state, and turns the frames.
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import { render } from "solid-js/web";
import { BIT, product } from "../catalog/products.ts";
import { RECIPES, recipe } from "../catalog/recipes.ts";
import type { Gadget } from "../core/gadget.ts";
import { Room, hover, setHover, view } from "../room/room.ts";
import { loadModels } from "../room/models.ts";
import { Card } from "../ui/Card.tsx";
import { Builds } from "../ui/Builds.tsx";
import { Flash } from "../ui/Flash.tsx";
import { Bench } from "../bench/Bench.tsx";
import * as toy from "./toybox.ts";
import { setState, state, type Files } from "./toybox.ts";
import { setMuted, wake } from "./sound.ts";

const base = document.documentElement.dataset.files ?? ""; let room: Room;
const wide = () => innerWidth >= 820;

function App() {
  const [flat, setFlat] = createSignal(state.mode === "bench"), [diving, setDiving] = createSignal(false);
  createEffect(on(() => state.mode, (m) => { clearTimeout(timer); if (m === "bench") { if (!state.gadgets.length) { setState("mode", "room"); toy.toast("Pick a board from the shelf first", "no"); return; } setDiving(true); setHover(undefined); room.setInset(0); room.dive(); timer = setTimeout(() => { setFlat(true); setDiving(false); timer = setTimeout(() => { if (state.mode === "bench") room.active = false; }, 420); }, 430); } else { room.active = true; setFlat(false); setDiving(false); room.resize(); room.look("gadget"); room.poke(true); } }, { defer: true })); let timer: ReturnType<typeof setTimeout>;
  createEffect(() => room.setInset(state.mode === "room" && state.selected && wide() ? Math.min(0.3, 330 / innerWidth) : 0, state.mode === "room" && state.selected && !wide() ? 0.46 : 0));
  createEffect(() => setMuted(state.muted)); const key = (e: KeyboardEvent) => { if (e.key === "Escape") { if (state.panel) setState("panel", ""); else toy.select(undefined); } }; addEventListener("keydown", key); onCleanup(() => removeEventListener("keydown", key));
  const put = (id: string) => { setState("panel", ""); const r = toy.files.recipes.find((x) => x.id === id)!; wake(); room.bring(toy.addGadget(r, room.spotForGadget(r))); if (state.mode === "room") room.look("gadget"); };
  return (
    <>
      <header class="bar">
        <button class="logo" onClick={() => { toy.setMode("room"); toy.select(undefined); room.look("all"); }} aria-label="Pocket Toybox: the whole room"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="9" width="28" height="19" rx="5" fill="#ffc933" stroke="#1d1b16" stroke-width="2.4" /><circle cx="10" cy="6.4" r="3.6" fill="#ff6b4a" stroke="#1d1b16" stroke-width="2.4" /><circle cx="22" cy="6.4" r="3.6" fill="#8fd3bd" stroke="#1d1b16" stroke-width="2.4" /><path d="M9 18h2m10 0h2M12 22.5c2 2 6 2 8 0" stroke="#1d1b16" stroke-width="2.4" stroke-linecap="round" fill="none" /></svg><b>Pocket Toybox</b></button>
        <div class="modes" role="group" aria-label="View"><button aria-pressed={state.mode === "room"} onClick={() => toy.setMode("room")}>Room</button><button aria-pressed={state.mode === "bench"} onClick={() => toy.setMode("bench")}>Bench</button></div>
        <div class="bar-end"><button onClick={() => setState("panel", "builds")}>Builds</button><button aria-label={state.muted ? "Sound on" : "Sound off"} aria-pressed={!state.muted} onClick={() => { wake(); toy.mute(!state.muted); }}>{state.muted ? "Muted" : "Sound"}</button><button onClick={() => setState("panel", "about")}>About</button></div>
      </header>
      <Show when={state.mode === "room"}><Card back={() => room.back(state.selected)} />
        <nav class="views" aria-label="Look at"><button classList={{ on: view() === "boards" }} onClick={() => { toy.select(undefined); room.look("boards"); }}>Boards</button><button classList={{ on: view() === "units" }} onClick={() => { toy.select(undefined); room.look("units"); }}>Parts</button><button classList={{ on: view() === "table" || view() === "gadget" }} onClick={() => room.look(view() === "gadget" ? "table" : "gadget")}>Table</button><button classList={{ on: view() === "all" }} onClick={() => { toy.select(undefined); room.look("all"); }}>Room</button></nav>
        <Show when={hover() && !diving()}><div class="tag" style={{ left: `${Math.min(innerWidth - 250, hover()!.x + 16)}px`, top: `${hover()!.y + 18}px` }}><b>{hover()!.title}</b><span>{hover()!.line}</span></div></Show></Show>
      <div class="flat" classList={{ on: flat() }} inert={!flat()}><Show when={flat()}><Bench spot={(id) => { const g = toy.active()!; return room.freeFor(id, [g.at[0], g.at[1] + 5], "front"); }} board={(id) => { toy.addBoard(id, room.freeFor(id, [0, 2])); }} /></Show></div>
      <Show when={state.panel === "builds"}><Builds put={put} /></Show><Show when={state.panel === "flash" && toy.active()}><Flash base={base} /></Show><Show when={state.panel === "about"}><About /></Show>
      <Show when={state.toast} keyed>{(t) => <div class="toast" classList={{ no: t.tone === "no" }} role="status">{t.text}</div>}</Show>
    </>
  );
}
function About() {
  return <div class="sheet-back" onClick={(e) => { if (e.target === e.currentTarget) setState("panel", ""); }}><section class="booklet about" role="dialog" aria-label="About">
    <header><h2>What is this?</h2><button class="card-x" aria-label="Close" onClick={() => setState("panel", "")}>×</button></header>
    <p>A shelf with 64 M5Stack products and a table to build on. Take a board, plug parts into it, and it runs.</p>
    <p>Every board here runs real <a href="https://pocketjs.dev">PocketJS</a>. Every part has a driver in TypeScript, and that driver sends the bytes it would send to the real chip. On the other end of the wire sits a model of the chip, written from its data sheet. Open the bench to read the drivers, change them, and watch the wires.</p>
    <p>StickS3, CoreS3, Tab5, StopWatch and AtomS3R can take what you built over USB, though nobody has tried it on a real one yet. The other boards are simulated only.</p>
    <p>All of it is open source, <a href="https://github.com/pocket-nexus/pocket-toybox" target="_blank" rel="noreferrer">on GitHub</a>.</p>
    <p class="fine">Shells © M5Stack (MIT). Colours and extra parts of the models by sin1's studio, electronic-parts-3d (MIT). Made by Pocket Nexus, and not affiliated with M5Stack. Names of products belong to their makers. <a href="https://x.com/sin1west/status/2137547298523750582" target="_blank" rel="noreferrer">Where the models come from</a></p>
  </section></div>;
}

async function start() {
  const canvas = document.querySelector("canvas")!, say = document.querySelector<HTMLElement>("#wait span")!;
  const files = (await fetch(`${base}files.json`).then((r) => r.json())) as Omit<Files, "base" | "recipes">, recipes = RECIPES.map((r) => recipe(r, files.apps)); say.textContent = "Unpacking 64 things";
  await Promise.all([loadModels(base), toy.open(base, { base, ...files, recipes }), document.fonts.load("800 20px 'Bricolage Grotesque'").catch(() => {})]);
  room = new Room(canvas); render(() => <App />, document.querySelector("#app")!); new ResizeObserver(() => room.resize()).observe(canvas); room.resize();
  const link = /^#g=([\w-]+)$/.exec(location.hash)?.[1], shared: Gadget | undefined = link ? await toy.unpack(link) : undefined; if (!toy.restore() && !shared) { const g = recipes[0]!; toy.addGadget(g, room.spotForGadget(g)); toy.select(undefined); }
  if (shared) { toy.addGadget(shared, room.spotForGadget(shared)); room.look("gadget"); history.replaceState(null, "", location.pathname); } else if (link) toy.toast("This link does not hold a gadget", "no");
  window.addEventListener("keydown", (e) => keys(e, true)); window.addEventListener("keyup", (e) => keys(e, false));
  const frame = (now: number) => { requestAnimationFrame(frame); toy.tick(now); room.frame(now); }; requestAnimationFrame(frame); document.querySelector("#wait")!.classList.add("gone"); setTimeout(() => document.querySelector("#wait")?.remove(), 600);
  Object.assign(globalThis, { toybox: { room, toy, state } });
}
/** The keyboard belongs to the active board: arrows, Enter for A, Backspace for B, and letters for the boards that have them. */
const MAP: Record<string, number> = { ArrowUp: BIT.up, ArrowDown: BIT.down, ArrowLeft: BIT.left, ArrowRight: BIT.right, Enter: BIT.a, a: BIT.a, b: BIT.b, c: BIT.c };
function keys(e: KeyboardEvent, down: boolean) {
  const t = e.target as HTMLElement; if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || (t.tagName === "BUTTON" && /Enter| /.test(e.key)) || e.metaKey || e.ctrlKey || e.altKey || state.panel) return; const g = toy.active(), r = g && toy.run(g.id); if (!g || !r) return; const h = product(g.host).host!;
  if (h.keyboard && e.key.length === 1) { r.type({ kind: "key", key: e.key, pressed: down, repeat: e.repeat }); if (down) r.type({ kind: "commit", text: e.key }); return; }
  const bit = MAP[e.key]; if (!bit || e.repeat) return; e.preventDefault(); if (h.dial && (bit === BIT.up || bit === BIT.down)) { if (down) r.turnWheel(bit); return; } r.press(bit, down);
}
start().catch((e) => { console.error(e); const w = document.querySelector("#wait"); if (w) w.textContent = `The toybox did not open: ${(e as Error).message}`; });
