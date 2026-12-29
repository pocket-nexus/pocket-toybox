#!/usr/bin/env bun
// Serves dist/ for a look at the site:   bun tools/serve.ts [port]
import { join, normalize } from "node:path";
import { ROOT } from "./paths.ts";
const csp = async () => /Content-Security-Policy: (.*)/.exec(await Bun.file(join(ROOT, "dist/_headers")).text())?.[1] ?? "";
const server = Bun.serve({ port: Number(Bun.argv[2] ?? 4173), async fetch(r) { let p = normalize(decodeURIComponent(new URL(r.url).pathname)); if (p.endsWith("/")) p += "index.html"; const f = Bun.file(join(ROOT, "dist", p)); return (await f.exists()) ? new Response(f, { headers: { "cache-control": "no-store", "content-security-policy": await csp() } }) : new Response("not found", { status: 404 }); } });
console.log(`http://localhost:${server.port}/`);
