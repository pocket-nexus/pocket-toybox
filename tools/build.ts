#!/usr/bin/env bun
// Builds the site into dist/: the page, its two workers, the flasher, and all they load.   bun tools/build.ts [--dev]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Script } from "node:vm";
import type { BunPlugin } from "bun";
import { transformAsync } from "@babel/core";
import tsPreset from "@babel/preset-typescript";
import solidPreset from "babel-preset-solid";
import { assets, FACES, fontFile, loadApps, loadDrivers } from "./assets.ts";
import { ROOT } from "./paths.ts";
import { FRAMEWORK } from "./runtime.ts";

// A link can carry somebody's code. It runs in a worker that can compile and draw, and can talk to no other site.
export const CSP = "default-src 'self'; script-src 'self' 'unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' data: blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self' https://pocketjs.dev https://*.pocketjs.dev";
const dev = Bun.argv.includes("--dev"), OUT = join(ROOT, "dist"), t0 = performance.now(), say = (...x: unknown[]) => console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s`, ...x);
rmSync(OUT, { recursive: true, force: true }); mkdirSync(join(OUT, "files"), { recursive: true });
const write = (path: string, data: string | Uint8Array | ArrayBuffer) => Bun.write(join(OUT, "files", path), data as string);

// Babel and the font code were written for Node: these stand in for what they never call in a browser.
const EMPTY = `const f=()=>{};module.exports=new Proxy({inspect:String,format:(...a)=>a.join(" "),deprecate:(x)=>x,promisify:(x)=>x,debuglog:()=>f,createRequire:()=>()=>{throw new Error("no require here")},fileURLToPath:(u)=>String(u).replace(/^file:\\/\\//,""),pathToFileURL:(x)=>({href:"file://"+x}),existsSync:()=>false,cwd:()=>"/"},{get:(t,p)=>p in t?t[p]:p==="default"?t:f});`;
const PATH = `const n=(p)=>{const a=p[0]==="/",o=[];for(const s of p.split("/"))if(s===".."){if(o.length)o.pop()}else if(s&&s!==".")o.push(s);return(a?"/":"")+o.join("/")||(a?"/":".")};const j=(...a)=>n(a.filter(Boolean).join("/")),b=(p,e="")=>{const s=p.slice(p.lastIndexOf("/")+1);return e&&s.endsWith(e)?s.slice(0,-e.length):s};const P={normalize:n,join:j,resolve:(...a)=>{let r="";for(const x of a)r=x[0]==="/"?x:r+"/"+x;return n("/"+r)},dirname:(p)=>p.slice(0,Math.max(1,p.lastIndexOf("/")))||".",basename:b,extname:(p)=>{const s=b(p),i=s.lastIndexOf(".");return i>0?s.slice(i):""},isAbsolute:(p)=>p[0]==="/",relative:(a,x)=>x,sep:"/",delimiter:":"};P.posix=P;module.exports=P;`;
const node: BunPlugin = { name: "node", setup(b) {
  b.onResolve({ filter: /^(node:)?(assert|path|fs|fs\/promises|os|module|url|util|zlib|stream|tty|crypto|v8|process|buffer)$/ }, (a) => ({ path: a.path.replace("node:", ""), namespace: "node" }));
  // Its ES module has no default export, which the font baker imports.
  b.onResolve({ filter: /^opentype\.js$/ }, () => ({ path: join(ROOT, "node_modules/opentype.js/dist/opentype.js") }));
  b.onLoad({ filter: /.*/, namespace: "node" }, (a) => ({ loader: "js", contents: a.path === "path" ? PATH : a.path === "assert" ? `const a=(v,m)=>{if(!v)throw new Error(m||"assertion failed")};a.ok=a;module.exports=a;` : EMPTY }));
} };
const PROCESS = `globalThis.process||={env:{NODE_ENV:"production"},platform:"browser",versions:{node:"20.0.0"},version:"v20.0.0",argv:[],cwd:()=>"/",nextTick:(f,...a)=>queueMicrotask(()=>f(...a)),on(){},emitWarning(){}};globalThis.global||=globalThis;\n`;
/** The page is written in Solid for the DOM. */
const dom: BunPlugin = { name: "dom", setup(b) { b.onLoad({ filter: /pocket-toybox[\\/]src[\\/].*\.tsx$/ }, async (a) => ({ loader: "js", contents: (await transformAsync(await Bun.file(a.path).text(), { filename: a.path, babelrc: false, configFile: false, presets: [[solidPreset, { generate: "dom" }], [tsPreset, {}]], parserOpts: { plugins: ["jsx"] } } as never))!.code! })); } };
async function bundle(entry: string, out: string, format: "esm" | "iife", before = "", plugins: BunPlugin[] = []) {
  const r = await Bun.build({ entrypoints: [join(ROOT, entry)], target: "browser", format, minify: !dev, sourcemap: "none", conditions: ["browser"], define: { "process.env.NODE_ENV": '"production"', ...(format === "iife" && { "import.meta.url": '"file:///app/a/b/c.js"' }) }, plugins, throw: false }); if (!r.success) throw new Error(`${entry}: ${r.logs.map(String).join("\n")}`);
  const js = before + await r.outputs[0]!.text(); if (format === "iife") new Script(js, { filename: out }); await write(out, js); say(out, js.length);
}
await Promise.all([bundle("src/app/main.tsx", "app.js", "esm", "", [dom]), bundle("src/run/board.worker.ts", "board.js", "iife", "", [node]), bundle("src/compiler/worker.ts", "compiler.js", "iife", PROCESS, [node]), bundle("src/usb/index.ts", "flash.js", "esm")]);
const runtime = await assets.runtime(); await write("framework.js", runtime.js); await write("framework.json", JSON.stringify(runtime.literals)); await write("pocketjs.wasm", await Bun.file(join(FRAMEWORK, "platforms/web/pocketjs.wasm")).arrayBuffer());
for (const face of Object.keys(FACES)) await write(`fonts/${face}`, await Bun.file(fontFile(face)).arrayBuffer());
const face = (p: string) => readFileSync(join(ROOT, "node_modules/@fontsource-variable", p)); await write("fonts/bricolage.woff2", face("bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2")); await write("fonts/mono.woff2", face("jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2"));
await write("files.json", JSON.stringify({ drivers: loadDrivers(), apps: loadApps() })); for (const f of ["models.bin", "models.json"]) cpSync(join(ROOT, "assets", f), join(OUT, "files", f));
if (existsSync(join(ROOT, "tools/firmware.ts"))) { const { lockedFirmware } = await import("./firmware.ts") as { lockedFirmware(why: (s: string) => void): Promise<{ path: string; data: Uint8Array }[]> }; for (const f of await lockedFirmware((why) => console.warn(`firmware left out: ${why}`))) await write(f.path, f.data); } else console.warn("no firmware yet");
// A folder named after all that is in it: while a new version spreads over the site's servers, a page gets one or the other whole.
const all = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(join(d, e.name)) : [join(d, e.name)])), sum = new Bun.CryptoHasher("sha256"), page = (f: string) => readFileSync(join(ROOT, "src/ui", f), "utf8"); for (const f of all(join(OUT, "files")).sort()) sum.update(`${f.slice(OUT.length)}\n`).update(readFileSync(f));
const folder = `v/${sum.digest("hex").slice(0, 12)}`; mkdirSync(dirname(join(OUT, folder)), { recursive: true }); renameSync(join(OUT, "files"), join(OUT, folder));
writeFileSync(join(OUT, "index.html"), page("index.html").replace("<html", `<html data-files="${folder}/"`).replace('src="app.js"', `src="${folder}/app.js"`).replace('<link rel="stylesheet" href="page.css">', () => `<link rel="preload" href="${folder}/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="preload" href="${folder}/models.bin" as="fetch" crossorigin>\n<style>\n${page("page.css").replaceAll("FILES/", `${folder}/`)}</style>`));
writeFileSync(join(OUT, "icon.svg"), page("icon.svg")); if (existsSync(join(ROOT, "assets/card.jpg"))) cpSync(join(ROOT, "assets/card.jpg"), join(OUT, "card.jpg")); writeFileSync(join(OUT, "_headers"), `/v/*\n  Cache-Control: public, max-age=31536000, immutable\n/*\n  Content-Security-Policy: ${CSP}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`);
const files = all(OUT); say("dist", folder, files.length, "files", files.reduce((n, f) => n + statSync(f).size, 0), "bytes");
