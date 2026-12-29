// The 64 products as three.js objects. One file of compressed meshes (tools/models.ts); units come out in centimetres.
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { product } from "../catalog/products.ts";
import { plugsOf, screenRect, type Plug, type Rect } from "../catalog/shapes.ts";

type Six = [number, number, number, number, number, number];
interface Entry { scale: number; box: Six; parts: { name: string; count: number; indices: number; box: Six; color: number[]; v: [number, number]; i: [number, number] }[]; sockets: { box: number[]; out: string }[] }
export interface Model { root: THREE.Group; /** meshes that move or light up, by name */ live: Record<string, THREE.Mesh>; box: Six; plugs: Plug[]; screen?: Rect }

export const MM = 0.1;
const plastic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0 });
const glassy = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, metalness: 0, specularIntensity: 0.22 });
export const glow = (hex = 0) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: hex, emissiveIntensity: 1 });
let index: Record<string, Entry>, bin: Uint8Array; const cache = new Map<string, THREE.BufferGeometry>();

export async function loadModels(base: string) { const [a, b] = await Promise.all([fetch(`${base}models.json`).then((r) => r.json()), fetch(`${base}models.bin`).then((r) => r.arrayBuffer()), MeshoptDecoder.ready]); index = a; bin = new Uint8Array(b); }
export const boxOf = (id: string): Six => index[id]!.box;
function geometry(id: string, n: number): THREE.BufferGeometry {
  const key = `${id}/${n}`, had = cache.get(key); if (had) return had;
  const e = index[id]!, p = e.parts[n]!, raw = new Uint8Array(p.count * 16), idx = new Uint8Array(p.indices * 4);
  MeshoptDecoder.decodeVertexBuffer(raw, p.count, 16, bin.subarray(p.v[0], p.v[0] + p.v[1])); MeshoptDecoder.decodeIndexBuffer(idx, p.indices, 4, bin.subarray(p.i[0], p.i[0] + p.i[1]));
  const i16 = new Int16Array(raw.buffer), i8 = new Int8Array(raw.buffer), pos = new Int16Array(p.count * 4), nor = new Int8Array(p.count * 4), col = new Uint16Array(p.count * 4);
  for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) { pos[i * 4 + k] = i16[i * 8 + k]!; nor[i * 4 + k] = i8[i * 16 + 8 + k]!; const c = raw[i * 16 + 12 + k]! / 255; col[i * 4 + k] = Math.round(c * c * 65535); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 4, true)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  // Three takes four components as rgb and alpha; alpha is 1 in all of them.
  for (let i = 0; i < p.count; i++) col[i * 4 + 3] = 65535; g.setAttribute("color", new THREE.BufferAttribute(col, 4, true));
  const ids = new Uint32Array(idx.buffer); g.setIndex(new THREE.BufferAttribute(p.count < 65536 ? Uint16Array.from(ids) : ids, 1));
  const b = p.box, k = 1 / (e.scale * 32767); g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0] * k, b[1] * k, b[2] * k), new THREE.Vector3(b[3] * k, b[4] * k, b[5] * k)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  cache.set(key, g); return g;
}
/** A product with its own z axis up, in centimetres, standing on z = 0. */
export function makeModel(id: string): Model {
  const e = index[id]!, root = new THREE.Group(), live: Record<string, THREE.Mesh> = {}; let screen: Rect | undefined;
  e.parts.forEach((p, n) => {
    const m = new THREE.Mesh(geometry(id, n), /glass|lcd|lens/.test(p.name) ? glassy : plastic); m.scale.setScalar(e.scale * 32767 * MM); m.castShadow = m.receiveShadow = true; m.name = p.name; root.add(m); if (p.name !== "case") live[p.name] = m;
  });
  const s = product(id).host?.screen, face = e.parts.find((p) => p.name === "lcd") ?? e.parts.find((p) => p.name === "epd2") ?? e.parts.find((p) => p.name === "glass") ?? (s?.kind === "matrix" ? e.parts.find((p) => p.name === "led") : undefined);
  if (face && s && s.width > 1) screen = screenRect(id, face.box, s.width, s.height); else if (face && product(id).unit && face.name === "glass") screen = screenRect(id, face.box, id === "unit-oled" ? 64 : 135, id === "unit-oled" ? 128 : 240);
  return { root, live, box: e.box, plugs: plugsOf(id, e.box, e.sockets), screen };
}
/** Moves a mesh's origin, so that it turns about a point of the model (millimetres). */
export function pivot(mesh: THREE.Object3D[], at: [number, number, number]): THREE.Group {
  const g = new THREE.Group(); g.position.set(at[0] * MM, at[1] * MM, at[2] * MM); const parent = mesh[0]!.parent!; for (const m of mesh) { g.add(m); m.position.set(-at[0] * MM, -at[1] * MM, -at[2] * MM); } parent.add(g); return g;
}
