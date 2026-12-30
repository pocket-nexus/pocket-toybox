#!/usr/bin/env bun
// Turns the 64 coloured 3MF files of sin1n24/electronic-parts-3d (M5Stack's own shells, MIT) into assets/models.bin and
// assets/models.json.   bun tools/models.ts <folder M5Stack/3MF>
// Every product keeps the parts that move (knobs, caps, lenses) as meshes of their own; the rest becomes one mesh.
import { unzipSync } from "fflate";
import { MeshoptEncoder } from "meshoptimizer";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isProduct, PRODUCTS } from "../src/catalog/products.ts";

const dir = Bun.argv[2]; if (!dir) throw new Error("usage: bun tools/models.ts <3MF folder>");
await MeshoptEncoder.ready;
/** Parts that the scene moves or paints. The second body of the Dial is its inside: the ring turns. */
const LIVE: Record<string, string[]> = { "*": ["knob", "mark", "shaft", "top", "cap", "stem", "blue", "red", "glass", "lcd", "epd2", "led", "post", "lens"], "dial-v11": ["body1"], "dinmeter-v11": ["body3"], "vameter": ["body3"], "unit-joystick2": ["body2"], "unit-roller485-lite": ["body2"], "sticks3": ["body2"], "stopwatch": ["body2", "body3"] };
/** Degrees that a shell turns, so that on all of them the top of the picture (or of the writing) is +y. Found by laying
 * tools/sides.ts beside M5Stack's own photographs: the USB side of a CoreS3 is its left, not its bottom. */
const TURN: Record<string, 90 | -90 | 180> = { "cores3": -90, "cores3-se": -90, "cores3-lite": -90, "stopwatch": 90, "dinmeter-v11": -90, "capsule-v11": 180, "unit-roller485-lite": 90 };
// The AtomS3U's file has its USB plug, which somebody added to the shell, in the opening of the Grove socket: it goes to the other end.
const turned = (deg: number, x: number, y: number): [number, number] => (deg === 90 ? [-y, x] : deg === -90 ? [y, -x] : deg === 180 ? [-x, -y] : [x, y]);
interface Mesh { name: string; color: number[]; pos: number[]; tri: number[] }
type Box = [number, number, number, number, number, number];
const linear = (c: number) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const boxOf = (pos: number[]): Box => { const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i++) { const k = i % 3; b[k] = Math.min(b[k]!, pos[i]!); b[k + 3] = Math.max(b[k + 3]!, pos[i]!); } return b.map((x) => +x.toFixed(2)) as Box; };

/** Splits vertices where faces meet at more than 32 degrees, and gives each its normal. */
function shade(m: Mesh) {
  const n = m.tri.length / 3, face: number[][] = [], at = new Map<string, number[]>(), key = (i: number) => `${m.pos[i * 3]},${m.pos[i * 3 + 1]},${m.pos[i * 3 + 2]}`;
  for (let f = 0; f < n; f++) {
    const [a, b, c] = [0, 1, 2].map((k) => m.pos.slice(m.tri[f * 3 + k]! * 3, m.tri[f * 3 + k]! * 3 + 3)) as [number[], number[], number[]], u = [0, 1, 2].map((k) => b[k]! - a[k]!), v = [0, 1, 2].map((k) => c[k]! - a[k]!);
    face.push([u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]);
    for (let k = 0; k < 3; k++) { const s = key(m.tri[f * 3 + k]!); let l = at.get(s); if (!l) at.set(s, (l = [])); l.push(f); }
  }
  const len = face.map((v) => Math.hypot(...v) || 1), crease = Math.cos((32 * Math.PI) / 180), out: number[] = [], idx: number[] = [], seen = new Map<string, number>();
  for (let f = 0; f < n; f++) for (let k = 0; k < 3; k++) {
    const i = m.tri[f * 3 + k]!, s = key(i), own = face[f]!, sum = [0, 0, 0];
    for (const g of at.get(s)!) { const o = face[g]!; if ((own[0]! * o[0]! + own[1]! * o[1]! + own[2]! * o[2]!) / (len[f]! * len[g]!) >= crease) for (let q = 0; q < 3; q++) sum[q]! += o[q]!; }
    const l = Math.hypot(...sum) || 1, nn = sum.map((x) => Math.round((x / l) * 127)), id = `${s}|${nn}`; let to = seen.get(id);
    if (to === undefined) { seen.set(id, (to = out.length / 6)); out.push(m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!, ...nn); }
    idx.push(to);
  }
  return { out, idx, color: m.color };
}

const chunks: Uint8Array[] = []; let size = 0, triangles = 0; const put = (b: Uint8Array) => { const at = size; chunks.push(b); size += b.length; const pad = (4 - (size % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); size += pad; } return [at, b.length] as const; };
const index: Record<string, unknown> = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith(".3mf")).sort()) {
  const id = file.slice(3, -4).replaceAll("_", "-"); if (!isProduct(id)) throw new Error(`${file} is not in the catalogue`);
  const xml = new TextDecoder().decode(unzipSync(new Uint8Array(readFileSync(join(dir, file))))["3D/3dmodel.model"]!);
  const palette = [...xml.matchAll(/<base name="[^"]*" displaycolor="#(..)(..)(..)/g)].map((m) => [m[1], m[2], m[3]].map((h) => parseInt(h!, 16)));
  const meshes: Mesh[] = [];
  for (const [, head, body] of xml.matchAll(/<object ([^>]*)>(.*?)<\/object>/gs)) {
    if (!body!.includes("<vertex")) continue;
    const label = /name="([^"]*)"/.exec(head!)?.[1] ?? "", own = /の形 (\d+)/.exec(label), name = own ? `body${own[1]}` : label.split(" ").at(-1)!;
    const turn = (TURN[id] ?? 0) + (id === "atoms3u" && /^(plug|tongue)$/.test(name) ? 180 : 0), pos = [...body!.matchAll(/<vertex x="([^"]*)" y="([^"]*)" z="([^"]*)"/g)].flatMap((v) => [...turned(turn, +v[1]!, +v[2]!), +v[3]!]), tri = [...body!.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].flatMap((t) => [+t[1]!, +t[2]!, +t[3]!]);
    if (/<triangle [^>]*pid=/.test(body!)) console.warn(`${id}/${name}: colours of single triangles are not read`);
    meshes.push({ name, color: palette[+(/pindex="(\d+)"/.exec(head!)?.[1] ?? 0)]!, pos, tri });
  }
  // The PaHub's two upper sockets lie across, not along (M5Stack's photograph).
  if (id === "unit-pahub-v21") for (const m of meshes) { const b = boxOf(m.pos); if (m.name !== "grove" || b[1] < 10) continue; const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, to = Math.sign(cx) * 5.1; for (let i = 0; i < m.pos.length; i += 3) { const [x, y] = turned(90, m.pos[i]! - cx, m.pos[i + 1]! - cy); m.pos[i] = x + to; m.pos[i + 1] = y + 16.8; } }
  const live = new Set([...LIVE["*"]!, ...(LIVE[id] ?? [])]), groups = new Map<string, Mesh[]>();
  for (const m of meshes) { const g = live.has(m.name) ? m.name : "case"; (groups.get(g) ?? groups.set(g, []).get(g)!).push(m); }
  const whole = boxOf(meshes.flatMap((m) => m.pos)), scale = Math.max(...whole.map(Math.abs)) / 32767;
  const parts = [...groups].map(([name, list]) => {
    const v: number[][] = [], idx: number[] = [];
    for (const m of list) { const s = shade(m), base = v.length; for (let i = 0; i < s.out.length; i += 6) v.push([...s.out.slice(i, i + 6), ...s.color]); for (const i of s.idx) idx.push(base + i); }
    let indices = new Uint32Array(idx); const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, false);
    const data = new ArrayBuffer(count * 16), i16 = new Int16Array(data), i8 = new Int8Array(data), u8 = new Uint8Array(data);
    v.forEach((p, i) => { const to = remap[i]!; if (to >= count) return; for (let k = 0; k < 3; k++) { i16[to * 8 + k] = Math.round(p[k]! / scale); i8[to * 16 + 8 + k] = p[3 + k]!; u8[to * 16 + 12 + k] = Math.round(Math.sqrt(linear(p[6 + k]!)) * 255); } });
    triangles += indices.length / 3;
    return { name, count, indices: indices.length, box: boxOf(list.flatMap((m) => m.pos)), color: list[0]!.color, v: put(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(data), count, 16)), i: put(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(indices.buffer), indices.length, 4)) };
  });
  // Sockets: in the files a lying one opens to the front (NanoC6: to the right), a standing one upwards.
  const sockets = meshes.filter((m) => m.name === "grove").map((m) => ({ box: boxOf(m.pos), out: m.tri.length / 3 === 60 ? [0, 0, 1] : [...turned(TURN[id] ?? 0, ...(id === "nanoc6" ? [1, 0] : [0, -1]) as [number, number]), 0].map((v) => v + 0) }));
  index[id] = { scale, box: whole, parts, sockets };
}
const missing = PRODUCTS.filter((p) => !(p.id in index)); if (missing.length) throw new Error(`no model of ${missing.map((p) => p.id)}`);
writeFileSync("assets/models.bin", Buffer.concat(chunks)); writeFileSync("assets/models.json", JSON.stringify(index));
console.log(`${Object.keys(index).length} products, ${triangles} triangles, ${(size / 1024).toFixed(0)} KB`);
