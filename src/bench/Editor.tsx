// The code of a gadget: its app, the drivers it uses, and the two files that the wiring writes.
import { autocompletion, type Completion, type CompletionContext } from "@codemirror/autocomplete";
import { indentWithTab } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { setDiagnostics, type Diagnostic as Mark } from "@codemirror/lint";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { basicSetup } from "codemirror";
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from "solid-js";
import { unwrap } from "solid-js/store";
import { projectOf } from "../core/gadget.ts";
import * as toy from "../app/toybox.ts";
import { state } from "../app/toybox.ts";

const ink = HighlightStyle.define([{ tag: [t.keyword, t.modifier, t.operatorKeyword], color: "#b3401f" }, { tag: [t.string, t.special(t.string)], color: "#2a7559" }, { tag: [t.number, t.bool, t.null], color: "#96600a" }, { tag: [t.lineComment, t.blockComment], color: "#8b7f68", fontStyle: "italic" }, { tag: [t.typeName, t.className], color: "#2c6c93" }, { tag: [t.tagName, t.angleBracket], color: "#2c6c93" }, { tag: t.attributeName, color: "#96600a" }, { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#1d1b16", fontWeight: "600" }]);
const look = EditorView.theme({ "&": { height: "100%", backgroundColor: "#fffdf6", color: "#33302a", fontSize: "13px" }, ".cm-scroller": { fontFamily: "'JetBrains Mono', monospace", lineHeight: "1.6" }, ".cm-gutters": { backgroundColor: "#fffdf6", color: "#b9ad95", border: "none" }, ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "#ffc93322" }, "&.cm-focused": { outline: "none" }, "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "#ffc93366 !important" }, ".cm-cursor": { borderLeftColor: "#1d1b16", borderLeftWidth: "2px" }, ".cm-tooltip": { backgroundColor: "#fffdf6", border: "1.5px solid #1d1b16", borderRadius: "8px", overflow: "hidden" }, ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "#ffc933", color: "#1d1b16" }, ".cm-panels": { backgroundColor: "#f6ecd6", color: "#1d1b16" } });

export const [openFile, setOpenFile] = createSignal("App.tsx");
export function Editor(p: { gadget: string }) {
  let host!: HTMLDivElement, view: EditorView | undefined, typed = false; const lock = new Compartment(), g = () => toy.gadget(p.gadget), project = createMemo(() => { const x = g(); void state.runs[p.gadget]; return x ? projectOf(x, toy.files.drivers) : undefined; });
  const rank = (f: string) => (f === "App.tsx" ? 0 : f === "main.tsx" ? 1 : f.startsWith("drivers/") ? 3 : project()!.written.includes(f) ? 4 : 2);
  const names = createMemo(() => Object.keys(project()?.files ?? {}).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)), undefined, { equals: (a, b) => a.join() === b.join() });
  const file = () => (names().includes(openFile()) ? openFile() : names()[0] ?? ""), text = () => project()?.files[file()] ?? "", written = () => project()?.written.includes(file()) ?? false, changed = (f: string) => { const x = g(); return f.startsWith("drivers/") && !!x?.files[f] && x.files[f] !== toy.files.drivers.files[f.slice(8)]; };
  function complete(c: CompletionContext) {
    const m = c.matchBefore(/\b(\w+)\.(\w*)$/), about = state.runs[p.gadget]?.about ?? {}; if (m) { const [who, part] = m.text.split(".") as [string, string], a = about[who]; if (!a) return null; const options: Completion[] = [...Object.entries(a.state).map(([k, v]) => ({ label: k, type: "property", detail: v, apply: `${k}()` })), ...Object.entries(a.methods).map(([k, v]) => ({ label: k, type: "method", detail: `(${v.join(", ")})`, apply: `${k}(` })), { label: "on", type: "method", apply: "on(" }]; return { from: c.pos - part.length, options }; }
    const w = c.matchBefore(/\w+$/); return w && Object.keys(about).length ? { from: w.from, options: Object.keys(about).map((k) => ({ label: k, type: "variable", detail: "plugged in" })) } : null;
  }
  const marks = () => { if (!view) return; const doc = view.state.doc, list: Mark[] = (state.runs[p.gadget]?.diagnostics ?? []).filter((d) => d.file === file() && d.line > 0 && d.line <= doc.lines).map((d) => { const l = doc.line(d.line), from = Math.min(l.to, l.from + Math.max(0, d.column - 1)); return { from, to: Math.max(from, l.to), severity: d.severity, message: d.message }; }); view.dispatch(setDiagnostics(view.state, list)); };
  const make = () => EditorState.create({ doc: text(), extensions: [basicSetup, keymap.of([indentWithTab, { key: "Mod-s", run: () => { void toy.build(p.gadget); return true; } }]), javascript({ typescript: true, jsx: true }), syntaxHighlighting(ink), look, autocompletion({ override: [complete] }), lock.of(EditorState.readOnly.of(written())), EditorView.contentAttributes.of({ "aria-label": "Code" }), EditorView.updateListener.of((u) => { if (u.docChanged && !written()) { typed = true; toy.write(p.gadget, file(), u.state.doc.toString()); typed = false; } })] });
  onMount(() => { view = new EditorView({ parent: host, state: make() }); host.addEventListener("keydown", (e) => e.stopPropagation()); });
  createEffect(on(() => [p.gadget, file()], () => { view?.setState(make()); marks(); }, { defer: true }));
  // The wiring rewrites rig.ts while it is open.
  createEffect(on(text, (now) => { if (!view || typed || view.state.doc.toString() === now) return; view.setState(make()); marks(); }));
  createEffect(on(() => state.runs[p.gadget]?.diagnostics, marks)); onCleanup(() => view?.destroy());
  const add = () => { for (let i = 1; ; i++) { const n = `new${i > 1 ? i : ""}.ts`; if (n in (project()?.files ?? {})) continue; toy.write(p.gadget, n, "export {};\n"); setOpenFile(n); return; } }, bad = (f: string) => state.runs[p.gadget]?.diagnostics.some((d) => d.file === f && d.severity === "error"); void unwrap;
  return (
    <section class="code" aria-label="Code">
      <nav class="files"><For each={names()}>{(f, i) => <><Show when={i() === 0 || rank(names()[i() - 1]!) < 3 && rank(f) === 3 || rank(names()[i() - 1]!) < 4 && rank(f) === 4}><h4>{rank(f) < 3 ? "App" : rank(f) === 3 ? "Drivers" : "From the cables"}</h4></Show><button classList={{ on: f === file(), bad: bad(f), changed: changed(f) }} onClick={() => setOpenFile(f)}>{f.replace("drivers/", "")}</button></>}</For><button class="add" onClick={add}>New file</button></nav>
      <div class="pane">
        <Show when={written()}><p class="strip">{file() === "rig.ts" ? "This file follows the cables. Plug something in and it grows." : "Facts of the board. Pick another board and they change."}</p></Show>
        <Show when={file().startsWith("drivers/")}><p class="strip">The real driver. It talks to the chip byte by byte. Break it and see.<Show when={changed(file())}><button class="link" onClick={() => toy.discard(p.gadget, file())}>Take the shipped one back</button></Show></p></Show>
        <div class="editor" ref={host} />
      </div>
    </section>
  );
}
