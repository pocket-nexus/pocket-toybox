// The compiler in the page: a worker that keeps the framework, the fonts and the glyphs it has drawn.
import type { CompileRequest, CompileResult } from "../core/types.ts";
import { createCompiler } from "./compile.ts";

let base = ""; const get = async (path: string) => { const r = await fetch(base + path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.arrayBuffer(); };
const compile = createCompiler({
  font: (face) => get(`fonts/${face}`),
  async runtime() { const [js, literals] = await Promise.all([get("framework.js"), get("framework.json")]); return { js: new TextDecoder().decode(js), literals: JSON.parse(new TextDecoder().decode(literals)) }; },
});
globalThis.addEventListener("message", async (e) => {
  const m = (e as MessageEvent<{ base: string } | CompileRequest>).data; if ("base" in m) { base = m.base; return; }
  const { guest: _, ...result } = await compile(m.project, m.shape), out: CompileResult = { id: m.id, ...result };
  (globalThis as unknown as Worker).postMessage(out, out.program ? [out.program.pak.buffer as ArrayBuffer] : []);
});
