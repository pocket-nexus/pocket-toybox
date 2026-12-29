import type { PartKind } from "../contract.ts";

/** PCA9548A: one register. Every bit joins a socket to the bus, from the STOP of the write on. */
export const pahub: PartKind = {
  controls: [],
  create({ address = 0x70 }) {
    let open = 0;
    return {
      world: {}, shown: {}, addresses: () => [address],
      i2cWrite(_, b) { if (b.length) open = b[b.length - 1]!; return true; },
      i2cRead: (_, length) => new Uint8Array(length).fill(open),
      reaches: (socket) => ((open >> Number(socket)) & 1) === 1,
    };
  },
};
