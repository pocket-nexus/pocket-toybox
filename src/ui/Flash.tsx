// The way out of the toybox: the gadget's program goes onto a real board over USB.
import { createSignal, For, onCleanup, Show } from "solid-js";
import { FLASHABLE, product } from "../catalog/products.ts";
import { parts } from "../core/gadget.ts";
import * as toy from "../app/toybox.ts";
import { sound } from "../app/sound.ts";
import type { Flasher, FlashProgress } from "../usb/index.ts";

const STEPS: [FlashProgress["step"], string][] = [["connect", "Say hello"], ["check", "Check the board"], ["runtime", "PocketJS runtime"], ["app", "Your app"], ["start", "Start"]];
export function Flash(p: { base: string }) {
  const g = () => toy.active()!, can = () => (FLASHABLE as readonly string[]).includes(g().host), [at, setAt] = createSignal<FlashProgress | undefined>(), [state, setState] = createSignal<"idle" | "busy" | "done" | "failed">("idle"), [error, setError] = createSignal(""), [lines, setLines] = createSignal<string[]>([]), serial = "serial" in navigator; let flasher: Flasher | undefined, stop: (() => void) | undefined;
  async function go() {
    setError(""); let port: SerialPort; try { port = await navigator.serial.requestPort(); } catch { return; } setState("busy"); setLines([]);
    try {
      const usb = (await import(new URL(`${p.base}flash.js`, location.href).href)) as typeof import("../usb/index.ts"), prog = toy.program(g().id); if (!prog) throw new Error("The app does not compile yet"); stop?.(); if (flasher && flasher.port !== port) await flasher.close().catch(() => {});
      flasher = new usb.Flasher(port, { load: async (path) => { const r = await fetch(p.base + path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.arrayBuffer(); } });
      const image = await usb.pack(prog, { id: g().id.toLowerCase().replace(/[^a-z0-9-]/g, "") || "gadget", title: g().title }, g().host); await flasher.flash(g().host, image, setAt); setState("done"); sound("click"); stop = flasher.listen((l) => setLines((x) => [...x.slice(-80), l]));
    } catch (e) { setState("failed"); setError((e as Error).message); }
  }
  onCleanup(() => { stop?.(); void flasher?.close().catch(() => {}); });
  const index = () => STEPS.findIndex(([s]) => s === at()?.step);
  return (
    <div class="sheet-back" onClick={(e) => { if (e.target === e.currentTarget && state() !== "busy") toy.setState("panel", ""); }}>
      <section class="booklet flash" role="dialog" aria-label="Put it on a real board">
        <header><h2>Put it on a real {product(g().host).name}</h2><button class="card-x" aria-label="Close" disabled={state() === "busy"} onClick={() => toy.setState("panel", "")}>×</button></header>
        <Show when={can()} fallback={<p>The {product(g().host).name} is simulated here only.</p>}>
          <Show when={serial} fallback={<p class="offline">This browser has no Web Serial. Use Chrome or Edge on a computer.</p>}>
            <ol class="wiring"><For each={parts(g())}>{(q) => <li>{product(q.product).name}</li>}</For></ol>
            <p>Wire the real parts the way they are here, connect the board with a USB cable, and choose it in the browser's list. The first time writes PocketJS's runtime, which replaces the firmware on the board. After that only your app is written.</p>
            <p class="beta">Early days: nobody has tried this on a real board yet. The drivers were tested against simulated chips, and the runtime of one board, StickS3, in an emulator. You may need to restore the original firmware with M5Burner afterwards.</p>
            <Show when={state() !== "idle"}><ol class="steps"><For each={STEPS}>{([id, name], i) => <li classList={{ done: state() === "done" || i() < index(), now: state() === "busy" && id === at()?.step }}><span>{name}</span><Show when={state() === "busy" && id === at()?.step && at()?.part !== undefined}><b>{Math.round(at()!.part! * 100)}%</b></Show></li>}</For></ol></Show>
            <Show when={error()}><p class="offline">{error()}</p></Show><Show when={state() === "done"}><p class="good">It runs on your board.</p></Show><Show when={lines().length}><pre class="serial">{lines().join("\n")}</pre></Show>
            <div class="card-row"><button class="main" disabled={state() === "busy"} onClick={() => void go()}>{state() === "busy" ? "Writing. Keep the cable in" : state() === "done" ? "Write it again" : "Choose the board"}</button></div>
          </Show>
        </Show>
      </section>
    </div>
  );
}
