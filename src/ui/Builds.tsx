// The booklet: ready gadgets, drawn like the first page of a set's instructions.
import { For, Show } from "solid-js";
import { product } from "../catalog/products.ts";
import { parts } from "../core/gadget.ts";
import * as toy from "../app/toybox.ts";
import { thumb } from "./thumbs.ts";
import { RECIPES } from "../catalog/recipes.ts";

export function Builds(p: { put(id: string): void }) {
  return (
    <div class="sheet-back" onClick={(e) => { if (e.target === e.currentTarget) toy.setState("panel", ""); }}>
      <section class="booklet" role="dialog" aria-label="Builds">
        <header><h2>Builds</h2><p>Each one comes to the table wired and running. Take it apart afterwards.</p><button class="card-x" aria-label="Close" onClick={() => toy.setState("panel", "")}>×</button></header>
        <div class="builds"><For each={RECIPES}>{(r, i) => { const g = () => toy.files.recipes.find((x) => x.id === r.id)!, count = () => { const m = new Map<string, number>(); for (const id of [g().host, ...parts(g()).map((q) => q.product)]) m.set(id, (m.get(id) ?? 0) + 1); return [...m]; }; return (
          <button class="build" onClick={() => p.put(r.id)}>
            <span class="build-no">{i() + 1}</span><h3>{r.title}</h3><p>{r.line}</p>
            <ul><For each={count()}>{([id, n]) => <li title={product(id).name}><Show when={thumb(id)()}>{(u) => <img src={u()} alt={product(id).name} />}</Show><b>{n}×</b></li>}</For></ul>
          </button>); }}</For></div>
      </section>
    </div>
  );
}
