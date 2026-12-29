// A Grove cable: four wires side by side, from one plug to the other, lying on the table in between.
import * as THREE from "three";
import { box } from "./scenery.ts";

export interface End { at: THREE.Vector3; out: THREE.Vector3 }
const STEPS = 44, SIDES = 6, COLORS = ["#26231f", "#f0402c", "#ffc814", "#ffffff"].map((c) => new THREE.Color(c)), GAP = 0.125, R = 0.058;
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), shell = new THREE.MeshStandardMaterial({ color: "#f3ecdc", roughness: 0.6 });
export class Cable {
  readonly group = new THREE.Group(); private readonly pos: THREE.BufferAttribute; private readonly nor: THREE.BufferAttribute; private readonly mesh: THREE.Mesh; private readonly plugs = [box(0.94, 0.42, 0.62, shell, 0, 0, 0, 0.07), box(0.94, 0.42, 0.62, shell, 0, 0, 0, 0.07)]; private key = "";
  constructor() {
    const n = 4 * (STEPS + 1) * SIDES, g = new THREE.BufferGeometry(), col = new Float32Array(n * 3), idx: number[] = [];
    for (let w = 0, v = 0; w < 4; w++) for (let i = 0; i <= STEPS; i++) for (let s = 0; s < SIDES; s++, v++) { COLORS[w]!.toArray(col, v * 3); if (i < STEPS) { const a = v, b = v - s + ((s + 1) % SIDES); idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); } }
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3); g.setAttribute("position", this.pos); g.setAttribute("normal", this.nor); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.group.add(this.mesh, ...this.plugs);
  }
  /** Returns true when it moved. */
  set(a: End, b: End): boolean {
    const key = [...a.at.toArray(), ...a.out.toArray(), ...b.at.toArray(), ...b.out.toArray()].map((x) => x.toFixed(2)).join(); if (key === this.key) return false; this.key = key;
    // The way over the table and the height above it are two curves: a plug lets the wires fall, and then they lie.
    const side1 = (v: THREE.Vector3, o: THREE.Vector3) => (v.length() < 0.35 ? v.set(o.z, 0, -o.x) : v.normalize());
    const bend = (o: THREE.Vector3, on: THREE.Vector3) => { const away = o.dot(on); return away > 0.35 ? o : o.addScaledVector(side1(on.clone().addScaledVector(o, -away), o), 0.62).normalize(); };
    const far = Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z), to = new THREE.Vector3(b.at.x - a.at.x, 0, b.at.z - a.at.z).normalize(), way = (e: End, on: THREE.Vector3) => (Math.abs(e.out.y) > 0.5 ? on.clone() : bend(e.out.clone().setY(0).normalize(), on)), da = way(a, to), db = way(b, to.clone().negate()), loose = Math.min(da.dot(to), -db.dot(to)), reach = THREE.MathUtils.clamp(far * 0.55, loose > 0.8 ? 0.4 : 3, 8);
    const p0 = a.at.clone().setY(0), p3 = b.at.clone().setY(0), flat = new THREE.CubicBezierCurve3(p0, p0.clone().addScaledVector(da, reach), p3.clone().addScaledVector(db, reach), p3), long = flat.getLength(), fall = (e: End, s: number) => (e.at.y - 0.18) * Math.exp(-((s / 1.25) ** 2)) + (Math.abs(e.out.y) > 0.5 ? 1.05 * Math.sin(Math.min(1, s / 2.6) * Math.PI) ** 2 : 0);
    const point = (t: number, v: THREE.Vector3) => { flat.getPointAt(t, v); v.y = 0.18 + fall(a, t * long) + fall(b, (1 - t) * long); return v; }, ahead = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), side = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
    for (let i = 0; i <= STEPS; i++) {
      point(i / STEPS, c); point(Math.min(1, (i + 0.5) / STEPS), ahead); point(Math.max(0, (i - 0.5) / STEPS), t); t.subVectors(ahead, t).normalize(); flat.getTangentAt(i / STEPS, side); side.cross(up).normalize(); n.crossVectors(side, t).normalize();
      for (let w = 0; w < 4; w++) for (let s = 0; s < SIDES; s++) { const q = (s / SIDES) * Math.PI * 2, v = (w * (STEPS + 1) + i) * SIDES + s; d.copy(side).multiplyScalar(Math.cos(q)).addScaledVector(n, Math.sin(q)); this.nor.setXYZ(v, d.x, d.y, d.z); d.multiplyScalar(R).addScaledVector(side, (w - 1.5) * GAP).add(c); this.pos.setXYZ(v, d.x, d.y, d.z); }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
    [a, b].forEach((e, i) => { const m = this.plugs[i]!; m.position.copy(e.at).addScaledVector(e.out, 0.02); if (Math.abs(e.out.y) > 0.5) m.rotation.set(Math.PI / 2, 0, 0); else m.rotation.set(0, Math.atan2(e.out.x, e.out.z), 0); });
    return true;
  }
  dispose() { this.mesh.geometry.dispose(); for (const p of this.plugs) p.geometry.dispose(); this.group.removeFromParent(); }
}
