// The room: a wall with painted shapes, a birch table with a cutting mat, and two bookcases with all 64 products.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GROUPS, PRODUCTS, type Group, type Product } from "../catalog/products.ts";
import type { Rect } from "../catalog/shapes.ts";
import { boxOf, makeModel, MM, type Model } from "./models.ts";

export const INK = "#1d1b16", TINT: Record<Group, string> = { core: "#ffc933", stick: "#ff7a55", atom: "#8fd3bd", tool: "#f4a9b4", stamp: "#c9b48f", unit: "#fff3d6", base: "#7fb2d6" };
const CELL = { w: 7.4, h: 7, d: 7.4 }, BOTTOM = 1.2, BACK = -33;
export const SHELF_FRONT = BACK + CELL.d + 0.4;
export const CASES = { boards: { x: -52.5, columns: 8 }, units: { x: 13, columns: 5 } } as const;
export const caseBounds = (c: keyof typeof CASES) => { const k = CASES[c]; return { x0: k.x, x1: k.x + k.columns * CELL.w, y0: 0, y1: BOTTOM + 5 * CELL.h + 1.4 }; };

/** Seeded, so that the grain is the same on every visit. */
const noise = (s: number) => { let a = s; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; };
export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function wood(base: string, dark: string, seed: number, w = 1024, h = 512) { return paint(w, h, (c) => { const r = noise(seed); c.fillStyle = base; c.fillRect(0, 0, w, h); c.strokeStyle = dark; for (let i = 0; i < 150; i++) { const y = r() * h, a = r() * 9, f = 0.002 + r() * 0.004, p = r() * 9; c.globalAlpha = 0.03 + r() * 0.07; c.lineWidth = 0.6 + r() * 2.2; c.beginPath(); for (let x = 0; x <= w; x += 16) c.lineTo(x, y + Math.sin(x * f + p) * a); c.stroke(); } }); }
const mat = (color: THREE.ColorRepresentation, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...more });
export const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, r = 0.25) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b; };

export interface ShelfItem { product: Product; group: THREE.Group; proxy: THREE.Mesh; home: THREE.Vector3; model: Model; scale: number; lift: number; pop: number }
export interface Scenery { items: ShelfItem[]; proxies: THREE.Mesh[] }

const inOrder = (groups: Group[]) => groups.flatMap((g) => PRODUCTS.filter((p) => p.group === g));
/** Things on the shelf are switched on too: each screen has a face. */
const faces = new Map<number, THREE.MeshBasicMaterial>(), GROUNDS = ["#ffc933", "#ff7a59", "#8fd3bd", "#f4a9b4", "#fff3d6"];
function shelfFace(r: Rect, paper: boolean, n: number): THREE.Mesh {
  const key = paper ? 9 : (n * 3) % GROUNDS.length; let m = faces.get(key);
  if (!m) { m = new THREE.MeshBasicMaterial({ toneMapped: false, map: paint(128, 128, (c) => { c.fillStyle = paper ? "#dfe0d8" : GROUNDS[key]!; c.fillRect(0, 0, 128, 128); c.fillStyle = c.strokeStyle = INK; for (const x of [42, 86]) { c.beginPath(); c.ellipse(x, 56, 7, key % 2 ? 11 : 8, 0, 0, 7); c.fill(); } c.lineWidth = 6; c.lineCap = "round"; c.beginPath(); if (key === 3) c.arc(64, 86, 7, 0, 7); else c.arc(64, 72, 16, 0.35, Math.PI - 0.35); c.stroke(); }) }); faces.set(key, m); }
  const w = r.w * MM, h = r.h * MM, g = r.round ? new THREE.CircleGeometry(w / 2, 48) : new THREE.PlaneGeometry(w, h), uv = g.getAttribute("uv"), pos = g.getAttribute("position"), k = Math.min(w, h);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / k, 0.5 + pos.getY(i) / k);
  const f = new THREE.Mesh(g, m); f.position.set(r.x * MM, r.y * MM, r.z * MM + 0.02); return f;
}
export function buildScenery(scene: THREE.Scene): Scenery {
  // ---- wall
  const wall = paint(2048, 1024, (c) => {
    c.fillStyle = "#f2e4c9"; c.fillRect(0, 0, 2048, 1024); const disc = (x: number, y: number, r: number, f: string) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    disc(1660, 250, 250, "#ff8a63"); disc(330, 210, 170, "#ffd257"); c.strokeStyle = "#9ad4c0"; c.lineWidth = 62; for (const r of [150, 260, 370]) { c.beginPath(); c.arc(1010, 330, r, Math.PI, 2 * Math.PI); c.stroke(); }
    c.fillStyle = "#e7d3ae"; c.fillRect(0, 640, 2048, 384); c.fillStyle = "#1d1b16"; for (const [x, y] of [[560, 120], [610, 170], [560, 220], [1400, 110], [1350, 160], [1400, 210]] as const) { c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill(); }
  });
  const w = new THREE.Mesh(new THREE.PlaneGeometry(260, 130), new THREE.MeshStandardMaterial({ map: wall, roughness: 0.95 })); w.position.set(0, 40, BACK - 0.6); w.receiveShadow = true; scene.add(w);
  // ---- table
  const top = wood("#e9c998", "#a8773c", 7), table = box(150, 4, 78, new THREE.MeshStandardMaterial({ map: top, roughness: 0.6 }), 0, -2.3, 4, 1.1); scene.add(table);
  const matte = paint(1536, 1024, (c) => {
    c.fillStyle = "#2f7d68"; c.fillRect(0, 0, 1536, 1024); c.strokeStyle = "#8fd3bd"; const s = 1536 / 60; for (let i = 0; i <= 60; i++) { c.globalAlpha = i % 5 ? 0.12 : 0.42; c.lineWidth = i % 5 ? 1 : 2; c.beginPath(); c.moveTo(i * s, s * 1.5); c.lineTo(i * s, 1024 - s * 1.5); c.stroke(); if (i <= 40) { c.beginPath(); c.moveTo(s * 1.5, i * s); c.lineTo(1536 - s * 1.5, i * s); c.stroke(); } }
    c.globalAlpha = 0.7; c.font = "600 17px 'JetBrains Mono', monospace"; c.fillStyle = "#b9ead8"; for (let i = 5; i < 60; i += 5) c.fillText(String(i), i * s + 5, 1024 - 14); c.globalAlpha = 0.95; c.font = "800 34px 'Bricolage Grotesque', sans-serif"; c.fillText("Pocket Toybox", 52, 72); c.globalAlpha = 0.6; c.font = "500 17px 'JetBrains Mono', monospace"; c.fillText("1 square = 1 cm", 53, 100);
  });
  const mg = new RoundedBoxGeometry(60, 0.3, 40, 3, 0.14), pad = new THREE.Mesh(mg, [mat("#2a6f5d"), mat("#2a6f5d"), new THREE.MeshStandardMaterial({ map: matte, roughness: 0.9 }), mat("#2a6f5d"), mat("#2a6f5d"), mat("#2a6f5d")]); pad.position.set(0, -0.15, 4); pad.receiveShadow = true; scene.add(pad);
  // ---- bookcases
  const birch = new THREE.MeshStandardMaterial({ map: wood("#efd6ab", "#b5854a", 21, 512, 512), roughness: 0.68 }), items: ShelfItem[] = [], proxies: THREE.Mesh[] = [], shade = paint(128, 128, (c) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, 128, 128); for (const [x0, y0, x1, y1, a] of [[0, 0, 0, 60, 0.5], [0, 0, 26, 0, 0.32], [128, 0, 102, 0, 0.32], [0, 128, 0, 104, 0.36]] as const) { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, `rgba(70,40,10,${a})`); g.addColorStop(1, "rgba(70,40,10,0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
  });
  const fill = (at: keyof typeof CASES, products: Product[]) => {
    const { x, columns } = CASES[at], width = columns * CELL.w, height = 5 * CELL.h, boards: THREE.BufferGeometry[] = [], backs: THREE.BufferGeometry[] = [], add = (bw: number, bh: number, bd: number, px: number, py: number, pz: number) => { const g = new RoundedBoxGeometry(bw, bh, bd, 2, 0.12); g.translate(px, py, pz); boards.push(g); };
    const zc = BACK + CELL.d / 2;
    for (let r = 0; r <= 5; r++) add(width + 0.9, r ? 0.42 : 0.6, CELL.d + 0.5, x + width / 2, BOTTOM + r * CELL.h, zc);
    for (let c = 0; c <= columns; c++) add(c && c < columns ? 0.3 : 0.6, height + 0.3, CELL.d, x + c * CELL.w, BOTTOM + height / 2, zc);
    add(1.2, 1.4, 5, x + 1, 0.55, zc); add(1.2, 1.4, 5, x + width - 1, 0.55, zc);
    const frame = new THREE.Mesh(mergeGeometries(boards)!, birch); frame.castShadow = frame.receiveShadow = true; scene.add(frame);
    const wide = columns * 512, names = paint(wide, 5 * 64, (c) => { c.fillStyle = "#fff8e8"; c.fillRect(0, 0, wide, 320); const cw = 512; for (let i = 0; i < products.length; i++) { const p = products[i]!, cx = (i % columns) * cw, cy = Math.floor(i / columns) * 64; c.fillStyle = TINT[p.group]; c.fillRect(cx, cy, 16, 64); c.fillStyle = INK; let px = 46; const t = p.name.replace("Unit ", ""); do c.font = `700 ${px--}px 'Bricolage Grotesque', sans-serif`; while (c.measureText(t).width > cw - 60); c.textBaseline = "middle"; c.fillText(t, cx + 36, cy + 35); } });
    for (let r = 0; r < 5; r++) { const g = new THREE.PlaneGeometry(width - 0.2, 0.86), uv = g.getAttribute("uv"); for (let i = 0; i < 4; i++) uv.setY(i, 1 - (r + 1 - uv.getY(i)) / 5); const lip = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: names, roughness: 0.9 })); lip.position.set(x + width / 2, BOTTOM + (4 - r) * CELL.h + 0.06, SHELF_FRONT - 0.09); scene.add(lip); }
    products.forEach((p, i) => {
      const c = i % columns, r = 4 - Math.floor(i / columns), cx = x + (c + 0.5) * CELL.w, floor = BOTTOM + r * CELL.h + 0.46, back = new THREE.PlaneGeometry(CELL.w - 0.2, CELL.h - 0.3), tint = new THREE.Color(TINT[p.group]);
      back.translate(cx, floor + CELL.h / 2 - 0.3, BACK + 0.12); back.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => tint.toArray()).flat(), 3)); backs.push(back);
      const b = boxOf(p.id), size = Math.max(b[3] - b[0], b[4] - b[1]) * MM, scale = Math.min(1.9, 5.3 / size, (4.9 / size) ** 0.62 * (size < 5.6 ? 1 : 0.92)), model = makeModel(p.id), group = new THREE.Group(), lean = new THREE.Group();
      lean.rotation.x = -0.2; lean.add(model.root); model.root.position.set(-((b[0] + b[3]) / 2) * MM, -b[1] * MM, 0); group.add(lean); group.scale.setScalar(scale); group.position.set(cx, floor, BACK + 2.4); scene.add(group);
      if (model.screen) model.root.add(shelfFace(model.screen, /paper|ink/.test(p.id), i));
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(CELL.w - 0.4, CELL.h - 0.5, 5)); proxy.position.set(cx, floor + CELL.h / 2 - 0.3, SHELF_FRONT - 3); proxy.visible = false; proxy.updateMatrixWorld(); scene.add(proxy); proxies.push(proxy);
      const item: ShelfItem = { product: p, group, proxy, home: group.position.clone(), model, scale, lift: 0, pop: 1 }; proxy.userData.item = item; items.push(item);
    });
    const bm = new THREE.Mesh(mergeGeometries(backs)!, new THREE.MeshStandardMaterial({ map: shade, vertexColors: true, roughness: 0.95 })); bm.receiveShadow = true; scene.add(bm);
  };
  const boards = inOrder(["core", "stick", "base", "atom", "stamp", "tool"]); fill("boards", boards); fill("units", inOrder(["unit"]));
  if (GROUPS.reduce((n, g) => n + PRODUCTS.filter((p) => p.group === g.id).length, 0) !== items.length) throw new Error("a product is not on the shelf");
  // ---- light: the sun through a window on the left, whose bars fall on the wall
  scene.add(new THREE.HemisphereLight("#fff6e6", "#c9a077", 0.82)); const sun = new THREE.DirectionalLight("#ffe7c0", 3.1); sun.position.set(-62, 92, 74); sun.target.position.set(0, 4, -6); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -78, right: 78, top: 62, bottom: -48, near: 10, far: 240 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 5; scene.add(sun, sun.target);
  const fillLight = new THREE.DirectionalLight("#dff0ff", 0.55); fillLight.position.set(70, 40, 60); scene.add(fillLight);
  return { items, proxies };
}
