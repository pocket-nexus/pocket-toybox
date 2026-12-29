#!/usr/bin/env bun
// Opens the built site in Chrome, does steps, takes pictures.
//   bun tools/look.ts [--size 1440x900] [--url http://localhost:4173/] "wait:2000; shot:a; mode:bench; shot:b; eval:JS"
// Steps: wait:ms  shot:name  mode:room|bench  look:view  click:css  take:product  drag:x0,y0,x1,y1  at:x,y  key:Name  eval:js (its value is printed)
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const args = Bun.argv.slice(2), flag = (f: string, d: string) => { const i = args.indexOf(f); return i < 0 ? d : args.splice(i, 2)[1]; }, [w, h] = flag("--size", "1440x900").split("x").map(Number), url = flag("--url", "http://localhost:4173/"), scale = Number(flag("--scale", "1")), touch = args.includes("--touch"); mkdirSync(".shots", { recursive: true });
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage(); await page.setViewport({ width: w, height: h, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch }); let bad = 0;
page.on("console", (m) => { if (["error", "warn"].includes(m.type())) { console.log(`[${m.type()}]`, m.text().slice(0, 600)); if (m.type() === "error") bad++; } }); page.on("pageerror", (e) => { bad++; console.log("[page]", String((e as Error).stack ?? e).slice(0, 900)); }); page.on("requestfailed", (r) => console.log("[failed]", r.url()));
const t0 = Date.now(); await page.goto(url); await page.waitForFunction("globalThis.toybox || document.querySelector('#wait')?.textContent.startsWith('The toybox')", { timeout: 30000 }).catch(() => console.log("did not open")); console.log("open after", Date.now() - t0, "ms");
for (const s of (args.filter((a) => a !== "--touch")[0] ?? "wait:2500; shot:a").split(/;\s+/)) {
  const i = s.indexOf(":"), [verb, rest] = [s.slice(0, i).trim(), s.slice(i + 1)], v = rest.split(",").map(Number);
  if (verb === "wait") await Bun.sleep(Number(rest)); else if (verb === "shot") await page.screenshot({ path: `.shots/${rest}.png` }); else if (verb === "mode") await page.evaluate((m) => (globalThis as any).toybox.toy.setMode(m), rest); else if (verb === "look") await page.evaluate((m) => (globalThis as any).toybox.room.look(m), rest); else if (verb === "take") await page.evaluate((m) => (globalThis as any).toybox.room.take(m), rest);
  else if (verb === "click") await page.click(rest); else if (verb === "at") await page.mouse.click(v[0], v[1]); else if (verb === "key") await page.keyboard.press(rest as "Enter"); else if (verb === "drag") { await page.mouse.move(v[0], v[1]); await page.mouse.down(); for (let k = 1; k <= 12; k++) { await page.mouse.move(v[0] + ((v[2] - v[0]) * k) / 12, v[1] + ((v[3] - v[1]) * k) / 12); await Bun.sleep(16); } await page.mouse.up(); } else if (verb === "eval") console.log(await page.evaluate(rest)); else throw new Error(`unknown step ${verb}`);
}
await browser.close(); process.exit(bad ? 1 : 0);
