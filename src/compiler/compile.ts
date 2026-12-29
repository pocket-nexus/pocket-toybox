// Adapted from pocket-workbench. PocketJS's Solid build, written to run in a worker or in Bun: one project in, one guest script and its pak out.
// It uses the framework's own style, font, image and pak compilers, so what comes out is what `pocket compile` makes.
//
// What differs from tools/build.ts: the framework is bundled ahead of time (tools/runtime.ts) and the project's modules are
// CommonJS functions around it, each evaluated under its own name, so an error names the file and line in the editor.
import { transformAsync, type NodePath, type PluginObj } from "@babel/core";
import commonjs from "@babel/plugin-transform-modules-commonjs";
import tsPreset from "@babel/preset-typescript";
import solidPreset from "babel-preset-solid";
import opentype, { type Font } from "opentype.js";
import { resolveTexFormatName } from "pocketjs/contracts/spec/spec.ts";
import { registerAnimationTheme, resetAnimationBake, setAnimationTickRate } from "pocketjs/framework/compiler/animation.ts";
import { bakeSlot, type GlyphRasterCache } from "pocketjs/framework/compiler/bake-font.ts";
import { bakeSvg } from "pocketjs/framework/compiler/bake-svg.ts";
import { encodeImageEntry, KEY_STYLES, keyFont, keyImage, pack, PAK_DTYPE, placeholderImage, type DecodedImage, type PakBlob } from "pocketjs/framework/compiler/pak.ts";
import { compileClasses, fontSlotInfo, registerClassTarget, registerFontSlots, unknownUtilities } from "pocketjs/framework/compiler/tailwind.ts";
import { assemble, type Guest } from "./assemble.ts";
import type { CompileResult, Diagnostic, Project, Shape } from "../core/types.ts";

/** Where fonts and the framework bundle come from: fetch in the worker, files in Bun. */
export interface Assets {
  font(face: string): Promise<ArrayBuffer>;
  /** tools/runtime.ts: the framework as one script, and the class strings and characters its modules hold */
  runtime(): Promise<{ js: string; literals: Record<string, { classes: string[]; chars: string }> }>;
}

const EXTENSIONS = [".tsx", ".ts"], PICTURE = /^[\w./-]+\.svg$/i;
/** Letter sizes beside the built-in ones; only those an app uses are baked. */
export const FONTS = [
  { slot: 24, px: 28, face: "display-bold" }, { slot: 25, px: 40, face: "display-bold" }, { slot: 26, px: 56, face: "display-bold" }, { slot: 27, px: 72, face: "display-bold" }, { slot: 28, px: 96, face: "display-bold" }, { slot: 29, px: 11, face: "pixel" }, { slot: 30, px: 22, face: "pixel" }, { slot: 31, px: 44, face: "pixel" },
];
class Fault extends Error { constructor(readonly at: Diagnostic) { super(at.message); } }
interface Site { file: string; literal: string; line: number; column: number }

function resolve(files: Record<string, string>, from: string, spec: string): string | undefined {
  const parts = from.split("/").slice(0, -1);
  for (const p of spec.split("/")) if (p === "..") parts.pop(); else if (p && p !== ".") parts.push(p);
  const base = parts.join("/");
  return [base, ...EXTENSIONS.map((e) => base + e), ...EXTENSIONS.map((e) => `${base}/index${e}`)].find((p) => p in files);
}

/** Every string in a module is a candidate class list and text to draw; imports become names the registry knows. */
function reader(project: Project, file: string, known: Set<string>, out: { literals: Set<string>; chars: Set<number>; sites: Site[]; deps: Set<string>; packages: Set<string> }): PluginObj {
  const add = (s: string) => { if (!s) return; for (const c of s) out.chars.add(c.codePointAt(0)!); out.literals.add(s); };
  const classes = (n: any): void => {
    if (!n) return;
    if (n.type === "StringLiteral") { if (n.loc) out.sites.push({ file, literal: n.value, line: n.loc.start.line, column: n.loc.start.column + 1 }); }
    else if (n.type === "ConditionalExpression") { classes(n.consequent); classes(n.alternate); }
    else if (n.type === "LogicalExpression") { classes(n.left); classes(n.right); }
    else if (n.expression) classes(n.expression);
  };
  const source = (path: NodePath<any>) => {
    const from = path.node.source; if (!from || path.node.importKind === "type" || path.node.exportKind === "type") return;
    const spec: string = from.value;
    if (!spec.startsWith(".")) { if (!known.has(spec)) throw path.buildCodeFrameError(`"${spec}" is not available here. Use solid-js, @pocketjs/framework/* and @pocketjs/targets/drivers/*`); out.packages.add(spec); return; }
    const target = resolve(project.files, file, spec);
    if (!target) throw path.buildCodeFrameError(`Cannot find "${spec}" beside ${file}`);
    // A name that the wiring does not have is the most common mistake here, and would only show as "undefined" while it runs.
    if (target === "rig.ts" && path.isImportDeclaration()) for (const s of path.node.specifiers) { const n = s.type === "ImportSpecifier" && (s.imported.name ?? s.imported.value); if (n && s.importKind !== "type" && !new RegExp(`export const ${n}\\b`).test(project.files[target]!)) throw path.scope.hub ? Object.assign(new Error(`No part is called "${n}". Plug it in, or change this line`), { loc: { line: s.loc.start.line, column: s.loc.start.column } }) : new Error(n); }
    out.deps.add(target); from.value = `./${target}`;
  };
  return {
    name: "toybox-reader",
    visitor: {
      Program: { enter(program: any) {
        program.traverse({
          StringLiteral(p: any) { if (!p.parentPath.isImportDeclaration() && !p.parentPath.isExportNamedDeclaration()) add(p.node.value); },
          TemplateLiteral(p: any) { for (const q of p.node.quasis) add(q.value.cooked ?? q.value.raw); },
          JSXText(p: any) { add(p.node.value); },
          JSXAttribute(p: any) {
            const name = p.node.name.type === "JSXIdentifier" ? p.node.name.name : "", v = p.node.value;
            if (name === "classList") throw p.buildCodeFrameError("classList is not supported: choose between whole class strings with a ternary");
            if (name !== "class" || !v) return;
            if (v.type === "JSXExpressionContainer" && v.expression.type === "TemplateLiteral" && v.expression.expressions.length)
              throw p.buildCodeFrameError("Class strings compile ahead of time: choose between whole strings with a ternary, and use style={{ }} for values that change");
            classes(v);
          },
        });
        program.traverse({ ImportDeclaration: source, ExportNamedDeclaration: source, ExportAllDeclaration: source });
      } },
    },
  };
}

function fault(file: string, e: unknown): Diagnostic {
  if (e instanceof Fault) return e.at;
  const err = e as { message?: string; loc?: { line: number; column: number } };
  const message = String(err.message ?? e).split("\n")[0]!.replace(/^(?:unknown|\/?[\w./-]+\.tsx?):\s*/, "").replace(/\s*\(\d+:\d+\)$/, "");
  return { file, line: err.loc?.line ?? 0, column: err.loc ? err.loc.column + 1 : 0, message, severity: "error" };
}

export function createCompiler(assets: Assets) {
  const fonts = new Map<string, Promise<Font>>(), glyphs = new Map<string, GlyphRasterCache>(), pictures = new Map<string, DecodedImage>();
  const font = (face: string) => { let f = fonts.get(face); if (!f) fonts.set(face, (f = assets.font(face).then((b) => opentype.parse(b)))); return f; };
  let runtime: ReturnType<Assets["runtime"]> | undefined;
  // The style compiler keeps its registrations in module state: one build at a time.
  let last: Promise<unknown> = Promise.resolve();

  async function build(project: Project, board: Shape): Promise<Omit<CompileResult, "id" | "ms"> & { guest?: Guest }> {
    const { js: framework, literals: shipped } = await (runtime ??= assets.runtime()), known = new Set(Object.keys(shipped));
    const out = { literals: new Set<string>(), chars: new Set<number>(), sites: [] as Site[], deps: new Set<string>(), packages: new Set<string>() };
    const modules = new Map<string, string>(), queue = ["main.tsx"], diagnostics: Diagnostic[] = [];
    if (!("main.tsx" in project.files)) return { ok: false, diagnostics: [{ file: "main.tsx", line: 0, column: 0, message: "The project has no main.tsx", severity: "error" }] };
    while (queue.length) {
      const file = queue.shift()!; if (modules.has(file)) continue;
      out.deps = new Set(); const tsx = file.endsWith(".tsx");
      try {
        const res = await transformAsync(project.files[file]!, {
          filename: file, babelrc: false, configFile: false, sourceMaps: false, retainLines: true, compact: false, highlightCode: false,
          presets: [...(tsx ? [[solidPreset, { generate: "universal", moduleName: "@pocketjs/framework/solid/renderer" }]] : []), [tsPreset, tsx ? {} : { allExtensions: true }]] as never,
          parserOpts: tsx ? { plugins: ["jsx"] } : undefined, plugins: [reader(project, file, known, out), [commonjs, { strictMode: true }]],
        });
        modules.set(file, res?.code ?? ""); queue.push(...out.deps);
      } catch (e) { diagnostics.push(fault(file, e)); modules.set(file, ""); }
    }
    if (diagnostics.length) return { ok: false, diagnostics };
    out.packages.add("@pocketjs/framework/solid/renderer");
    for (const p of out.packages) { for (const c of shipped[p]!.classes) out.literals.add(c); for (const c of shipped[p]!.chars) out.chars.add(c.codePointAt(0)!); }

    let styles;
    try {
      resetAnimationBake(); registerAnimationTheme(undefined); registerFontSlots(FONTS, ["display", "display-bold", "pixel"]); registerClassTarget({ pointer: false }); setAnimationTickRate(board.hz);
      styles = compileClasses([...out.literals]);
      for (const s of out.sites) { if (s.literal in styles.ids) continue; const bad = unknownUtilities(s.literal); if (bad.length) diagnostics.push({ file: s.file, line: s.line, column: s.column, message: `Unknown class ${bad.join(", ")}: this node gets no style`, severity: "warning" }); }
    } catch (e) { const at = out.sites.find((s) => String((e as Error).message).includes(s.literal)); return { ok: false, diagnostics: [{ ...fault(at?.file ?? "main.tsx", e), line: at?.line ?? 0, column: at?.column ?? 0 }] }; }

    const chars = new Set<number>(); for (let c = 32; c < 127; c++) chars.add(c); for (const c of out.chars) if (c >= 32 && c !== 127) chars.add(c);
    const sorted = [...chars].sort((a, b) => a - b), blobs: PakBlob[] = [{ key: KEY_STYLES, dtype: PAK_DTYPE.u8, data: styles.bin }];
    for (const slot of [...new Set([0, ...styles.usedFontSlots])].sort((a, b) => a - b)) {
      const { px, bold, face, lineHeight } = fontSlotInfo(slot); let cache = glyphs.get(face); if (!cache) glyphs.set(face, (cache = new Map()));
      blobs.push({ key: keyFont(slot), dtype: PAK_DTYPE.u8, data: bakeSlot(await font(face), slot, px, bold, sorted, board.density, [], cache, lineHeight).bytes });
    }
    for (const name of [...out.literals].filter((s) => PICTURE.test(s))) {
      let picture: DecodedImage | undefined;
      try {
        if (/\.svg$/i.test(name)) { const text = project.files[name]; if (text !== undefined) { const key = `${board.density}\n${text}`; picture = pictures.get(key); if (!picture) pictures.set(key, (picture = bakeSvg(text, board.density))); } }
      } catch (e) { return { ok: false, diagnostics: [fault(name, e)] }; }
      if (!picture) diagnostics.push({ file: "main.tsx", line: 0, column: 0, message: `There is no picture "${name}"`, severity: "warning" });
      blobs.push({ key: keyImage(name), dtype: PAK_DTYPE.u8, data: encodeImageEntry(picture ?? placeholderImage(), picture ? resolveTexFormatName(undefined, name) : undefined, 0) });
    }

    const facts = { target: board.host, tickHz: board.hz, pixelRatio: board.density, features: { "input.touch": board.touch, "input.pointer": false, "input.scroll": false, "input.buttons": true, "text.glyphs.baked": true }, styles: styles.ids };
    const js = assemble({ facts, modules: Object.fromEntries(modules) }, framework);
    return { ok: true, program: { js, pak: pack(blobs) }, guest: { facts, modules: Object.fromEntries(modules) }, diagnostics };
  }
  return (project: Project, board: Shape): Promise<Omit<CompileResult, "id"> & { guest?: Guest }> => {
    const run = last.then(async () => { const t0 = performance.now(); let r: Awaited<ReturnType<typeof build>>; try { r = await build(project, board); } catch (e) { r = { ok: false, diagnostics: [fault("main.tsx", e)] }; } return { ...r, ms: Math.round(performance.now() - t0) }; });
    last = run; return run;
  };
}
