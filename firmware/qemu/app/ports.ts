// Works the ports of the board the app runs on and sends what came back to the console, one line of JSON each
// (tools/firmware-qemu.ts reads them). What needs a part on the port is only tried: QEMU has none.
import { BusError, busPort, busPorts, encodeI2c, receive, sleep, WHITE, WireLine, write, YELLOW } from "@pocketjs/targets/drivers/bus";

const device = (globalThis as unknown as { pocketDevice?: { request(text: string): unknown } }).pocketDevice;

export async function tryPorts(frame: () => number) {
  const tell = (what: string, value: unknown) => void device?.request(`bus ${JSON.stringify({ what, value })}`);
  const attempt = async (what: string, job: () => Promise<unknown>) => {
    const from = frame(), t0 = globalThis.pocketBus!.now();
    let value: unknown;
    try { value = { ok: (await job()) ?? null }; } catch (e) { value = { status: e instanceof BusError ? e.status : `${e}` }; }
    tell(what, { ...(value as object), frames: frame() - from, ms: Math.round(globalThis.pocketBus!.now() - t0) });
  };
  if (!globalThis.pocketBus) return tell("missing", true);
  const bus = globalThis.pocketBus, port = busPort("A"), yellow = new WireLine(port, YELLOW), white = new WireLine(port, WHITE);
  tell("ports", busPorts());

  // What is refused at once
  const none = new Uint8Array(0);
  tell("refused", { port: bus.submit("Z", 4, Uint8Array.of(0)), op: bus.submit("A", 99, none), big: bus.submit("A", 8, new Uint8Array(5000)) });
  let thrown = "";
  try { bus.submit("A", 4, [0] as never); } catch (e) { thrown = (e as Error).name; }
  tell("thrown", thrown);

  await attempt("high", async () => { await yellow.set(true); return yellow.level(); });
  await attempt("low", async () => { await yellow.set(false); return yellow.level(); });
  // In order, though all of them are handed over in one frame
  await attempt("order", () => Promise.all([yellow.set(true), yellow.level(), yellow.set(false), yellow.level(), yellow.set(true), yellow.level()]).then((r) => [r[1], r[3], r[5]]));
  await attempt("busy", async () => {
    const all = await Promise.allSettled(Array.from({ length: 40 }, () => yellow.level()));
    return { done: all.filter((r) => r.status === "fulfilled").length, busy: all.filter((r) => r.status === "rejected" && (r.reason as BusError).status === -5).length };
  });
  await attempt("wire 2", () => port.transact(4, Uint8Array.of(2)));
  await attempt("mode 9", () => port.transact(3, Uint8Array.of(0, 9)));
  await attempt("cut script", () => port.transact(1, encodeI2c(0x44, [write(0x24, 0), receive(6)]).slice(0, -2)));
  await attempt("empty", () => port.transact(5, none));
  await attempt("sleep", () => sleep(100));
  await attempt("input", async () => { await white.input("up"); return typeof (await white.level()); });

  await attempt("pwm", () => yellow.pwm(1000, 0.5));
  await attempt("servo", () => yellow.pwm(50, 0.075));
  await attempt("pwm full", () => yellow.pwm(440, 1));
  await attempt("pwm 1 Hz", () => yellow.pwm(1, 0.5));
  await attempt("two pwm", () => white.pwm(2000, 0.25));
  await attempt("pwm off", async () => { await yellow.pwm(0, 0); return yellow.level(); });

  await attempt("adc", () => yellow.millivolts());
  await attempt("probe", () => port.transact(2, Uint8Array.of(0x44, 20, 0)));
  await attempt("i2c", () => port.transact(1, encodeI2c(0x44, [write(0x24, 0), receive(6)], 50)));
  await attempt("wire after i2c", async () => { await yellow.set(true); return yellow.level(); });
  await attempt("pixels", () => white.pixels(0xff0000, 0x00ff00, 0x0000ff));
  await attempt("after pixels", async () => { await white.set(true); return white.level(); });
  tell("end", frame());
}
