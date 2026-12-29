// SH1107 (Unit OLED) and the drawing processor of the Unit LCD.
import type { PartKind, Picture, Shown } from "../contract.ts";
import { Registers } from "./chip.ts";

const picture = (width: number, height: number): Picture => ({ width, height, rgba: new Uint8Array(width * height * 4).fill(255), version: 0 });

/** SH1107: 128 columns in 16 pages of 8 rows; the glass shows columns 32 to 95. */
export const oled: PartKind = {
  controls: [],
  create({ random }) {
    const ram = Uint8Array.from({ length: 128 * 16 }, () => (random() < 0.5 ? 0 : random() * 256)); // noise after power-up
    const screen = picture(128, 64);
    let page = 0, column = 0, on = false, inverse = false, all = false, contrast = 0x80, start = 0, segments = 0, scan = 0, vertical = false, old = true;
    /** Commands that take a second byte. */
    const args = new Set([0x81, 0xa8, 0xad, 0xd3, 0xd5, 0xd9, 0xda, 0xdb, 0xdc]);
    let open = 0;
    function command(c: number) {
      if (open) { if (open === 0x81) contrast = c; if (open === 0xdc) start = c & 127; open = 0; return; }
      if (args.has(c)) { open = c; return; }
      if (c < 0x10) column = (column & 0x70) | c;
      else if (c < 0x18) column = (column & 0x0f) | ((c & 7) << 4);
      else if (c === 0x20 || c === 0x21) vertical = c === 0x21;
      else if (c === 0xa0 || c === 0xa1) segments = c & 1;
      else if (c === 0xa4 || c === 0xa5) all = c === 0xa5;
      else if (c === 0xa6 || c === 0xa7) inverse = c === 0xa7;
      else if (c === 0xae || c === 0xaf) on = c === 0xaf;
      else if (c >= 0xb0 && c <= 0xbf) page = c & 15;
      else if (c >= 0xc0 && c <= 0xcf) scan = (c >> 3) & 1;
    }
    function dots(b: number) {
      ram[page * 128 + column] = b;
      if (!vertical) column = (column + 1) & 127;
      else if (++page > 15) { page = 0; column = (column + 1) & 127; }
    }
    function paint() {
      const bright = on ? 0.35 + (0.65 * contrast) / 255 : 0;
      for (let row = 0; row < 128; row++) for (let x = 0; x < 64; x++) {
        const col = segments ? 95 - x : 32 + x, line = ((scan ? 127 - row : row) + start) & 127;
        const lit = all || ((ram[(line >> 3) * 128 + col]! >> (line & 7)) & 1) === 1 ? !inverse : inverse;
        // The unit lies on its side: its rows are our columns, from the right.
        const i = (x * 128 + (127 - row)) * 4, v = lit ? 255 * bright : 0;
        screen.rgba[i] = v * 0.93; screen.rgba[i + 1] = v * 0.97; screen.rgba[i + 2] = v;
      }
      screen.version++;
      old = false;
    }
    return {
      world: {}, get shown(): Shown { if (old) paint(); return { on, screen }; },
      addresses: () => [0x3c],
      i2cWrite(_, b) {
        // A control byte says what follows: bit 6 dots or commands, bit 7 that only one byte does.
        for (let i = 0; i < b.length; ) {
          const control = b[i++]!, end = control & 0x80 ? i + 1 : b.length;
          for (; i < end && i < b.length; i++) if (control & 0x40) dots(b[i]!); else command(b[i]!);
        }
        if (b.length > 1) old = true;
        return true;
      },
      i2cRead: (_, length) => new Uint8Array(length).fill(on ? 0x07 : 0x47),
    };
  },
};

/** Unit LCD: an ESP32 with a queue of commands, a picture memory of 135 x 240 and the ST7789 behind it. */
export const lcd: PartKind = {
  controls: [],
  create({ now }) {
    const W = 240, H = 135, screen = picture(W, H), fb = new Uint32Array(W * H);
    let queue: { cost: number; run(): void }[] = [], ink = 0xffffff, rotate = 0, light = 128, inverse = false, asleep = false, old = true;
    let xs = 0, xe = 134, ys = 0, ye = 239, cx = 0, cy = 0, spent = now(), answer: number[] = [];
    /** Seen with the picture turned by 1, which is how the unit lies on the table. */
    function put(x: number, y: number, rgb: number) {
      const [px, py] = [[y, H - 1 - x], [x, y], [W - 1 - y, x], [W - 1 - x, H - 1 - y]][rotate & 3]!;
      if (px! >= 0 && py! >= 0 && px! < W && py! < H) fb[py! * W + px!] = rgb;
    }
    function rect(x0: number, y0: number, x1: number, y1: number) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, ink); }
    /** Colours of 1 to 4 bytes, by the last three bits of the command. */
    const colour = (b: Uint8Array, i: number, size: number) => {
      if (size === 1) { const v = b[i]!; return (Math.round(((v >> 5) * 255) / 7) << 16) | (Math.round((((v >> 2) & 7) * 255) / 7) << 8) | ((v & 3) * 85); }
      if (size === 2) { const v = (b[i]! << 8) | b[i + 1]!; return (Math.round(((v >> 11) * 255) / 31) << 16) | (Math.round((((v >> 5) & 63) * 255) / 63) << 8) | Math.round(((v & 31) * 255) / 31); }
      const o = size === 4 ? i + 1 : i;
      return (b[o]! << 16) | (b[o + 1]! << 8) | b[o + 2]!;
    };
    function pixel(rgb: number) { put(cx, cy, rgb); if (++cx > xe) { cx = xs; if (++cy > ye) cy = ys; } }
    /** It works through about 2000 commands and 8 million dots a second. */
    function work() {
      let time = now() - spent;
      while (queue.length && queue[0]!.cost <= time) { const job = queue.shift()!; job.run(); time -= job.cost; spent += job.cost; old = true; }
      if (!queue.length) spent = now();
    }
    const later = (dots: number, run: () => void) => { if (queue.length < 255) queue.push({ cost: 0.5 + dots / 8000, run }); }; // too much is lost
    const sizes: Record<number, number> = { 0x20: 1, 0x21: 1, 0x22: 2, 0x23: 7, 0x2a: 3, 0x2b: 3, 0x36: 2, 0x38: 2, 0x39: 2, 0x3a: 2, 0x51: 2, 0x52: 3, 0x53: 4, 0x54: 5, 0x60: 3, 0x61: 4, 0x62: 5, 0x63: 6, 0x64: 7, 0x68: 5, 0x69: 6, 0x6a: 7, 0x6b: 8, 0x6c: 9 };
    function take(b: Uint8Array): number {
      const c = b[0]!, size = c & 7;
      if (c === 0x04) { answer = [0x77, 0x89, 0x00, 0x03]; return 1; }
      if (c === 0x09) { work(); answer = [255 - queue.length]; return 1; }
      if (c >= 0x41 && c <= 0x44) { const data = b.slice(1); later(data.length / size, () => { for (let i = 0; i + size <= data.length; i += size) pixel(colour(data, i, size)); }); return b.length; }
      if (c === 0xff) { if (b[1] === 0x77 && b[2] === 0x89 && b[3] === 0xff) { queue = []; fb.fill(0); rotate = 0; ink = 0xffffff; light = 128; old = true; } return 4; }
      const n = sizes[c];
      if (!n) return 1; // NOP, and what it does not know
      const a = b.slice(0, n);
      if (a.length < n) return n; // cut off: nothing happens
      if (c === 0x20 || c === 0x21) later(0, () => { inverse = c === 0x21; });
      if (c === 0x22) later(0, () => { light = a[1]!; });
      if (c === 0x2a) later(0, () => { [xs, xe] = [a[1]!, a[2]!]; cx = xs; });
      if (c === 0x2b) later(0, () => { [ys, ye] = [a[1]!, a[2]!]; cy = ys; });
      if (c === 0x36) later(0, () => { rotate = a[1]! & 7; });
      if (c === 0x39) later(0, () => { asleep = a[1] === 1; });
      if (c >= 0x51 && c <= 0x54) later(0, () => { ink = colour(a, 1, size); });
      if (c >= 0x60 && c <= 0x64) later(1, () => { if (size) ink = colour(a, 3, size); put(a[1]!, a[2]!, ink); });
      if (c >= 0x68 && c <= 0x6c) later(Math.max(0, a[3]! - a[1]! + 1) * Math.max(0, a[4]! - a[2]! + 1), () => { if (c > 0x68) ink = colour(a, 5, c - 0x68); rect(a[1]!, a[2]!, a[3]!, a[4]!); });
      return n;
    }
    return {
      world: {},
      get shown(): Shown {
        work();
        if (old) {
          const bright = asleep ? 0 : light / 255;
          for (let i = 0; i < fb.length; i++) { const c = inverse ? fb[i]! ^ 0xffffff : fb[i]!; screen.rgba[i * 4] = (c >> 16) * bright; screen.rgba[i * 4 + 1] = ((c >> 8) & 255) * bright; screen.rgba[i * 4 + 2] = (c & 255) * bright; }
          screen.version++; old = false;
        }
        return { on: !asleep && light > 0, screen };
      },
      addresses: () => [0x3e],
      i2cWrite(_, b) { work(); for (let i = 0; i < b.length; ) i += take(b.subarray(i)); return true; },
      i2cRead: (_, length) => Uint8Array.from({ length }, (_v, i) => answer[Math.min(i, answer.length - 1)] ?? 0),
      tick: work,
    };
  },
};

/** ES8311 and the port expander before the amplifier. It is heard when both chips are set up for it. */
export const voiceBase: PartKind = {
  controls: [],
  create() {
    let hz = 0;
    const reset = () => { codec.bytes.fill(0); codec.put(0xfd, [0x83, 0x11, 0x00]); codec.bytes[0x12] = 0x02; codec.bytes[0x0d] = 0xfc; };
    const codec: Registers = new Registers({ written(register) { if (register === 0 && (codec.bytes[0]! & 0x1f) === 0x1f) reset(); codec.put(0xfd, [0x83, 0x11]); } });
    const pins = new Registers();
    reset();
    pins.bytes[0x01] = 0xa0; pins.bytes[0x07] = 0xff;
    const heard = () => {
      const c = codec.bytes, p = pins.bytes;
      const dac = c[0x00]! & 0x80 && c[0x0d] === 0x01 && c[0x12] === 0x00 && c[0x13]! & 0x10 && !(c[0x31]! & 0x60) && c[0x32]! > 0;
      return !!dac && (p[0x03]! & 1) === 1 && (p[0x07]! & 1) === 0 && (p[0x05]! & 1) === 1;
    };
    return {
      world: {}, get shown(): Shown { return { tone: heard() ? hz : 0 }; },
      addresses: () => [0x18, 0x43],
      i2cWrite: (address, b) => (address === 0x18 ? codec : pins).write(b),
      i2cRead: (address, length) => (address === 0x18 ? codec : pins).read(length),
      sound(value) { hz = value; },
    };
  },
};
