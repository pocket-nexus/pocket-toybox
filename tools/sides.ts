#!/usr/bin/env bun
// The six sides of products with a millimetre scale, their sockets and their picture, to compare with M5Stack's drawings.
//   bun tools/sides.ts <folder for the pictures> [id ...]
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./paths.ts";
const [out, ...ids] = Bun.argv.slice(2); if (!out) throw new Error("usage: bun tools/sides.ts <folder> [id ...]"); mkdirSync(out, { recursive: true });
const PAGE = `
import * as THREE from "three"; import { loadModels, makeModel, MM } from "${ROOT}/src/room/models.ts"; import { product, PRODUCTS } from "${ROOT}/src/catalog/products.ts";
await loadModels("/"); const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.autoClear = false;
globalThis.ids = PRODUCTS.filter((p) => p.host || p.unit).map((p) => p.id);
globalThis.draw = (id) => {
  const m = makeModel(id), s = new THREE.Scene(), b = m.box.map((v) => v * MM), c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; s.add(m.root, new THREE.HemisphereLight("#ffffff", "#8a8f99", 2.2)); const sun = new THREE.DirectionalLight("#fff", 2.4); s.add(sun);
  if (m.screen) { const k = document.createElement("canvas"); k.width = 320; k.height = Math.round(320 * m.screen.h / m.screen.w); const g = k.getContext("2d"); g.fillStyle = "#38c6ff"; g.fillRect(0, 0, k.width, k.height); g.fillStyle = "#000"; g.font = "bold 60px sans-serif"; g.textAlign = "center"; g.fillText("UP", k.width / 2, 64); g.font = "24px sans-serif"; g.fillText(id, k.width / 2, k.height - 20); const p = new THREE.Mesh(new THREE.PlaneGeometry(m.screen.w * MM, m.screen.h * MM), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(k), transparent: true, opacity: 0.75 })); p.position.set(m.screen.x * MM, m.screen.y * MM, m.screen.z * MM + 0.01); p.rotation.z = (m.screen.turn ?? 0) * Math.PI / 180; s.add(p); }
  const names = product(id).host?.ports.map((p) => p.name) ?? ["plug", ...(product(id).unit?.sockets ?? [])];
  m.plugs.forEach((p) => { const e = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.5, 0.1), new THREE.MeshBasicMaterial({ color: "#ff00c8", wireframe: true, depthTest: false })); const X = new THREE.Vector3(...p.along), Z = new THREE.Vector3(...p.out); e.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, new THREE.Vector3().crossVectors(Z, X), Z)); e.position.set(p.at[0] * MM + p.out[0] * 0.08, p.at[1] * MM + p.out[1] * 0.08, p.at[2] * MM + p.out[2] * 0.08); s.add(e); });
  const W = 460, H = 400, L = 26, views = [["top (+z)", [0, 0, 1], [0, 1, 0]], ["front (-y)", [0, -1, 0], [0, 0, 1]], ["back (+y)", [0, 1, 0], [0, 0, 1]], ["left (-x)", [-1, 0, 0], [0, 0, 1]], ["right (+x)", [1, 0, 0], [0, 0, 1]], ["bottom (-z)", [0, 0, -1], [0, 1, 0]]];
  const sheet = document.createElement("canvas"); sheet.width = W * 3; sheet.height = (H + L) * 2; const g = sheet.getContext("2d"); r.setSize(W, H, false);
  const span = Math.max(b[3] - b[0], (b[4] - b[1]) * W / H, (b[5] - b[2]) * W / H) * 1.12, ox = span / 2, oy = ox * H / W;
  views.forEach(([name, d, up], i) => {
    const cam = new THREE.OrthographicCamera(-ox, ox, oy, -oy, 0.1, 100), at = new THREE.Vector3(...c), dir = new THREE.Vector3(...d); cam.up.set(...up); cam.position.copy(at).addScaledVector(dir, 30); cam.lookAt(at); cam.updateMatrixWorld(); sun.position.copy(cam.position).addScaledVector(new THREE.Vector3(...up), 14).addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), 12); r.setClearColor("#f4f4f4"); r.clear(); r.render(s, cam);
    const X = (i % 3) * W, Y = Math.floor(i / 3) * (H + L); g.fillStyle = "#fff"; g.fillRect(X, Y, W, L); g.drawImage(r.domElement, X, Y + L); g.fillStyle = "#000"; g.font = "15px sans-serif"; g.textAlign = "left"; g.fillText((i ? "" : id + "   ") + name, X + 6, Y + 18);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), upv = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), px = W / (2 * ox);
    const axis = (v, o, along) => { const a = Math.abs(v.x) > 0.5 ? 0 : Math.abs(v.y) > 0.5 ? 1 : 2, sign = [v.x, v.y, v.z][a]; for (let t = Math.ceil((m.box[a] - 1) / 5) * 5; t <= m.box[a + 3] + 1; t += 5) { const q = (t * MM - c[a]) * sign * px; g.fillStyle = t % 10 ? "#c33" : "#900"; g.font = "9px sans-serif"; g.textAlign = "center"; if (along) { g.fillRect(X + W / 2 + q, Y + L + H - (t % 10 ? 5 : 9), 1, 9); if (!(t % 10)) g.fillText("xyz"[a] + t, X + W / 2 + q, Y + L + H - 11); } else { g.fillRect(X, Y + L + H / 2 - q, t % 10 ? 5 : 9, 1); if (!(t % 10)) g.fillText("xyz"[a] + t, X + 20, Y + L + H / 2 - q + 3); } } }; axis(right, 0, true); axis(upv, 0, false);
    m.plugs.forEach((p, n) => { const v = new THREE.Vector3(...p.at).multiplyScalar(MM).sub(at); if (new THREE.Vector3(...p.out).dot(dir) < 0.5) return; g.fillStyle = "#ff00c8"; g.font = "bold 14px sans-serif"; g.textAlign = "center"; g.fillText(names[n] ?? "?", X + W / 2 + v.dot(right) * px, Y + L + H / 2 - v.dot(upv) * px - 0.36 * px); });
  });
  return sheet.toDataURL("image/png");
};
globalThis.ready = true;`;
writeFileSync(join(out, ".sides.ts"), PAGE); const built = await Bun.build({ entrypoints: [join(out, ".sides.ts")], target: "browser", format: "esm", plugins: [{ name: "here", setup(b) { b.onResolve({ filter: /^three(\/|$)/ }, (a) => ({ path: Bun.resolveSync(a.path, ROOT) })); } }] }); if (!built.success) throw new AggregateError(built.logs);
const js = await built.outputs[0]!.text(), server = Bun.serve({ port: 0, fetch(q) { const p = new URL(q.url).pathname; return p === "/favicon.ico" ? new Response(null, { status: 204 }) : p === "/" ? new Response("<!doctype html><script type=module src=/a.js></script>", { headers: { "content-type": "text/html" } }) : p === "/a.js" ? new Response(js, { headers: { "content-type": "text/javascript" } }) : new Response(Bun.file(join(ROOT, "assets", p))); } });
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu"] }), page = await browser.newPage(); page.on("pageerror", (e) => console.log(String(e))); page.on("console", (m) => m.type() === "error" && console.log(m.text()));
await page.goto(server.url.href); await page.waitForFunction("globalThis.ready", { timeout: 30000 });
for (const id of ids.length ? ids : ((await page.evaluate("ids")) as string[])) writeFileSync(join(out, `${id}.png`), Buffer.from(((await page.evaluate((i) => (globalThis as any).draw(i), id)) as string).split(",")[1]!, "base64"));
await browser.close(); server.stop(); process.exit(0);
