// Pictures of the products, drawn once from their models: one from the front corner, one straight from above to scale.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createSignal } from "solid-js";
import { makeModel, MM } from "../room/models.ts";

let gl: { r: THREE.WebGLRenderer; scene: THREE.Scene } | undefined, idle = 0; const have = new Map<string, string>(), queue: { key: string; draw(): string; done(u: string): void }[] = [];
function studio() {
  if (!gl) { const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(); r.toneMapping = THREE.NeutralToneMapping; r.setPixelRatio(1); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55; pm.dispose(); scene.add(new THREE.HemisphereLight("#fff8ea", "#d8c4a4", 1.3)); const s = new THREE.DirectionalLight("#fff0d8", 2.2); s.position.set(-3, 6, 9); scene.add(s); gl = { r, scene }; }
  clearTimeout(idle); idle = window.setTimeout(() => { if (queue.length) return; gl?.r.dispose(); gl?.r.forceContextLoss(); gl = undefined; }, 5000); return gl;
}
function draw(id: string, top: boolean, scale: number): string {
  const { r, scene } = studio(), m = makeModel(id), b = m.box, w = (b[3] - b[0]) * MM, h = (b[4] - b[1]) * MM, c = new THREE.Vector3(((b[0] + b[3]) / 2) * MM, ((b[1] + b[4]) / 2) * MM, (b[5] / 2) * MM); scene.add(m.root); let cam: THREE.Camera;
  if (top) { r.setSize(Math.round((w / MM) * scale), Math.round((h / MM) * scale), false); const o = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.1, 60); o.position.set(c.x, c.y, 30); cam = o; }
  else { r.setSize(200, 160, false); const R = Math.hypot(w, h, b[5] * MM) / 2, p = new THREE.PerspectiveCamera(22, 1.25, 0.1, 200), d = (R * 0.96) / Math.sin((11 * Math.PI) / 180); p.up.set(0, 0, 1); p.position.set(c.x + d * 0.4, c.y - d * 0.62, c.z + d * 0.68); p.lookAt(c); cam = p; }
  r.setClearColor(0, 0); r.render(scene, cam); m.root.removeFromParent(); return r.domElement.toDataURL("image/png");
}
function pump() { const t = performance.now(); while (queue.length && performance.now() - t < 9) { const q = queue.shift()!; const u = have.get(q.key) ?? q.draw(); have.set(q.key, u); q.done(u); } if (queue.length) requestAnimationFrame(pump); }
/** A signal: empty until the picture is there. `scale`: pixels to a millimetre, for the view from above. */
export function thumb(id: string, top = false, scale = 6): () => string { const key = `${id}/${top ? scale : 0}`, had = have.get(key), [u, set] = createSignal(had ?? ""); if (!had) { queue.push({ key, draw: () => draw(id, top, scale), done: set }); if (queue.length === 1) requestAnimationFrame(pump); } return u; }
