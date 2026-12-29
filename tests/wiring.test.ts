// The rules of the table: what fits where, what a cable writes into the project, and what happens when one is pulled.
import { expect, test } from "bun:test";
import { product, PRODUCTS } from "../src/catalog/products.ts";
import { RECIPES, recipe } from "../src/catalog/recipes.ts";
import { addressesOf, bestSocket, plug, projectOf, readGadget, refusal, rigSource, unplug, walk } from "../src/core/gadget.ts";
import { compile } from "../tools/assets.ts";
import { apps, drivers, gadget, Lab } from "../tools/lab.ts";
import { shapeOf } from "../src/core/gadget.ts";

test("the table's addresses are the drivers' addresses", () => {
  for (const p of PRODUCTS) if (p.unit?.signal === "i2c") {
    const text = drivers.files[`${p.unit.driver}.ts`]!, said = /addresses:\s*\[([^\]]*)\]/.exec(text)?.[1]?.match(/0x[0-9a-f]+/gi)?.map(Number) ?? []; expect(said.length).toBeGreaterThan(0);
    if (p.id === "unit-pahub-v21") continue; const table = addressesOf({ id: "x", product: p.id }); for (const a of said) if (!table.includes(a)) throw new Error(`${p.id}: 0x${a.toString(16)} is missing`);
  }
});
test("two chips with one address need a PaHub", () => {
  const hub = gadget("cores3", ["unit-hub@A", "unit-tof@A/0"]); expect(refusal(hub, "unit-color", "A/1")).toContain("0x29"); expect(refusal(hub, "unit-env-iii", "A/1")).toBeUndefined();
  const pa = gadget("cores3", ["unit-pahub-v21@A", "unit-tof@A/0", "unit-color@A/1", "unit-tof4m@A/2"]); expect([...walk(pa.rig)].length).toBe(4);
});
test("a wire that cannot do it refuses, and says why", () => {
  expect(refusal(gadget("cores3"), "unit-fan", "Z")).toContain("no such port"); const pa = gadget("cores3", ["unit-pahub-v21@A"]); expect(refusal(pa, "unit-relay", "A/0")).toContain("PaHub"); expect(refusal(pa, "unit-env-iii", "A")).toContain("already there");
});
test("every recipe is wired by the same rules, and survives a link", () => {
  for (const r of RECIPES) { const g = recipe(r, apps); let rig = {}; for (const { part, path } of walk(g.rig)) { expect(refusal({ host: g.host, rig }, part.product, path)).toBeUndefined(); const { sockets: _, ...bare } = part; rig = plug(rig, path, bare); } expect([...walk(readGadget(JSON.parse(JSON.stringify(g)))!.rig)].map((x) => x.path).sort()).toEqual([...walk(g.rig)].map((x) => x.path).sort()); }
});
test("what comes from outside is read by the rules", () => {
  const g = gadget("cores3", ["unit-fan"]); expect(readGadget({ ...g, host: "nope" })).toBeUndefined(); expect(readGadget(null)).toBeUndefined();
  const bad = readGadget({ ...g, rig: { A: { id: "x", product: "unit-tof" }, B: { id: "x", product: "unit-fan" }, Q: { id: "y", product: "unit-fan" }, C: { id: "a;b", product: "unit-fan" } }, files: { ...g.files, "../x.ts": "1", "a.sh": "1" } })!; expect(Object.keys(bad.rig)).toEqual(["A"]); expect(bad.files["../x.ts"]).toBeUndefined(); expect(bad.files["a.sh"]).toBeUndefined();
});
test("the rig file names every part once", () => { const g = gadget("cores3", ["unit-pahub-v21@A", "unit-tof@A/0", "unit-tof@A/3"]), s = rigSource(g, drivers); expect(s).toContain("export const tof = "); expect(s).toContain("export const tof2 = "); expect(s).toContain("pahub.channel(3)"); });
test("a mistake is told with its place", async () => {
  const g = gadget("cores3", ["unit-fan"]), say = async (main: string) => (await compile({ ...projectOf({ ...g, files: { "main.tsx": main } }, drivers) }, shapeOf("cores3"))).diagnostics;
  expect((await say("const a = ;\n"))[0]).toMatchObject({ file: "main.tsx", line: 1 }); expect((await say('import { relay } from "./rig";\nrelay.set(true);\n'))[0]!.message).toContain("relay");
});
test("a part can be pulled and put back while the app runs", async () => {
  const g = gadget("cores3", ["unit-env-iii"]), lab = await Lab.start(g); await lab.run(120); expect(lab.states.env!.online).toBe(true);
  const away = unplug(g.rig, "env"); lab.post({ t: "rig", rig: away.rig }); await lab.run(300); expect(lab.states.env!.online).toBe(false); lab.post({ t: "rig", rig: g.rig }); await lab.run(400); expect(lab.states.env!.online).toBe(true); lab.stop();
}, 20000);
test("a full board names the way out", () => { const w = bestSocket(gadget("sticks3", ["unit-env-iii"]), "unit-tof"); expect("why" in w && w.why).toContain("Hub"); expect(product("sticks3").host!.ports.length).toBe(1); });
