// The browser packs what `pocket compile` writes for the same app and board, and the board's host contract admits it.
import { describe, expect, test } from "bun:test";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { admissionHost, admitBundle } from "pocketjs/contracts/spec/admission.ts";
import { BUNDLE_SECTION, decodeBundle, decodeHostInputs, findSection, type Bundle } from "pocketjs/contracts/spec/bundle.ts";
import { profileDocument, targetProfile } from "pocketjs/hosts/contract.ts";
import { verifyBundle } from "pocketjs/tools/bundle.ts";
import { FLASH_BOARDS, type FlashBoard } from "../../src/usb/firmware.ts";
import { CONTRACTS, HOSTS } from "../../src/usb/hosts.ts";
import { pack, PAK_ALIGN } from "../../src/usb/pack.ts";
import type { Program } from "../../src/usb/types.ts";
import { ROOT } from "../../tools/paths.ts";

const META = { id: "hello", title: "Hello" };
/** `pocket compile` of a small app for the host contract that the board's runtime is built with: the board's own without QuickJS bytecode. */
function official(id: FlashBoard): Bundle {
  const { width, height, hz } = HOSTS[id], out = join(ROOT, ".build/official-pack", id), { bytecode: _, ...contract } = CONTRACTS[id]; cpSync(join(ROOT, "firmware/waiting"), out, { recursive: true });
  const app = { id: `dev.pocketjs.toybox.${META.id}`, title: META.title, output: META.id, entry: "main.tsx", framework: "solid", tickHz: hz, viewport: { fixed: { logical: [width, height], presentation: "native" } }, features: contract.capabilities };
  writeFileSync(join(out, "host.json"), JSON.stringify(contract)); writeFileSync(join(out, "pocket.host.config.ts"), `import { defineHostConfig } from "@pocketjs/framework/host-config";\nimport { TARGETS } from "../../../firmware/boards.ts";\nexport default defineHostConfig({ host: TARGETS[${JSON.stringify(id)}], app: ${JSON.stringify(app)} as never });\n`);
  const run = Bun.spawnSync(["bun", join(ROOT, "node_modules/@pocketjs/framework/tools/pocket.ts"), "compile", "--config", join(out, "pocket.host.config.ts"), "--target", join(out, "host.json"), "--outdir", join(out, "out"), "--plan-dir", join(out, "out"), "--output", join(out, "app.pkb")], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
  if (!run.success) throw new Error(run.stderr.toString() + run.stdout.toString()); return decodeBundle(new Uint8Array(readFileSync(join(out, "app.pkb"))));
}
const programOf = (b: Bundle): Program => ({ js: text(findSection(b, BUNDLE_SECTION.js)).replace(/\0+$/, ""), pak: findSection(b, BUNDLE_SECTION.pak)! });
const text = (bytes: Uint8Array | null) => new TextDecoder().decode(bytes!);

describe("pack", () => {
  test.each([...FLASH_BOARDS])("%s: the bundle of pocket compile", async (id) => {
    const theirs = official(id), program = programOf(theirs), image = await pack(program, META, id), ours = verifyBundle(image);
    expect(ours.sections.map((s) => s.kind)).toEqual(theirs.sections.map((s) => s.kind)); expect({ ...ours, sections: 0 }).toEqual({ ...theirs, sections: 0 });
    // The same bytes, plan and hashes too; only the script is filled up to the next 64 KiB.
    for (const kind of [BUNDLE_SECTION.identity, BUNDLE_SECTION.plan, BUNDLE_SECTION.hostInputs]) expect(text(findSection(ours, kind))).toBe(text(findSection(theirs, kind)));
    expect(text(findSection(ours, BUNDLE_SECTION.js)).replace(/\n*\0$/, "")).toBe(program.js.trimEnd()); expect(Bun.hash(findSection(ours, BUNDLE_SECTION.pak)!)).toBe(Bun.hash(program.pak));
    // What the native side checks before it runs a bundle, for this board and the others.
    for (const of of FLASH_BOARDS) expect([of, admitBundle(ours, admissionHost(profileDocument(HOSTS[of].target, targetProfile(CONTRACTS[of])), "")).ok]).toEqual([of, HOSTS[of].target === HOSTS[id].target]);
  }, 60000);

  test("the pak starts at a multiple of 64 KiB, so an edit of the code leaves it where it is", async () => {
    const pak = new Uint8Array(70_000).map((_, i) => i * 7), at = async (js: string) => Buffer.from(await pack({ js, pak }, META, "sticks3")).indexOf(pak.subarray(0, 4096));
    const start = await at("let a = 1;"); expect(start).toBeGreaterThan(0); expect(start % PAK_ALIGN).toBe(0); expect(await at("let a = 1;\n// a little more")).toBe(start);
  });

  test("the other boards take no app", () => { expect(pack({ js: "", pak: new Uint8Array() }, META, "atoms3")).rejects.toThrow("atoms3 takes no app"); });
});
