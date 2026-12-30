// The 3D room: follows the state (src/app/toybox.ts), draws it, and turns hands into calls on it.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createEffect, createRoot, createSignal, on } from "solid-js";
import { BIT, isProduct, product } from "../catalog/products.ts";
import { PARTS } from "../sim/index.ts";
import { bestSocket, parts, partAt, refusal, sockets, unplug, walk, type Gadget, type Place } from "../core/gadget.ts";
import * as toy from "../app/toybox.ts";
import { state, type Happening, type Selection } from "../app/toybox.ts";
import { hush, sound, voice, wake } from "../app/sound.ts";
import { Cable, type End } from "./cable.ts";
import { boxOf, makeModel, MM } from "./models.ts";
import { buildScenery, caseBounds, SHELF_FRONT, type ShelfItem } from "./scenery.ts";
import { badge, Thing, Toy, type Handle } from "./things.ts";

export type View = "all" | "table" | "boards" | "units" | "gadget";
export const [hover, setHover] = createSignal<{ title: string; line: string; x: number; y: number } | undefined>();
export const [view, setView] = createSignal<View>("all");
interface Flight { model: THREE.Group; from: THREE.Vector3; fromQ: THREE.Quaternion; fromS: number; to: THREE.Vector3; t: number; long: number; done(): void }
interface Hold { move(e: PointerEvent): void; up(e: PointerEvent, still: boolean): void }
/** A plugged unit turns its socket to where its cable comes from. The ones that are read, or have a left and a right, stay straight; a hub in front of its board looks back at it. */
const STRAIGHT = /oled|lcd|joystick|hub|8servos|imu|roller|hbridge/;
const facing = (id: string, at: Place, from: Place): Place => [at[0], at[1], /pahub/.test(id) && at[1] > from[1] + 3 ? 180 : STRAIGHT.test(id) ? 0 : THREE.MathUtils.clamp((from[0] - at[0]) * 22, -76, 76)];
const V = THREE.Vector3, flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

export class Room {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 500);
  private readonly items: ShelfItem[]; private readonly shelfProxies: THREE.Mesh[]; private readonly things = new Map<string, Thing>(); private readonly cables = new Map<string, { cable: Cable; ends: () => [End, End] }>(); readonly toys: Toy[];
  private readonly flights: Flight[] = []; private readonly sparks: { mesh: THREE.Mesh; v: THREE.Vector3; t: number }[] = []; private readonly badges: THREE.Sprite[] = []; private readonly ring: THREE.Mesh; private ringKey = "";
  private readonly ray = new THREE.Raycaster(); private readonly pointers = new Map<number, { x: number; y: number }>(); private held: Hold | undefined; private down = { x: 0, y: 0, moved: false, id: -1 }; private over: ShelfItem | undefined; private overThing: Thing | undefined; private dirty = 3; private shadows = true; private last = 0; private airAt = 0;
  // Where the camera is and where it goes: a point it looks at, distance, and two angles.
  private cam = { x: 0, y: 14, z: -10, d: 190, a: 0, b: 0.32 }; private aim = { ...this.cam }; private pull = 5; private inset = 0;
  active = true; readonly stats = { frames: 0, draws: 0 };

  constructor(readonly canvas: HTMLCanvasElement) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02;
    this.scene.background = new THREE.Color("#f2e4c9"); const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.32; pm.dispose();
    const s = buildScenery(this.scene); this.items = s.items; this.shelfProxies = s.proxies;
    this.toys = [new Toy("lamp", -44, -12), new Toy("candle", 40, -8), new Toy("duck", 33, 9), new Toy("ice", 42, 6)]; for (const t of this.toys) this.scene.add(t.root);
    this.ring = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: "#ffc933", toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false })); this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.025; this.ring.visible = false; this.scene.add(this.ring);
    this.bind(); this.follow(); this.look("all"); Object.assign(this.cam, this.aim, { d: this.aim.d * 1.25, b: 0.12 });
    toy.listeners.add((h) => this.happened(h));
  }
  poke(shadows = false) { this.dirty = Math.max(this.dirty, 2); if (shadows) this.shadows = true; }

  // ---- following the state ----------------------------------------------------
  private follow() {
    createRoot(() => {
      createEffect(() => {
        const want = new Map<string, { id: string; at: Place; ref: { gadget?: string; part?: string; loose?: string } }>();
        for (const g of state.gadgets) { want.set(g.id, { id: g.host, at: [...g.at], ref: { gadget: g.id } }); if (g.base) want.set(`${g.id}/base`, { id: g.base, at: [...g.at], ref: { gadget: g.id } }); for (const { part: p, path } of walk(g.rig)) want.set(`${g.id}:${p.id}`, { id: p.product, at: facing(p.product, g.places[p.id] ?? g.at, path.includes("/") ? (g.places[partAt(g.rig, path.split("/").slice(0, -1).join("/"))?.id ?? ""] ?? g.at) : g.at), ref: { gadget: g.id, part: p.id } }); }
        for (const l of state.loose) want.set(l.id, { id: l.product, at: [...l.at], ref: { loose: l.id } });
        for (const [k, t] of this.things) if (!want.has(k) || want.get(k)!.id !== t.product.id) { t.dispose(); this.things.delete(k); }
        for (const [k, w] of want) { let t = this.things.get(k); if (!t) { t = new Thing(w.id, w.ref); t.setPlace(w.at, true); t.hop = 0.8; this.things.set(k, t); this.scene.add(t.root); } else if (this.grabbed !== t) t.setPlace(w.at); }
        for (const g of state.gadgets) { const t = this.things.get(g.id)!, b = g.base; t.lifted = b ? (boxOf(b)[5] - 3.4) * MM : 0; } this.wire(); this.poke(true);
      });
      createEffect(() => { for (const g of state.gadgets) for (const p of parts(g)) { const s = state.runs[g.id]?.shown[p.id]; if (s) void JSON.stringify([s.light, s.lights, s.spin, s.angle, s.angles, s.tone, s.on, s.screen?.version]); this.things.get(`${g.id}:${p.id}`)?.shown(s); } this.voices(); this.poke(); });
      createEffect(() => { for (const g of state.gadgets) for (const p of parts(g)) for (const c of PARTS[p.product]?.controls ?? []) { const v = g.worlds[p.id]?.[c.id] ?? c.initial, t = this.things.get(`${g.id}:${p.id}`); if (!t) continue; if (c.kind === "slider" && p.product === "unit-angle") t.world("slider", ((v as number) - 0.5) * 4.7); else if (c.kind === "dial" || c.kind === "stick" || c.kind === "tilt") t.world(c.kind, v); else if (c.kind === "press") t.hold(c.id === "pressed" ? "press" : c.id, !!v); } this.poke(true); });
      createEffect(on(() => [state.selected, state.gadgets.map((g) => [...g.at, ...Object.values(g.places).flat()].join()).join(";"), state.loose.length] as const, () => this.outline()));
      createEffect(on(() => state.muted, () => this.voices()));
    });
  }
  private voices() { const keep = new Set<string>(); if (!state.muted) for (const g of state.gadgets) for (const [id, s] of Object.entries(state.runs[g.id]?.shown ?? {})) { const k = `${g.id}:${id}`; if (s.tone) { keep.add(k); voice(k, s.tone, 0.07); } else if (s.spin) { keep.add(k); voice(k, 40 + Math.min(12, Math.abs(s.spin)) * 9, 0.012, "sawtooth"); } } hush(keep); }
  private thing(gid: string, part?: string) { return this.things.get(part ? `${gid}:${part}` : gid); }
  /** The number of a socket on its model: hosts by port, hubs by socket after their own plug. */
  private plugOf(g: Gadget, path: string): { thing: Thing; n: number } | undefined { const s = path.split("/"), last = s.pop()!; if (!s.length) { const t = this.thing(g.id); return t && { thing: t, n: product(g.host).host!.ports.findIndex((p) => p.name === last) }; } const owner = partAt(g.rig, s.join("/")), t = owner && this.thing(g.id, owner.id); return t && { thing: t, n: 1 + product(owner!.product).unit!.sockets!.indexOf(last) }; }
  private wire() {
    const want = new Set<string>(); for (const g of state.gadgets) for (const { part, path } of walk(g.rig)) { const k = `${g.id}:${part.id}`, from = this.plugOf(g, path), to = this.thing(g.id, part.id); if (!from || !to) continue; want.add(k); let c = this.cables.get(k); if (!c) { c = { cable: new Cable(), ends: () => [from.thing.end(from.n), to.end(0)] }; this.cables.set(k, c); this.scene.add(c.cable.group); } c.ends = () => [from.thing.end(from.n), to.end(0)]; }
    for (const [k, c] of this.cables) if (!want.has(k)) { c.cable.dispose(); this.cables.delete(k); }
  }
  private keyOf(s: Selection) { return !s ? undefined : s.kind === "loose" ? s.id : s.kind === "board" ? s.gadget : `${s.gadget}:${s.part}`; }
  private outline() {
    const t = this.things.get(this.keyOf(state.selected) ?? ""); this.ring.visible = !!t; this.poke(); if (!t) return; const [w, h] = [t.half[0] + 0.7, t.half[1] + 0.7], key = `${w},${h}`;
    if (key !== this.ringKey) { this.ringKey = key; const rr = (a: number, b: number, r: number) => { const s = new THREE.Shape(); s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); return s; }; const out = rr(w, h, 0.9); out.holes.push(rr(w - 0.24, h - 0.24, 0.7)); this.ring.geometry.dispose(); this.ring.geometry = new THREE.ShapeGeometry(out, 10); }
  }
  private happened(h: Happening) {
    if (h.t === "plugged") { const g = toy.gadget(h.gadget), p = g && [...walk(g.rig)].find((x) => x.part.id === h.part), at = p && this.plugOf(g, p.path)?.thing.end(this.plugOf(g, p.path)!.n).at; if (at) this.burst(at, "#ffc933"); const t = this.thing(h.gadget, h.part); if (t) t.hop = 0.6; }
    else if (h.t === "refused") { const t = this.thing(h.gadget); if (t) t.hop = 0.35; } this.poke(true);
  }
  private burst(at: THREE.Vector3, color: string) { for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.05), new THREE.MeshBasicMaterial({ color: i % 3 ? color : i % 2 ? "#ff6b4a" : "#8fd3bd" })); m.position.copy(at); this.scene.add(m); const a = (i / 14) * 6.28; this.sparks.push({ mesh: m, v: new V(Math.cos(a) * 5, 8 + (i % 4) * 1.6, Math.sin(a) * 5), t: 0 }); } }

  // ---- finding room on the table --------------------------------------------------
  private rects(skip?: string) { const out = this.toys.map((t) => [t.goal.x, t.goal.z, 3, 3] as const) as (readonly [number, number, number, number])[]; for (const [k, t] of this.things) if (k !== skip) out.push([t.goal.x, t.goal.z, ...t.extent]); return out; }
  freeFor(id: string, near: [number, number], prefer: "round" | "front" = "round", skip?: string): Place {
    const b = boxOf(id), w = ((b[3] - b[0]) / 2) * MM, h = ((b[4] - b[1]) / 2) * MM, all = this.rects(skip); let best: Place = [near[0], near[1], 0], cost = Infinity;
    for (let dx = -34; dx <= 34; dx += 0.5) for (let dz = -20; dz <= 20; dz += 0.5) { const x = near[0] + dx, z = near[1] + dz; if (Math.abs(x) + w > 52 || z - h < -20 || z + h > 25) continue; if (all.some(([ox, oz, ow, oh]) => Math.abs(x - ox) < w + ow + 1.6 && Math.abs(z - oz) < h + oh + 1.6)) continue; const c = Math.abs(dx) + Math.abs(dz) * 1.15 + (prefer === "front" && dz < 0 ? 4 - dz * 0.6 : 0) + (Math.abs(x) + w > 30 ? 6 : 0); if (c < cost) { cost = c; best = [x, z, 0]; } }
    return best;
  }
  /** Room for a whole gadget: its box, moved until it overlaps nothing. */
  spotForGadget(g: Gadget): Place {
    const r: [number, number, number, number][] = [[0, 0, 0, 0]]; const add = (id: string, p: Place) => { const b = boxOf(id); r.push([p[0] - g.at[0], p[1] - g.at[1], ((b[3] - b[0]) / 2) * MM, ((b[4] - b[1]) / 2) * MM]); }; add(g.host, g.at); for (const p of parts(g)) add(p.product, g.places[p.id] ?? g.at);
    // Whole gadgets keep clear of whole gadgets, or cables would cross.
    const around = (l: (readonly [number, number, number, number])[]) => [Math.min(...l.map((q) => q[0] - q[2])), Math.min(...l.map((q) => q[1] - q[3])), Math.max(...l.map((q) => q[0] + q[2])), Math.max(...l.map((q) => q[1] + q[3]))] as const, mine = around(r), others = state.gadgets.map((o) => around([o.host, ...parts(o).map((q) => q.id)].map((k, i) => this.thing(o.id, i ? k : undefined)).filter((t) => !!t).map((t) => [t!.goal.x, t!.goal.z, ...t!.extent] as const))).filter((q) => Number.isFinite(q[0]));
    let best: Place = [0, 3, 0], cost = Infinity;
    for (let x = -46; x <= 46; x += 1) for (let z = -16; z <= 22; z += 1) {
      const a = [x + mine[0], z + mine[1], x + mine[2], z + mine[3]] as const; let c = Math.hypot(x, (z - 3) * 2.4) * 0.25 + 40 * (Math.max(0, -53 - a[0]) + Math.max(0, a[2] - 53) + Math.max(0, -20 - a[1]) + Math.max(0, a[3] - 25));
      for (const o of others) { const w = Math.min(a[2], o[2]) - Math.max(a[0], o[0]) + 2.5, h = Math.min(a[3], o[3]) - Math.max(a[1], o[1]) + 2.5; if (w > 0 && h > 0) c += 5 + w * h; } if (c < cost) { cost = c; best = [x, z, 0]; }
    }
    return best;
  }

  // ---- taking things from the shelf ---------------------------------------------------
  /** A product comes to the table: a board starts a gadget, a unit plugs itself in where it fits. */
  take(id: string, drop?: [number, number]) {
    const p = product(id), g = toy.active(), item = this.items.find((i) => i.product.id === id)!; wake();
    if (p.base) { if (!g || product(g.host).group !== "atom" || /nanoc6|atoms3u/.test(g.host)) { toy.toast(`${p.name} clips under a 24 mm Atom. Pick an Atom first`, "no"); sound("no"); return; } const t = this.thing(g.id)!; this.fly(item, t.goal.x, t.goal.z, () => { toy.setBase(g.id, id); this.burst(new V(t.goal.x, 1, t.goal.z), "#8fd3bd"); }); this.look("table"); return; }
    if (p.host) { const at = drop ? this.freeFor(id, drop) : this.freeFor(id, state.gadgets.length ? [0, 2] : [0, 0]); if (state.gadgets.length >= 6) { toy.addBoard(id, at); return; } this.fly(item, at[0], at[1], () => { const n = toy.addBoard(id, at); if (n) this.look("gadget"); }); if (view() !== "table" && view() !== "gadget") this.look("table"); return; }
    if (!g) { const at = this.freeFor(id, drop ?? [0, 4]); this.fly(item, at[0], at[1], () => { toy.dropLoose(id, at); toy.toast("Now pick a board to plug it into"); }); this.look("table"); return; }
    const to = bestSocket(g, id), base = "path" in to ? this.plugOf(g, to.path)! : undefined, from = drop ?? (base ? ((e) => [e.x + base.thing.root.position.x * 0, e.z + 3] as [number, number])(base.thing.end(base.n).at) : [g.at[0], g.at[1] + 6]), at = this.freeFor(id, from, "front");
    if (!("path" in to)) { this.fly(item, at[0], at[1], () => { toy.dropLoose(id, at); toy.toast(to.why, "no"); sound("no"); }); return; }
    this.fly(item, at[0], at[1], () => { if (!toy.plugIn(g.id, id, undefined, at)) toy.dropLoose(id, at); }); if (view() === "units" || view() === "boards" || view() === "all") this.look("gadget");
  }
  private fly(item: ShelfItem, x: number, z: number, done: () => void) {
    const model = makeModel(item.product.id), b = model.box, g = new THREE.Group(); model.root.position.set((-(b[0] + b[3]) / 2) * MM, (-(b[1] + b[4]) / 2) * MM, 0); g.add(model.root); const src = item.group.children[0]!; src.updateWorldMatrix(true, false); const q = src.getWorldQuaternion(new THREE.Quaternion()), from = src.localToWorld(new V(0, ((b[4] - b[1]) / 2) * MM, 0));
    this.scene.add(g); this.flights.push({ model: g, from, fromQ: q, fromS: item.scale, to: new V(x, 0, z), t: 0, long: 0.72, done }); item.pop = 0; sound("whoosh");
  }

  /** Puts the toy that a gadget's sensor waits for beside it: near enough to grab, too far to be felt. */
  bring(g: Gadget) {
    for (const p of parts(g)) { const n = /tof|ultrasonic|pir/.test(p.product) ? 2 : /env|co2l/.test(p.product) ? 1 : undefined, at = g.places[p.id]; if (n === undefined || !at) continue; const o = this.toys[n]!, far = (n === 2 ? 10 : 13.5) * (at[0] < g.at[0] - 1 ? -1 : 1); o.back = far < 0; o.goal = { x: THREE.MathUtils.clamp(at[0] + far, -50, 50), z: Math.min(22, at[1] + (n === 2 ? 1 : 3)) }; this.poke(true); }
  }

  // ---- camera ---------------------------------------------------------------------------
  /** Space that a card takes at the right, as a part of the width. */
  setInset(part: number, low = 0) { if (part === this.inset && low === this.low) return; this.inset = part; this.low = low; this.resize(); }
  private low = 0;
  look(v: View, fast = false) {
    setView(v); const tan = Math.tan((this.camera.fov * Math.PI) / 360), asp = Math.max(0.3, (this.camera.aspect * (1 - this.inset))), fit = (w: number, h: number) => Math.max(w / asp, h / (1 - this.low)) / 2 / tan, a = this.aim;
    if (v === "all") Object.assign(a, { x: -1.5, y: 15.5, z: -8, d: Math.min(230, fit(105, 46) + 14), a: 0, b: 0.2 });
    else if (v === "table") Object.assign(a, { x: 0, y: 1, z: 3, d: fit(74, 38), a: 0, b: 0.82 });
    else if (v === "gadget") {
      const g = toy.active(); if (!g) { this.look("table"); return; } const bb = new THREE.Box2(), add = (t?: Thing) => { if (t) { bb.expandByPoint(new THREE.Vector2(t.goal.x - t.extent[0], t.goal.z - t.extent[1])); bb.expandByPoint(new THREE.Vector2(t.goal.x + t.extent[0], t.goal.z + t.extent[1])); } }; add(this.thing(g.id)); for (const p of parts(g)) add(this.thing(g.id, p.id)); for (const o of this.toys) if (Math.hypot(o.goal.x - g.at[0], o.goal.z - g.at[1]) < 21) { bb.expandByPoint(new THREE.Vector2(o.goal.x - 2.5, o.goal.z - 2.5)); bb.expandByPoint(new THREE.Vector2(o.goal.x + 2.5, o.goal.z + 2.5)); } const c = bb.getCenter(new THREE.Vector2()), s = bb.getSize(new THREE.Vector2()); Object.assign(a, { x: c.x, y: 0.8, z: c.y + 0.6, d: Math.max(26, fit(s.x + 9, (s.y + 8) * 0.95)), a: 0, b: 0.98 });
    } else { const b = caseBounds(v); Object.assign(a, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: SHELF_FRONT, d: fit(b.x1 - b.x0 + 6, b.y1 - b.y0 + 9), a: 0, b: 0.05 }); }
    this.pull = fast ? 9 : 4.6; this.poke();
  }
  /** Straight above the gadget: the way into the flat view. */
  dive() { this.look("gadget"); this.aim.b = 1.5; this.pull = 7; }
  resize() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; if (this.inset || this.low) this.camera.setViewOffset(w, h, (w * this.inset) / 2, (h * this.low) / 2, w, h); else this.camera.clearViewOffset(); this.camera.updateProjectionMatrix(); this.look(view()); this.poke(true); }

  // ---- hands -----------------------------------------------------------------------------
  private grabbed: Thing | undefined;
  private cast(e: { clientX: number; clientY: number }) { const r = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera); }
  private onPlane(e: { clientX: number; clientY: number }, y = 0) { this.cast(e); return this.ray.ray.intersectPlane(new THREE.Plane(new V(0, 1, 0), -y), new V()) ?? new V(); }
  private pick(e: { clientX: number; clientY: number }): { thing: Thing; handle: Handle; hit: THREE.Intersection } | { toy: Toy } | { item: ShelfItem } | undefined {
    this.cast(e); const all: THREE.Object3D[] = [...this.shelfProxies, ...this.toys.map((t) => t.proxy)]; for (const t of this.things.values()) all.push(...t.grabs);
    const hits = this.ray.intersectObjects(all, false); if (!hits.length) return undefined; const near = hits[0]!; if (near.object.userData.toy) return { toy: near.object.userData.toy }; if (near.object.userData.item) return { item: near.object.userData.item };
    // The body's box wraps the keys and knobs, so of all that is hit on this thing the most particular wins.
    const thing = near.object.userData.thing as Thing, own = hits.filter((h) => h.object.userData.thing === thing), rank = (h: THREE.Intersection) => ["body", "screen", "key", "wheel", "control"].indexOf((h.object.userData.handle as Handle).kind), hit = own.sort((a, b) => rank(b) - rank(a) || a.distance - b.distance)[0]!; return { thing, handle: hit.object.userData.handle, hit };
  }
  private bind() {
    const c = this.canvas; c.style.touchAction = "none";
    c.addEventListener("pointerdown", (e) => { wake(); this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.pointers.size > 1) { this.held = undefined; this.grabbed = undefined; return; } try { c.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ } this.down = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }; this.held = e.button === 0 || e.pointerType === "touch" ? this.grasp(e) : this.orbit(e.button === 2); });
    c.addEventListener("pointermove", (e) => {
      const p = this.pointers.get(e.pointerId); if (!p) { this.hovering(e); return; }
      if (this.pointers.size === 2) { const o = [...this.pointers].find(([k]) => k !== e.pointerId)![1], was = Math.hypot(p.x - o.x, p.y - o.y), is = Math.hypot(e.clientX - o.x, e.clientY - o.y); this.zoom(was / Math.max(1, is)); this.pan(((e.clientX - p.x) / 2), ((e.clientY - p.y) / 2)); p.x = e.clientX; p.y = e.clientY; return; }
      if (!this.down.moved && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 5) this.down.moved = true; this.held?.move(e); p.x = e.clientX; p.y = e.clientY;
    });
    const up = (e: PointerEvent) => { if (!this.pointers.delete(e.pointerId)) return; if (e.pointerId !== this.down.id) return; const h = this.held; this.held = undefined; h?.up(e, !this.down.moved); this.poke(true); }; c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up); c.addEventListener("pointerleave", () => { setHover(undefined); this.over = this.overThing = undefined; }); c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("wheel", (e) => { e.preventDefault(); const w = this.pick(e); if (w && "thing" in w && (w.handle.kind === "wheel" || (w.handle.kind === "control" && w.handle.control === "dial")) && !e.ctrlKey) { this.notch(w.thing, w.handle, e.deltaY > 0 ? 1 : -1); return; } this.zoom(Math.exp(THREE.MathUtils.clamp(e.deltaY, -80, 80) * 0.0022)); }, { passive: false });
  }
  private wheelRest = 0;
  private notch(t: Thing, h: Handle, by: number) { const now = performance.now(); if (now - this.wheelRest < 55) return; this.wheelRest = now; if (h.kind === "wheel") this.turnWheel(t, by); else if (t.ref.part) { const v = (toy.worldOf(t.ref.gadget!, t.ref.part, "turn") as number) ?? 0; toy.setWorld(t.ref.gadget!, t.ref.part, "turn", v + by); sound("key"); } }
  private turnWheel(t: Thing, by: number) { t.wheel(by); for (let i = 0; i < Math.abs(by); i++) toy.run(t.ref.gadget!)?.turnWheel(by > 0 ? BIT.down : BIT.up); sound("key"); this.poke(true); }
  private zoom(k: number) { this.aim.d = THREE.MathUtils.clamp(this.aim.d * k, 14, 240); this.pull = 12; this.poke(); }
  private pan(dx: number, dy: number) { const k = (this.aim.d * 2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.canvas.clientHeight, a = this.aim; a.x = THREE.MathUtils.clamp(a.x - dx * k, -56, 56); if (a.b < 0.4) a.y = THREE.MathUtils.clamp(a.y + dy * k, 0, 40); else a.z = THREE.MathUtils.clamp(a.z - (dy * k) / Math.sin(a.b), -30, 26); this.pull = 14; this.poke(); }
  private orbit(pan: boolean): Hold { return { move: (e) => { const p = this.pointers.get(e.pointerId)!, dx = e.clientX - p.x, dy = e.clientY - p.y; if (pan || this.aim.b < 0.12) this.pan(dx, dy); else { this.aim.a = THREE.MathUtils.clamp(this.aim.a - dx * 0.005, -0.9, 0.9); this.aim.b = THREE.MathUtils.clamp(this.aim.b + dy * 0.005, 0.13, 1.45); this.pull = 14; } this.poke(); }, up: (_e, still) => { if (still) toy.select(undefined); } }; }

  private grasp(e: PointerEvent): Hold {
    const w = this.pick(e); setHover(undefined); if (!w) return this.orbit(false);
    if ("item" in w) return this.fromShelf(w.item, e);
    if ("toy" in w) { const t = w.toy, at = this.onPlane(e), dx = t.goal.x - at.x, dz = t.goal.z - at.z; return { move: (m) => { if (!this.down.moved) return; const p = this.onPlane(m); t.lifted = 1.4; t.goal = { x: THREE.MathUtils.clamp(p.x + dx, -56, 56), z: THREE.MathUtils.clamp(p.z + dz, -22, 28) }; t.moved = performance.now(); this.poke(true); }, up: (_e, still) => { t.lifted = 0; if (still) { t.click(); sound(t.kind === "duck" ? "quack" : "key"); if (t.kind === "duck") t.moved = performance.now(); } else sound("drop"); this.poke(true); } }; }
    const { thing, handle, hit } = w, gid = thing.ref.gadget, part = thing.ref.part, r = gid ? toy.run(gid) : undefined;
    if (gid && handle.kind === "screen" && !part) {
      const h = product(thing.product.id).host!; if (!h.touch) { const k = h.keys[0]; if (k && !["stick"].includes(thing.product.group)) return this.holdKey(thing, k.id); return this.body(thing, e); }
      toy.select({ kind: "board", gadget: gid }); const s = thing.panel!, at = (uv: THREE.Vector2) => { const x = s.rect.round ? uv.x : uv.x, y = uv.y; return [x * h.screen.width, y * h.screen.height] as const; }, uvOf = (m: PointerEvent) => { this.cast(m); const o = this.ray.ray.clone().applyMatrix4(s.mesh.matrixWorld.clone().invert()), k = -o.origin.z / o.direction.z, x = o.origin.x + o.direction.x * k, y = o.origin.y + o.direction.y * k; return new THREE.Vector2(THREE.MathUtils.clamp(x / (s.rect.w * MM) + 0.5, 0, 0.999), THREE.MathUtils.clamp(0.5 - y / (s.rect.h * MM), 0, 0.999)); };
      r?.touch(1, "down", ...at(uvOf(e))); return { move: (m) => r?.touch(1, "move", ...at(uvOf(m))), up: (m) => r?.touch(1, "up", ...at(uvOf(m))) };
    }
    if (gid && handle.kind === "key") return this.holdKey(thing, handle.key);
    if (gid && handle.kind === "wheel") { toy.select({ kind: "board", gadget: gid }); let a = this.angle(thing, e), rest = 0; return { move: (m) => { const b = this.angle(thing, m); let d = b - a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; a = b; rest += d; const n = Math.trunc(rest / (Math.PI / 12)); if (n) { rest -= n * (Math.PI / 12); this.turnWheel(thing, n); } }, up: (_e, still) => { if (still && product(thing.product.id).host!.keys.length) this.tap(gid, BIT.a); } }; }
    if (gid && part && handle.kind === "control") {
      toy.select({ kind: "part", gadget: gid, part }); const set = (id: string, v: number | boolean | number[]) => toy.setWorld(gid, part, id, v), press = handle.id ?? "pressed";
      if (handle.control === "press") { set(press, true); sound("key"); return { move: () => {}, up: () => set(press, false) }; }
      if (handle.control === "stick") { set("stick", [0, 0]); return { move: (m) => { if (!this.down.moved) return; const x = (m.clientX - this.down.x) / 46, y = (this.down.y - m.clientY) / 46, l = Math.max(1, Math.hypot(x, y)); set("stick", [x / l, y / l]); }, up: (_e, still) => { set("stick", [0, 0]); if (still) { set("pressed", true); setTimeout(() => set("pressed", false), 160); sound("key"); } } }; }
      let a = this.angle(thing, e, hit.object), rest = 0, v = (toy.worldOf(gid, part, handle.control === "slider" ? "position" : "turn") as number) ?? 0;
      return { move: (m) => { const b = this.angle(thing, m, hit.object); let d = b - a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; a = b; if (handle.control === "slider") { v = THREE.MathUtils.clamp(v + d / 4.7, 0, 1); set("position", Math.round(v * 200) / 200); } else { rest += d; const n = Math.trunc(rest / (Math.PI / 15)); if (n) { rest -= n * (Math.PI / 15); v += n; set("turn", v); sound("key"); } } }, up: (_e, still) => { if (still && handle.control === "dial") { set("pressed", true); setTimeout(() => set("pressed", false), 140); sound("key"); } } };
    }
    return this.body(thing, e);
  }
  /** The angle of the hand about the middle of a thing, clockwise as seen from above. */
  private angle(t: Thing, e: PointerEvent, o?: THREE.Object3D) { const c = (o?.parent ?? t.root).getWorldPosition(new V()), p = this.onPlane(e, t.height); return Math.atan2(p.z - c.z, p.x - c.x); }
  private holdKey(t: Thing, key: string): Hold { const g = t.ref.gadget!, k = product(t.product.id).host!.keys.find((x) => x.id === key); if (state.selected?.kind !== "board" || state.selected.gadget !== g) toy.select({ kind: "board", gadget: g }); if (k) toy.run(g)?.press(k.bit, true); t.hold(key, true); sound("key"); this.poke(true); return { move: () => {}, up: () => { if (k) toy.run(g)?.press(k.bit, false); t.hold(key, false); this.poke(true); } }; }
  private tap(g: string, bit: number) { toy.run(g)?.press(bit, true); setTimeout(() => toy.run(g)?.press(bit, false), 90); sound("key"); }

  private fromShelf(item: ShelfItem, e: PointerEvent): Hold {
    let out: Thing | undefined; const id = item.product.id; void e; if (item.product.base) return { move: () => {}, up: (_e, still) => { if (still) this.take(id); } };
    return {
      move: (m) => { if (!this.down.moved) return; if (!out) { out = new Thing(id, {}); this.scene.add(out.root); item.pop = 0; sound("pick"); this.grabbed = out; if (item.product.unit) this.offer(id); } const p = this.onPlane(m, 2.2); out.lifted = 2.2; out.setPlace([p.x, Math.max(-20, p.z), 0], out.root.position.lengthSq() === 0); if (item.product.unit) this.lead(out, m); this.poke(true); },
      up: (m, still) => { if (still) { this.take(id); return; } if (!out) return; const p = this.onPlane(m, 2.2), snap = this.snap; this.endOffer(); this.grabbed = undefined; out.dispose(); if (p.z < -20) return; sound("drop");
        if (item.product.host) { toy.addBoard(id, this.freeFor(id, [p.x, p.z])); return; } const at = this.freeFor(id, [p.x, p.z]); if (snap?.ok) { if (!toy.plugIn(snap.gadget, id, snap.path, at)) toy.dropLoose(id, at); } else { toy.dropLoose(id, at); if (snap?.why) { toy.toast(snap.why, "no"); sound("no"); } } },
    };
  }
  private body(t: Thing, e: PointerEvent): Hold {
    const { gadget: gid, part, loose } = t.ref, id = t.product.id, sel: Selection = loose ? { kind: "loose", id: loose } : part ? { kind: "part", gadget: gid!, part } : { kind: "board", gadget: gid! }, high = part || loose ? 1.8 : 0.8, at = this.onPlane(e, high), off = [t.goal.x - at.x, t.goal.z - at.z] as const, start = { ...t.goal }; let moving = false; const followers = part || loose ? [] : [...this.things.values()].filter((x) => x.ref.gadget === gid && x !== t).map((x) => ({ x, dx: x.goal.x - start.x, dz: x.goal.z - start.z }));
    return {
      move: (m) => {
        if (!this.down.moved) return; if (!moving) { moving = true; this.grabbed = t; toy.select(sel); sound("pick"); if (part || loose) this.offer(id, gid, part); } const p = this.onPlane(m, high), x = THREE.MathUtils.clamp(p.x + off[0], -56, 56), z = THREE.MathUtils.clamp(p.z + off[1], -30, 28); t.lifted = high; t.setPlace([x, z, t.degrees]); for (const f of followers) { f.x.setPlace([x + f.dx, z + f.dz, f.x.degrees]); f.x.lifted = 0.5; } if (part || loose) this.lead(t, m); this.outline(); this.poke(true);
      },
      up: (m, still) => {
        t.lifted = 0; for (const f of followers) f.x.lifted = 0; const snap = this.snap; this.endOffer(); this.grabbed = undefined; if (still) { toy.select(sel); return; } void m; const p: Place = [t.goal.x, t.goal.z, 0];
        if (p[1] < -21) { this.back(sel); return; } sound("drop"); if (gid && !part) { const g = toy.gadget(gid)!; toy.place(sel, p); t.lifted = g.base ? (boxOf(g.base)[5] - 3.4) * MM : 0; return; }
        if (loose) { if (snap?.ok) { toy.removeLoose(loose); toy.plugIn(snap.gadget, id, snap.path, p); } else { toy.place(sel, p); if (snap?.why) { toy.toast(snap.why, "no"); sound("no"); } } return; }
        toy.place(sel, p); if (snap?.ok) { if (snap.gadget === gid) toy.replug(gid!, part!, snap.path); else { toy.pullOut(gid!, part!, false); toy.plugIn(snap.gadget, id, snap.path, p); } }
      },
    };
  }
  /** Puts something back on the shelf. */
  back(s: Selection) { if (!s) return; const t = this.things.get(this.keyOf(s)!); if (t) { const item = this.items.find((i) => i.product.id === t.product.id)!; item.pop = 0.3; } if (s.kind === "loose") toy.removeLoose(s.id); else if (s.kind === "part") toy.pullOut(s.gadget, s.part, false); else toy.remove(s.gadget); sound("whoosh"); }

  // ---- plugging ------------------------------------------------------------------------------
  private snap: { gadget: string; path: string; ok: boolean; why?: string } | undefined; private offers: { gadget: string; path: string; end: End; why?: string; sprite: THREE.Sprite; own: boolean }[] = []; private thread?: Cable;
  /** Shows every socket and whether this unit may go in. */
  private offer(id: string, from?: string, moving?: string) {
    this.endOffer(); for (const g of state.gadgets) { const rig = moving && g.id === from ? unplug(structuredClone(JSON.parse(JSON.stringify(g.rig))), moving).rig : g.rig, view = { host: g.host, rig }; for (const s of sockets(view)) { if (s.part) continue; const at = this.plugOf(g, s.path); if (!at) continue; const why = refusal(view, id, s.path), end = at.thing.end(at.n), own = !!moving && g.id === from && partAt(g.rig, s.path)?.id === moving, sprite = badge(s.path.split("/").at(-1)!, why ? "no" : own ? "free" : "ok"); sprite.position.copy(end.at).addScaledVector(end.out, 0.9).add(new V(0, 1.1, 0)); this.scene.add(sprite); this.badges.push(sprite); this.offers.push({ gadget: g.id, path: s.path, end, why, sprite, own }); } }
  }
  private lead(t: Thing, m: { clientX: number; clientY: number }) {
    let best: (typeof this.offers)[number] | undefined, d = Infinity; const e = t.end(0); for (const o of this.offers) { const s = o.sprite.position.clone().project(this.camera), r = this.canvas.getBoundingClientRect(), px = Math.hypot(r.left + ((s.x + 1) / 2) * r.width - m.clientX, r.top + ((1 - s.y) / 2) * r.height - m.clientY);
      // Near on the table, or near to the eye: from far away the table is seen flat.
      const q = Math.min(Math.hypot(o.end.at.x - e.at.x, o.end.at.z - e.at.z), px / 11); if (q < d) { d = q; best = o; } } const near = best && d < 6.5 ? best : undefined; for (const o of this.offers) o.sprite.scale.setScalar(o === near ? 2.1 : 1.5);
    this.snap = near && !near.own ? { gadget: near.gadget, path: near.path, ok: !near.why, why: near.why } : undefined; if (near && !near.why && !near.own) { if (!this.thread) { this.thread = new Cable(); this.scene.add(this.thread.group); } this.thread.set(near.end, e); this.thread.group.visible = true; } else if (this.thread) this.thread.group.visible = false;
  }
  private endOffer() { for (const b of this.badges.splice(0)) { b.removeFromParent(); b.material.map?.dispose(); b.material.dispose(); } this.offers = []; this.snap = undefined; this.thread?.dispose(); this.thread = undefined; }

  // ---- hovering -------------------------------------------------------------------------------
  private hovering(e: PointerEvent) {
    if (e.pointerType === "touch") return; const w = this.pick(e), item = w && "item" in w ? w.item : undefined, c = this.canvas.style; if (item !== this.over) { this.over = item; this.poke(true); } let cursor = "grab";
    if (item) { const p = item.product; setHover({ title: p.name, line: p.line, x: e.clientX, y: e.clientY }); cursor = "pointer"; } else if (w && "toy" in w) { setHover({ title: w.toy.name, line: w.toy.line, x: e.clientX, y: e.clientY }); cursor = "grab"; }
    else if (w && "thing" in w) { const k = w.handle.kind; cursor = k === "body" ? "grab" : "pointer"; setHover(k === "body" || k === "wheel" || k === "control" ? { title: w.thing.product.name, line: k === "wheel" ? "Turn it, or scroll" : k === "control" ? "Go on, touch it" : "Drag to move, click for its card", x: e.clientX, y: e.clientY } : undefined); } else setHover(undefined); c.cursor = cursor;
  }

  // ---- the air: toys change what the sensors feel ------------------------------------------------
  private readonly sensed = new Map<string, string>();
  private air(now: number) {
    if (now - this.airAt < 90) return; this.airAt = now; const [lamp, candle, duck, ice] = this.toys as [Toy, Toy, Toy, Toy], r = Math.round;
    for (const g of state.gadgets) for (const p of parts(g)) {
      const t = this.thing(g.id, p.id); if (!t || !PARTS[p.product]) continue; const key = `${g.id}:${p.id}`, at = t.root.position, far = (o: Toy) => Math.hypot(o.root.position.x - at.x, o.root.position.z - at.z), near = (o: Toy, reach: number) => (o.on ? Math.max(0, 1 - Math.max(0, far(o) - 3) / reach) ** 2 : 0); const out: Record<string, number | boolean | number[]> = {};
      if (p.product === "unit-env-iii" || p.product === "unit-co2l") { const c = near(candle, 17), i = near(ice, 17), l = near(lamp, 9); out.temperature = r((23 + c * 26 + l * 5 - i * 19) * 2) / 2; out.humidity = r(45 - c * 18 + i * 32); if (p.product === "unit-co2l") out.co2 = r((620 + c * 2600) / 10) * 10; }
      else if (p.product === "unit-light") out.light = r(Math.min(1, 0.34 + near(lamp, 40) * 0.66 + near(candle, 20) * 0.35) * 100) / 100;
      // They look up from the board: what is held over them, or beside them, sends the light back.
      else if (/tof|ultrasonic/.test(p.product)) { const d = far(duck), max = PARTS[p.product]!.controls[0]!.max!; out.distance = d < 30 ? Math.max(30, r(((d - 2.4) * 10) / 5) * 5) : Math.min(max, 900); }
      else if (p.product === "unit-pir") out.motion = now - duck.moved < 700 && far(duck) < 34; else if (p.product === "unit-color") { const near1 = [[duck, [255, 207, 46]], [candle, [255, 150, 50]], [ice, [190, 230, 250]], [lamp, [226, 84, 58]]].map(([o, c]) => ({ d: far(o as Toy), c: c as number[] })).sort((a, b) => a.d - b.d)[0]!; out.color = near1.d < 9 ? near1.c : [47, 125, 104]; } else continue;
      // Only what the toys change is written, so that a slider somebody moved stays where it is until a toy comes by.
      const k = JSON.stringify(out), was = this.sensed.get(key); if (was === undefined) { this.sensed.set(key, k); const strong = [candle, ice, lamp, duck].some((o) => far(o) < 12); if (!strong) continue; } else if (k === was) continue; this.sensed.set(key, k); const before = was ? JSON.parse(was) : {}; for (const [id, v] of Object.entries(out)) if (JSON.stringify(before[id]) !== JSON.stringify(v)) toy.setWorld(g.id, p.id, id, v);
    }
  }

  // ---- every frame ---------------------------------------------------------------------------------
  frame(now: number) {
    if (!this.active) { this.last = now; return; } const dt = Math.min(0.05, (now - this.last) / 1000), time = now / 1000; this.last = now; let moving = false, casts = false;
    const c = this.cam, a = this.aim, k = 1 - Math.exp(-dt * this.pull); for (const f of ["x", "y", "z", "d", "a", "b"] as const) { const d = a[f] - c[f]; if (Math.abs(d) > 0.0006) { c[f] += d * k; moving = true; } else c[f] = a[f]; }
    this.camera.position.set(c.x + Math.sin(c.a) * Math.cos(c.b) * c.d, c.y + Math.sin(c.b) * c.d, c.z + Math.cos(c.a) * Math.cos(c.b) * c.d); this.camera.lookAt(c.x, c.y, c.z);
    for (const i of this.items) { const up = i === this.over ? 1 : 0, d = up - i.lift; if (Math.abs(d) > 0.002) { i.lift += d * (1 - Math.exp(-dt * 13)); casts = true; } else i.lift = up; if (i.pop < 1) { i.pop = Math.min(1, i.pop + dt * 1.5); casts = true; } const s = i.pop < 0.45 ? 0.001 : ((x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2)((i.pop - 0.45) / 0.55); i.group.scale.setScalar(Math.max(0.001, s * i.scale * (1 + i.lift * 0.09))); i.group.position.set(i.home.x, i.home.y + i.lift * 0.35, i.home.z + i.lift * 1.7); i.group.rotation.y = i.lift ? Math.sin(time * 3.4) * 0.22 * i.lift : 0; if (i.lift > 0.01) casts = true; }
    for (let n = this.flights.length - 1; n >= 0; n--) { const f = this.flights[n]!; f.t = Math.min(1, f.t + dt / f.long); const e = f.t * f.t * (3 - 2 * f.t); f.model.position.lerpVectors(f.from, f.to, e); f.model.position.y += Math.sin(e * Math.PI) * 9; f.model.quaternion.slerpQuaternions(f.fromQ, flat, Math.min(1, e * 1.25)); f.model.scale.setScalar(f.fromS + (1 - f.fromS) * e); casts = true; if (f.t >= 1) { this.flights.splice(n, 1); f.model.removeFromParent(); sound("drop"); f.done(); } }
    for (const t of this.things.values()) if (t.step(dt, time)) casts = true; if (this.grabbed && !this.grabbed.ref.gadget && !this.grabbed.ref.loose) this.grabbed.step(dt, time); for (const t of this.toys) if (t.step(dt, time, this.camera)) casts = true;
    for (const g of state.gadgets) { const t = this.things.get(g.id), p = toy.pictures.get(g.id); if (!t) continue; const s = product(g.host).host!.screen.kind; if (!p) { t.panel?.dark(); continue; } if (t.panel?.show(p)) moving = true; if (this.seen.get(g.id) !== p.version) { this.seen.set(g.id, p.version); if (s === "matrix") { t.dotsFrom(p.rgba); moving = true; } else if (s === "led") { t.light((p.rgba[0]! << 16) | (p.rgba[1]! << 8) | p.rgba[2]!); moving = true; } } if (g.base) { const b = this.things.get(`${g.id}/base`); if (b) { b.root.position.x = t.root.position.x; b.root.position.z = t.root.position.z; b.goal.x = t.goal.x; b.goal.z = t.goal.z; } } }
    if (casts || this.shadows) for (const { cable, ends } of this.cables.values()) { const [x, y] = ends(); if (cable.set(x, y)) casts = true; }
    const sel = this.things.get(this.keyOf(state.selected) ?? ""); if (sel) { this.ring.position.x = sel.root.position.x; this.ring.position.z = sel.root.position.z; this.ring.rotation.z = sel.root.rotation.y; }
    for (let n = this.sparks.length - 1; n >= 0; n--) { const s = this.sparks[n]!; s.t += dt; s.v.y -= 30 * dt; s.mesh.position.addScaledVector(s.v, dt); s.mesh.rotation.x += dt * 9; s.mesh.rotation.z += dt * 7; s.mesh.scale.setScalar(Math.max(0.01, 1 - s.t / 0.7)); moving = true; if (s.t > 0.7) { s.mesh.removeFromParent(); s.mesh.geometry.dispose(); (s.mesh.material as THREE.Material).dispose(); this.sparks.splice(n, 1); } }
    this.air(now); const flame = this.toys[1]!.on; if (casts || this.shadows) { this.renderer.shadowMap.needsUpdate = true; this.shadows = casts; this.dirty = 2; }
    if (moving) this.dirty = 2; if (this.dirty > 0 || (flame && (this.stats.frames++ & 1) === 0)) { this.dirty--; this.stats.draws++; this.renderer.render(this.scene, this.camera); }
  }
  private readonly seen = new Map<string, number>();
  /** Where a thing is on the page. */
  project(key: string): { x: number; y: number } | undefined { const t = this.things.get(key); if (!t) return undefined; const v = t.root.position.clone().setY(t.height).project(this.camera), r = this.canvas.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; }
  shelfPoint(id: string) { const i = this.items.find((x) => x.product.id === id)!, v = i.proxy.position.clone().project(this.camera), r = this.canvas.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; }
  toyPoint(n: number) { const v = this.toys[n]!.root.position.clone().setY(1.4).project(this.camera), r = this.canvas.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; }
}
export { isProduct };
