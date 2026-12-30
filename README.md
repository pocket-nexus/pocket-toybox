# Pocket Toybox

A shelf with 64 M5Stack products, a table, and a box of cables. Take a board, plug parts into it, and it runs.

**https://toybox.pocketjs.dev**

- **The room** is for hands: a 3D shelf and a cutting mat. Drag parts to sockets. Turn their knobs. Hold a candle to the thermometer.
- **The bench** is for heads: the same gadget laid out flat, with its code, its drivers, every knob, and the bytes on each wire.

Every board runs real [PocketJS](https://pocketjs.dev). Every part has a driver in TypeScript that sends what it would send to the real chip. On the other end sits a model of that chip, register by register. The same driver runs on a real board, where the native component `pocket_bus` stands behind the port.

## What is real

| | |
|---|---|
| 37 boards, 25 units, 2 bases | on the shelf, to scale |
| 37 boards | run PocketJS in the browser |
| 25 units | have a driver and a simulated chip |
| Tab5, StopWatch, StickS3, CoreS3, CoreS3 SE, CoreS3 Lite, AtomS3R | take a gadget over USB (Chrome or Edge). Drivers tested against simulated chips, the StickS3 runtime in an emulator, the others only compiled. **Nothing has run on hardware yet** |
| the other 30 boards | simulated only: without PSRAM they cannot hold the JavaScript engine, or nobody has written their runtime yet |

## A driver

```ts
import { defineUnitDriver } from "@pocketjs/targets/drivers/unit";

export const sensor = defineUnitDriver({
  id: "me.sensor", title: "My sensor", signal: "i2c", addresses: [0x44],
  state: { level: "f32" },
  start(port, ctx) {
    const chip = port.i2c();
    return { every: 200, async poll() { const [b] = await chip.read(0x01); ctx.set("level", b! / 255); } };
  },
});
```

An app uses it as `useUnit(sensor, { port: "A" })`, then `sensor.level()`. In the toybox the cables write that line: see `rig.ts` of any gadget. Open a driver on the bench and change it, and the gadget runs your copy.

## Work on it

The unit drivers live in [pocket-targets](https://github.com/pocket-nexus/pocket-targets), pinned to a commit in `package.json`.

```sh
bun install
bun tools/build.ts          # dist/
bun tools/serve.ts          # http://localhost:4173
bun test tests              # boards, parts, wiring, recipes, chips, USB
bun tests/page.ts           # the built site, with a real mouse in Chrome
bun tools/lab.ts cores3 unit-env-iii unit-fan --shot out.png
bun tools/sides.ts sides tab5 # six sides of a product with its sockets, in millimetres
bunx wrangler deploy
```

Where a board has its sockets is measured on M5Stack's photographs and drawings and stands in `src/catalog/shapes.ts`. Is one in the wrong place? Compare the six sides with the real thing, and open an issue.

The site builds without firmware too; then "Put it on a real one" has nothing to write. `bun tools/firmware.ts` builds the runtimes, and needs ESP-IDF 6 and Espressif's Rust toolchain. The built ones are attached to the [releases](https://github.com/pocket-nexus/pocket-toybox/releases): unpack them into `.build/firmware`.

| Folder | |
|---|---|
| `src/catalog` | the products: ports, screens, keys, recipes |
| `src/core` | what a gadget is, and the rules of its wires |
| `src/sim` | the bus and the chips |
| `src/run`, `src/compiler` | a worker for each board, and one that compiles |
| `src/room`, `src/bench`, `src/ui` | the two views |
| `src/usb`, `firmware` | the way onto a real board |
| `src/apps` | the gadgets' own programs |

MIT. Where the models, fonts and older code come from: [NOTICE.md](./NOTICE.md). Not affiliated with M5Stack.
