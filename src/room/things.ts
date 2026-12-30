// What stands on the table: boards with a live screen, units that move and light up, and the toys that change the air round them.
import * as THREE from "three";
import { product, type Product } from "../catalog/products.ts";
import { SPOTS, STANDS, WHEEL, type Rect, type Stand } from "../catalog/shapes.ts";
import type { Picture, Shown } from "../sim/contract.ts";
import { box, paint, INK } from "./scenery.ts";
import { makeModel, MM, pivot, type Model } from "./models.ts";
import type { End } from "./cable.ts";
import type { Place } from "../core/gadget.ts";

const clear = new THREE.MeshBasicMaterial({ visible: false });
let soft: THREE.Texture | undefined; const softDisc = () => (soft ??= paint(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.42)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }));
export const halo = (size: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: softDisc(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); m.visible = false; m.renderOrder = 3; return m; };
const lamp = (m: THREE.Mesh, rgb: number, strength = 1) => { m.visible = rgb !== 0; (m.material as THREE.MeshBasicMaterial).color.set(rgb).multiplyScalar(strength); };

/** A picture on a panel. Rows run from the top; `turned` for a picture that lies across the glass. */
export class Panel {
  readonly mesh: THREE.Mesh; private texture?: THREE.DataTexture; private seen = -1;
  constructor(readonly rect: Rect, private readonly paper = false) {
    const w = rect.w * MM, h = rect.h * MM, g = rect.round ? new THREE.CircleGeometry(w / 2, 72) : new THREE.PlaneGeometry(w, h);
    this.mesh = new THREE.Mesh(g, paper ? new THREE.MeshStandardMaterial({ color: "#d9dbd3", roughness: 0.95 }) : new THREE.MeshBasicMaterial({ color: "#07080a", toneMapped: false })); this.mesh.position.set(rect.x * MM, rect.y * MM, rect.z * MM + 0.004); this.mesh.receiveShadow = paper; this.mesh.name = "screen";
  }
  show(p: { width: number; height: number; rgba: Uint8Array; version: number }): boolean {
    if (p.version === this.seen) return false; this.seen = p.version; const m = this.mesh.material as THREE.MeshBasicMaterial;
    if (!this.texture || this.texture.image.width !== p.width || this.texture.image.height !== p.height || this.texture.image.data !== p.rgba) {
      this.texture?.dispose(); const t = (this.texture = new THREE.DataTexture(p.rgba as Uint8Array<ArrayBuffer>, p.width, p.height)); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = p.width < 200 ? THREE.NearestFilter : THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
      const uv = this.mesh.geometry.getAttribute("uv"), pos = this.mesh.geometry.getAttribute("position"), across = p.width > p.height !== this.rect.w > this.rect.h && p.width !== p.height, w = this.rect.w * MM, h = this.rect.h * MM;
      for (let i = 0; i < uv.count; i++) { const u = pos.getX(i) / w + 0.5, v = 0.5 - pos.getY(i) / h; if (across) uv.setXY(i, 1 - v, u); else uv.setXY(i, u, v); } uv.needsUpdate = true;
      m.map = t; m.color.set(this.paper ? "#f1f2ea" : "#ffffff"); m.needsUpdate = true;
    }
    this.texture.needsUpdate = true; return true;
  }
  dark() { const m = this.mesh.material as THREE.MeshBasicMaterial; if (!m.map) return; m.map = null; m.color.set(this.paper ? "#d9dbd3" : "#07080a"); m.needsUpdate = true; this.texture?.dispose(); this.texture = undefined; this.seen = -1; }
}

export type Handle = { kind: "body" } | { kind: "screen" } | { kind: "key"; key: string } | { kind: "wheel" } | { kind: "control"; control: "slider" | "dial" | "stick" | "press"; id?: string };
/** Anything on the table. `root` stands on the table; inside it the model's z axis points up. */
export class Thing {
  readonly root = new THREE.Group(); readonly model: Model; readonly product: Product; readonly tilt = new THREE.Group(); readonly grabs: THREE.Object3D[] = []; readonly half: [number, number]; readonly height: number; panel?: Panel; dots?: THREE.InstancedMesh;
  private readonly lights: THREE.Mesh[] = []; private pool?: THREE.Mesh; private readonly turns: Record<string, THREE.Group> = {}; private readonly presses: Record<string, { mesh: THREE.Object3D[]; z: number; down: boolean; depth: number }> = {};
  private spin = 0; private spinner?: THREE.Object3D; private spinAxis: "z" | "x" = "z"; private arms: THREE.Object3D[] = []; private bulb?: THREE.Mesh; private rings: THREE.Mesh[] = []; private tone = 0; private stick: [number, number] = [0, 0]; private want: number[] = []; lifted = 0; hop = 0; goal = { x: 0, z: 0, turn: 0 }; live = true; /** how it rests: leaning back (radians), and raised */ private lean = 0; private raised = 0; private readonly seat = new THREE.Group();
  constructor(id: string, readonly ref: { gadget?: string; part?: string; loose?: string }) {
    this.product = product(id); this.model = makeModel(id); const b = this.model.box, cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2; this.half = [((b[3] - b[0]) / 2) * MM, ((b[4] - b[1]) / 2) * MM]; this.height = b[5] * MM;
    this.tilt.rotation.x = -Math.PI / 2; this.model.root.position.set(-cx * MM, -cy * MM, 0); this.tilt.add(this.model.root); this.root.add(this.tilt, this.seat); const inside = this.model.root, m = this.model.live;
    const body = new THREE.Mesh(new THREE.BoxGeometry(b[3] * MM - b[0] * MM, b[4] * MM - b[1] * MM, this.height), clear); body.position.set(cx * MM, cy * MM, this.height / 2); inside.add(body); this.grab(body, { kind: "body" });
    const kind = this.product.host?.screen.kind, s = this.model.screen;
    if (s && kind !== "matrix") { this.panel = new Panel(s, kind === "eink"); inside.add(this.panel.mesh); if (this.product.host) this.grab(this.panel.mesh, { kind: "screen" }); }
    if (kind === "matrix") { this.dots = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.21, 0.21), new THREE.MeshBasicMaterial({ toneMapped: false }), 25); const o = new THREE.Matrix4(); for (let i = 0; i < 25; i++) { o.makeTranslation(((i % 5) - 2) * 0.35, (2 - Math.floor(i / 5)) * 0.35, 1.315); this.dots.setMatrixAt(i, o); this.dots.setColorAt(i, new THREE.Color("#c9c7bd")); } inside.add(this.dots); }
    for (const spot of SPOTS[id] ?? []) { let t: THREE.Object3D | undefined; if (spot.mesh) { t = m[spot.mesh]; if (t) this.presses[spot.key] = { mesh: [t], z: t.position.z, down: false, depth: 0.09 }; } else { const [w, h, d] = spot.size!; t = new THREE.Mesh(new THREE.BoxGeometry(w * MM, h * MM, d * MM), clear); t.position.set(spot.at![0] * MM, spot.at![1] * MM, spot.at![2] * MM); inside.add(t); } if (t) this.grab(t, { kind: "key", key: spot.key }); }
    const wheel = WHEEL[id]; if (wheel && m[wheel]) { const w = m[wheel]!; if (id === "dial-v11") { this.turns.wheel = pivot([w], [0, 0, 0]); } else { const bb = w.geometry.boundingBox!.clone().getCenter(new THREE.Vector3()).multiplyScalar(w.scale.x / MM); this.turns.wheel = pivot([w], [bb.x, bb.y, 0]); } this.grab(w, { kind: "wheel" }); }
    if (kind === "led" || kind === "none") { const l = halo(2.6), core = halo(0.9), y = (SPOTS[id]?.[0]?.at?.[1] ?? 0) * MM; l.position.set(0, y, b[5] * MM + 0.04); core.position.set(0, y, b[5] * MM + 0.06); this.lights.push(l, core); inside.add(l, core); }
    this.unit(id, m, inside); const stand = STANDS[id]; if (stand) this.stand(stand);
  }
  /** A prop behind a thing that leans back, or a panel on four legs with a hole in it. */
  private stand(s: Stand) {
    const wood = new THREE.MeshStandardMaterial({ color: "#f0d9a8", roughness: 0.7 }), put = (m: THREE.Mesh) => { m.castShadow = m.receiveShadow = true; this.seat.add(m); this.grab(m, { kind: "body" }); };
    if (s.lean) { const a = (this.lean = (s.lean * Math.PI) / 180), [w, h] = this.half; this.raised = h * Math.sin(a); this.tilt.rotation.x = a - Math.PI / 2; const up = h * 0.78, y = this.raised + up * Math.sin(a) - 0.12, z = -up * Math.cos(a), prop = box(w * 1.1, y, 0.3, wood, 0, y / 2, z - 0.1, 0.05); put(prop); this.half[1] = h * Math.cos(a) + 0.1; }
    if (s.panel) {
      const p = s.panel, top = (s.lift + p.z) * MM, w = (p.w / 2) * MM, h = (p.h / 2) * MM, r = 0.5, o = new THREE.Shape(); this.raised = s.lift * MM; o.moveTo(-w + r, -h); o.lineTo(w - r, -h); o.quadraticCurveTo(w, -h, w, -h + r); o.lineTo(w, h - r); o.quadraticCurveTo(w, h, w - r, h); o.lineTo(-w + r, h); o.quadraticCurveTo(-w, h, -w, h - r); o.lineTo(-w, -h + r); o.quadraticCurveTo(-w, -h, -w + r, -h);
      const hole = new THREE.Path(); if (typeof p.hole === "number") hole.absarc(0, 0, (p.hole / 2) * MM, 0, Math.PI * 2, true); else { const [a, b] = [(p.hole[0] / 2) * MM, (p.hole[1] / 2) * MM]; hole.moveTo(-a, -b); hole.lineTo(-a, b); hole.lineTo(a, b); hole.lineTo(a, -b); hole.lineTo(-a, -b); } o.holes.push(hole);
      const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(o, { depth: 0.24, bevelEnabled: false, curveSegments: 40 }), wood); plate.rotation.x = -Math.PI / 2; plate.position.y = top - 0.24; put(plate); for (const x of [-1, 1]) for (const z of [-1, 1]) put(box(0.42, top - 0.24, 0.42, wood, x * (w - 0.34), (top - 0.24) / 2, z * (h - 0.34), 0.08)); this.half[0] = w; this.half[1] = h;
    }
    this.tilt.position.y = this.raised;
  }
  private grab(o: THREE.Object3D, h: Handle) { o.userData.thing = this; o.userData.handle = h; this.grabs.push(o); }
  private unit(id: string, m: Record<string, THREE.Mesh>, inside: THREE.Group) {
    const press = (key: string, mesh: THREE.Object3D[], depth: number) => { this.presses[key] = { mesh, z: mesh[0]!.position.z, down: false, depth }; }, spot = (x: number, y: number, z: number, w: number, h: number, d: number, handle: Handle) => { const t = new THREE.Mesh(new THREE.BoxGeometry(w * MM, h * MM, d * MM), clear); t.position.set(x * MM, y * MM, z * MM); inside.add(t); this.grab(t, handle); return t; };
    const glowAt = (x: number, y: number, z: number, size = 2) => { const l = halo(size); l.position.set(x * MM, y * MM, z * MM); inside.add(l); this.lights.push(l); };
    if (id === "unit-angle") { this.turns.knob = pivot([m.knob!, m.mark!, m.shaft!], [0, 7.5, 0]); this.grab(m.knob!, { kind: "control", control: "slider" }); }
    else if (id === "unit-encoder") { this.turns.knob = pivot([m.knob!, m.top!, m.shaft!], [0, 8, 0]); press("press", [this.turns.knob], 0.1); this.grab(m.knob!, { kind: "control", control: "dial" }); this.grab(m.top!, { kind: "control", control: "press" }); glowAt(-7, -4, 12.2, 1.4); glowAt(7, -4, 12.2, 1.4); }
    else if (id === "unit-joystick2") { this.turns.stick = pivot([m.body2!, m.post!], [0, 8, 9]); press("press", [this.turns.stick], 0.08); this.grab(m.body2!, { kind: "control", control: "stick" }); glowAt(0, -7, 13.2, 1.6); }
    else if (id === "unit-dual-button") { press("red", [m.red!], 0.16); press("blue", [m.blue!], 0.16); this.grab(m.red!, { kind: "control", control: "press", id: "red" }); this.grab(m.blue!, { kind: "control", control: "press", id: "blue" }); }
    else if (id === "unit-key") { press("press", [m.cap!, m.stem!], 0.22); this.grab(m.cap!, { kind: "control", control: "press" }); glowAt(0, 8, 10.2, 3.6); }
    else if (id === "unit-button") spot(0, 5, 8.6, 14, 14, 3, { kind: "control", control: "press" });
    else if (id === "unit-relay") { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.26, 20), new THREE.MeshStandardMaterial({ color: "#c9ccd1", metalness: 0.8, roughness: 0.35 })); cap.rotation.x = Math.PI / 2; cap.position.set(0, -0.1, 1.52); this.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), new THREE.MeshStandardMaterial({ color: "#fff6dd", roughness: 0.15, transparent: true, opacity: 0.86, emissive: "#ffb52e", emissiveIntensity: 0 })); this.bulb.scale.z = 1.12; this.bulb.position.set(0, -0.1, 2.02); inside.add(cap, this.bulb); glowAt(0, -1, 26, 5); }
    else if (id === "unit-fan") { const hub = new THREE.Group(), blade = new THREE.MeshStandardMaterial({ color: "#2b2d30", roughness: 0.5, side: THREE.DoubleSide }); for (let i = 0; i < 7; i++) { const s = new THREE.Shape(); s.moveTo(0.1, 0); s.quadraticCurveTo(0.45, -0.16, 0.76, 0.02); s.quadraticCurveTo(0.72, 0.24, 0.5, 0.3); s.quadraticCurveTo(0.25, 0.2, 0.1, 0.1); const b = new THREE.Mesh(new THREE.ShapeGeometry(s), blade); b.rotation.set(0, 0.12, 0); const h = new THREE.Group(); h.rotation.z = (i / 7) * Math.PI * 2; h.add(b); hub.add(h); } const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.16, 20), new THREE.MeshStandardMaterial({ color: "#ff6b4a", roughness: 0.5 })); nut.rotation.x = Math.PI / 2; hub.add(nut); hub.position.set(0, 0.46, 1.42); inside.add(hub); this.spinner = hub; }
    else if (id === "unit-hbridge-v11") { const motor = new THREE.Group(), can = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.7, 28), new THREE.MeshStandardMaterial({ color: "#c7cbd1", metalness: 0.75, roughness: 0.35 })); can.rotation.z = Math.PI / 2; const wheel = new THREE.Group(), tyre = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.3, 14, 36), new THREE.MeshStandardMaterial({ color: "#26231f", roughness: 0.9 })), rim = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.34, 5), new THREE.MeshStandardMaterial({ color: "#ffc933", roughness: 0.5 })); rim.rotation.x = Math.PI / 2; wheel.add(tyre, rim); wheel.rotation.y = Math.PI / 2; const turn = new THREE.Group(); turn.add(wheel); turn.position.x = 1.35; motor.add(can, turn); motor.position.set(-0.2, 4.6, 0.95); motor.traverse((o) => { o.castShadow = true; }); inside.add(motor); this.spinner = turn; this.spinAxis = "x"; for (const [x, c] of [[-0.35, "#d43a2c"], [0.35, "#26231f"]] as const) { const p = new THREE.CatmullRomCurve3([new THREE.Vector3(x, 2.5, 0.7), new THREE.Vector3(x * 1.4, 3.1, 0.5), new THREE.Vector3(-0.75, 3.9 + x * 0.4, 0.8)]); inside.add(new THREE.Mesh(new THREE.TubeGeometry(p, 18, 0.05, 6), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }))); } }
    else if (id === "unit-roller485-lite") { this.turns.roll = pivot([m.body2!], [0, 0, 0]); const mark = box(0.22, 1.0, 0.06, new THREE.MeshStandardMaterial({ color: "#ffc933" }), 0, 1.15, 1.55, 0.03); this.turns.roll.add(mark); this.spinner = undefined; }
    else if (id === "unit-8servos") for (let i = 0; i < 8; i++) { const s = new THREE.Group(), arm = box(0.62, 0.13, 0.07, new THREE.MeshStandardMaterial({ color: "#fff8e8" }), 0.22, 0, 0.42, 0.03), h = new THREE.Group(); h.add(arm); s.add(box(0.62, 0.3, 0.7, new THREE.MeshStandardMaterial({ color: "#3b7fb8", roughness: 0.5 }), 0, 0, 0, 0.04), h); h.position.x = 0.12; s.position.set(1.75 + (i % 2) * 1.25, -2.2 + Math.floor(i / 2) * 1.15, 0.36); s.traverse((o) => { o.castShadow = true; }); inside.add(s); this.arms.push(h); }
    else if (id === "unit-buzzer" || id === "atomic-voice-base") for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), new THREE.MeshBasicMaterial({ color: "#ff6b4a", transparent: true, depthWrite: false, side: THREE.DoubleSide })); r.position.set(0, 0.15, 1); r.visible = false; inside.add(r); this.rings.push(r); }
    else if (id === "unit-pir") glowAt(0, 8, 12.4, 1.8);
  }
  get degrees() { return (this.goal.turn * 180) / Math.PI; }
  /** Half of the room it takes on the table, as it is turned. */
  get extent(): [number, number] { const c = Math.abs(Math.cos(this.goal.turn)), s = Math.abs(Math.sin(this.goal.turn)), [w, h] = this.half; return [c * w + s * h, s * w + c * h]; }
  setPlace(p: Place, now = false) { this.goal = { x: p[0], z: p[1], turn: (p[2] * Math.PI) / 180 }; if (now) { this.root.position.set(p[0], 0, p[1]); this.root.rotation.y = this.goal.turn; } }
  hold(key: string, down: boolean) { const p = this.presses[key]; if (p) p.down = down; }
  /** Settings that somebody made, shown on the part itself. */
  world(kind: string, value: unknown) { if (kind === "slider" && this.turns.knob) this.want[0] = -(value as number); else if (kind === "dial" && this.turns.knob) this.want[0] = -(value as number) * (Math.PI / 15); else if (kind === "stick") this.stick = value as [number, number]; else if (kind === "tilt") { const [x, y] = value as [number, number]; this.model.root.parent!.rotation.set(this.lean - Math.PI / 2 + (y * Math.PI) / 180, (x * Math.PI) / 180, 0); this.lifted = Math.max(this.lifted, Math.abs(x) + Math.abs(y) > 1 ? this.half[1] * 0.75 * Math.min(1, (Math.abs(x) + Math.abs(y)) / 60) : 0); } }
  wheel(steps: number) { this.want[1] = (this.want[1] ?? 0) - steps * (Math.PI / 12); }
  light(rgb: number) { this.lights.forEach((l, i) => lamp(l, rgb, i ? 1.6 : 0.9)); if (!this.pool && rgb) { this.pool = halo(9); this.pool.rotation.x = -Math.PI / 2; this.pool.position.y = 0.03; this.root.add(this.pool); } if (this.pool) lamp(this.pool, rgb, 0.4); }
  shown(s: Shown | undefined) {
    this.spin = s?.spin ?? 0; this.tone = s?.tone ?? 0; if (s?.screen) this.panel?.show(s.screen as Picture); else if (!this.product.host) this.panel?.dark();
    if (this.bulb) { const on = !!s?.on; (this.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 2.4 : 0; this.lights.forEach((l) => lamp(l, on ? 0xffb52e : 0, 0.9)); }
    else if (this.product.unit && this.lights.length) this.lights.forEach((l, i) => lamp(l, s?.lights?.[i] ?? s?.light ?? (s?.on ? 0xff5a3c : 0)));
    if (this.turns.roll && s?.angle !== undefined) this.want[2] = (-s.angle * Math.PI) / 180; s?.angles?.forEach((a, i) => { const h = this.arms[i]; if (h) h.userData.goal = ((a - 90) * Math.PI) / 180; });
  }
  dotsFrom(rgba: Uint8Array) { if (!this.dots) return; const c = new THREE.Color(); for (let i = 0; i < 25; i++) { const [r, g, b] = [rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!]; if (r + g + b < 12) c.set("#c9c7bd"); else c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace).multiplyScalar(1.25); this.dots.setColorAt(i, c); } this.dots.instanceColor!.needsUpdate = true; }
  /** Returns true while something moves. */
  step(dt: number, time: number): boolean {
    let moving = false; const ease = (a: number, b: number, k: number) => { const d = b - a; if (Math.abs(d) < 0.0008) return b; moving = true; return a + d * (1 - Math.exp(-dt * k)); }, r = this.root;
    r.position.x = ease(r.position.x, this.goal.x, 22); r.position.z = ease(r.position.z, this.goal.z, 22); r.rotation.y = ease(r.rotation.y, this.goal.turn, 14); if (this.hop > 0) { this.hop = Math.max(0, this.hop - dt * 2.6); moving = true; } r.position.y = ease(r.position.y, this.lifted, 16); const up = Math.sin(this.hop * Math.PI) * 0.5; this.tilt.position.y = this.raised + up; this.seat.position.y = up;
    for (const p of Object.values(this.presses)) { const z = ease(p.mesh[0]!.userData.z ?? 0, p.down ? -p.depth : 0, 40); for (const m of p.mesh) { m.userData.z0 ??= m.position.z; m.userData.z = z; m.position.z = m.userData.z0 + z; } }
    if (this.turns.knob && this.want[0] !== undefined) this.turns.knob.rotation.z = ease(this.turns.knob.rotation.z, this.want[0], 26); if (this.turns.wheel && this.want[1] !== undefined) this.turns.wheel.rotation.z = ease(this.turns.wheel.rotation.z, this.want[1], 20); if (this.turns.roll && this.want[2] !== undefined) this.turns.roll.rotation.z = ease(this.turns.roll.rotation.z, this.want[2], 30);
    if (this.turns.stick) { const s = this.turns.stick.rotation; s.y = ease(s.y, this.stick[0] * 0.42, 30); s.x = ease(s.x, -this.stick[1] * 0.42, 30); }
    for (const a of this.arms) a.rotation.z = ease(a.rotation.z, a.userData.goal ?? 0, 12);
    if (this.spinner && this.spin) { this.spinner.rotation[this.spinAxis] += Math.max(-0.9, Math.min(0.9, this.spin * Math.PI * 2 * dt * 0.35)); moving = true; }
    if (this.rings.length) this.rings.forEach((g, i) => { g.visible = this.tone > 0; if (!this.tone) return; moving = true; const t = (time * 1.6 + i / 3) % 1; g.scale.setScalar(0.5 + t * 2.6); g.position.z = 0.9 + t * 0.5; (g.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.8; });
    return moving;
  }
  /** A socket of the model in the room. */
  end(n: number): End { const p = this.model.plugs[Math.min(n, this.model.plugs.length - 1)]!; this.root.updateMatrixWorld(); return { at: this.model.root.localToWorld(new THREE.Vector3(p.at[0] * MM, p.at[1] * MM, p.at[2] * MM)), out: new THREE.Vector3(...p.out).transformDirection(this.model.root.matrixWorld), along: new THREE.Vector3(...p.along).transformDirection(this.model.root.matrixWorld), bare: p.bare, ...(p.out[2] > 0 && { over: (way: THREE.Vector3) => this.edge(p.at, way) }) }; }
  /** From a place on the model to the board's edge, in a direction of the room (centimetres). */
  private edge(at: readonly number[], way: THREE.Vector3): number { const d = way.clone().transformDirection(this.model.root.matrixWorld.clone().invert()), b = this.model.box, to = (p: number, v: number, lo: number, hi: number) => (Math.abs(v) < 1e-3 ? Infinity : ((v > 0 ? hi : lo) - p) / v); return Math.max(0, Math.min(to(at[0]!, d.x, b[0], b[3]), to(at[1]!, d.y, b[1], b[4])) * MM); }
  dispose() { this.root.removeFromParent(); }
}

/** Letters on the sockets while a cable looks for one. */
export function badge(letter: string, tone: "ok" | "no" | "free"): THREE.Sprite {
  const t = paint(128, 128, (c) => { c.fillStyle = tone === "ok" ? "#2ea37e" : tone === "no" ? "#e2543a" : "#ffc933"; c.strokeStyle = "#fff8e8"; c.lineWidth = 9; c.beginPath(); c.arc(64, 64, 54, 0, 7); c.fill(); c.stroke(); c.fillStyle = tone === "free" ? INK : "#fff8e8"; c.font = `800 ${letter.length > 1 ? 50 : 70}px 'Bricolage Grotesque', sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(letter, 64, 70); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.renderOrder = 10; s.scale.setScalar(1.5); return s;
}

// ---- toys ---------------------------------------------------------------------
export type ToyKind = "duck" | "candle" | "ice" | "lamp";
export class Toy {
  readonly root = new THREE.Group(); on = true; goal = { x: 0, z: 0 }; /** looks to the right: it stands left of what it looks at */ back = false; lifted = 0; moved = -99; private flame?: THREE.Mesh; private glow?: THREE.Mesh; readonly name: string; readonly line: string;
  constructor(readonly kind: ToyKind, x: number, z: number) {
    const m = (color: string, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...more }), add = (g: THREE.BufferGeometry, mt: THREE.Material, px: number, py: number, pz: number, s?: [number, number, number], rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, mt); o.position.set(px, py, pz); if (s) o.scale.set(...s); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; this.root.add(o); return o; };
    if (kind === "duck") { const y = m("#ffcf2e", { roughness: 0.35 }), o = m("#ff7a2f"), k = m("#1d1b16", { roughness: 0.15 }); add(new THREE.SphereGeometry(1.6, 32, 24), y, 0, 1.25, 0, [1.22, 0.8, 1]); add(new THREE.ConeGeometry(0.75, 1.5, 24), y, 1.75, 1.95, 0, undefined, 0, 0, -0.95); add(new THREE.SphereGeometry(1.08, 32, 24), y, -1.05, 2.95, 0); add(new THREE.SphereGeometry(0.5, 20, 14), o, -2.05, 2.75, 0, [1, 0.42, 0.95]); for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.16, 14, 12), k, -1.8, 3.25, s * 0.55); add(new THREE.SphereGeometry(0.85, 20, 16), y, 0.3, 1.5, s * 1.35, [1.2, 0.7, 0.45]); } this.name = "Rubber duck"; this.line = "Distance and motion sensors see it. Drag it about"; }
    else if (kind === "candle") { add(new THREE.CylinderGeometry(1.9, 1.6, 0.5, 40), m("#7fb2d6"), 0, 0.25, 0); add(new THREE.CylinderGeometry(1.0, 1.05, 3.2, 36), m("#fff3d6", { roughness: 0.6 }), 0, 2, 0); add(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), m("#26231f"), 0, 3.75, 0); this.flame = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), new THREE.MeshBasicMaterial({ color: "#ffb02e", toneMapped: false })); this.flame.scale.set(0.8, 1.9, 0.8); this.flame.position.y = 4.35; this.glow = halo(9); (this.glow.material as THREE.MeshBasicMaterial).color.set("#ff9a2e").multiplyScalar(0.55); this.glow.visible = true; this.root.add(this.flame); this.root.add(this.glow); this.glow.position.y = 4.3; this.name = "Candle"; this.line = "Warm, bright, and it eats air. Click to blow it out"; }
    else if (kind === "ice") { add(new THREE.BoxGeometry(2.7, 2.7, 2.7), m("#d6f0fa", { roughness: 0.08, transparent: true, opacity: 0.62 }), 0, 1.36, 0, undefined, 0, 0.4); add(new THREE.BoxGeometry(1.7, 1.7, 1.7), m("#ffffff", { roughness: 0.3, transparent: true, opacity: 0.5 }), 0.1, 1.3, 0, undefined, 0.3, 0.9, 0.2); add(new THREE.CylinderGeometry(2.4, 2.5, 0.1, 40), m("#bfe6f5", { transparent: true, opacity: 0.55, roughness: 0.05 }), 0, 0.05, 0); this.name = "Ice cube"; this.line = "Cold and damp. It never melts here"; }
    else { const c = m("#e2543a", { roughness: 0.4 }); add(new THREE.CylinderGeometry(2.3, 2.6, 0.7, 40), c, 0, 0.35, 0); add(new THREE.CylinderGeometry(0.17, 0.17, 9, 14), m("#c9ccd1", { metalness: 0.7, roughness: 0.3 }), 0, 4.8, 0, undefined, 0, 0, 0.12); add(new THREE.ConeGeometry(2.7, 2.7, 40, 1, true), m("#e2543a", { roughness: 0.4, side: THREE.DoubleSide }), -1.2, 9.6, 0, undefined, 0, 0, -0.35); this.flame = add(new THREE.SphereGeometry(0.85, 24, 18), new THREE.MeshBasicMaterial({ color: "#fff0c0", toneMapped: false }), -1.45, 8.75, 0) as THREE.Mesh; this.flame.castShadow = false; this.glow = halo(20); this.glow.rotation.x = -Math.PI / 2; this.glow.position.set(-1.9, 0.06, 0); (this.glow.material as THREE.MeshBasicMaterial).color.set("#ffdf9a").multiplyScalar(0.55); this.glow.visible = true; this.root.add(this.glow); this.name = "Lamp"; this.line = "For the light and colour sensors. Click it"; }
    const g = new THREE.Box3().setFromObject(this.root), size = g.getSize(new THREE.Vector3()), p = new THREE.Mesh(new THREE.BoxGeometry(Math.min(size.x, 6), size.y, Math.min(size.z, 6)), clear); p.position.y = size.y / 2; p.userData.toy = this; this.root.add(p); this.proxy = p; this.goal = { x, z }; this.root.position.set(x, 0, z);
  }
  readonly proxy: THREE.Mesh;
  click() { if (this.kind === "ice" || this.kind === "duck") return; this.on = !this.on; if (this.flame) this.flame.visible = this.kind === "candle" ? this.on : true; if (this.kind === "lamp") ((this.flame!.material as THREE.MeshBasicMaterial).color.set(this.on ? "#fff0c0" : "#8a8474")); if (this.glow) this.glow.visible = this.on; }
  step(dt: number, time: number, camera: THREE.Camera): boolean {
    let moving = false; const e = (a: number, b: number, k: number) => { if (Math.abs(b - a) < 0.001) return b; moving = true; return a + (b - a) * (1 - Math.exp(-dt * k)); }, p = this.root.position, dx = this.goal.x - p.x; p.x = e(p.x, this.goal.x, 20); p.z = e(p.z, this.goal.z, 20); p.y = e(p.y, this.lifted, 16); if (this.kind === "duck") this.root.rotation.y = e(this.root.rotation.y, this.back ? Math.PI : 0, 9); this.root.rotation.z = e(this.root.rotation.z, this.lifted ? THREE.MathUtils.clamp(-dx * 0.05, -0.3, 0.3) * (this.back ? -1 : 1) : 0, 12);
    if (this.kind === "candle" && this.on) { const f = 1 + Math.sin(time * 11) * 0.06 + Math.sin(time * 17.3) * 0.05; this.flame!.scale.set(0.8 / f, 1.9 * f, 0.8 / f); this.glow!.quaternion.copy(camera.quaternion); }
    return moving;
  }
}
