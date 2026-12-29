/** The boards that take an app over USB, by their id in the catalogue. */
export type FlashBoard = "tab5" | "stopwatch" | "sticks3" | "cores3" | "cores3-se" | "cores3-lite" | "atoms3r";

/** What the browser's compiler makes of an app: the script and its styles, fonts and pictures. */
export interface Program { readonly js: string; readonly pak: Uint8Array }

/** Names the app on the board. */
export interface AppMeta {
  /** lower case letters, digits and "-" */
  readonly id: string;
  readonly title: string;
}

/** What an app has to be compiled for. */
export interface HostFacts {
  /** id of the target in @pocketjs/targets */
  readonly target: string;
  readonly name: string;
  /** logical pixels */
  readonly width: number;
  readonly height: number;
  /** screen pixels per logical one */
  readonly density: number;
  readonly hz: number;
  readonly touch: boolean;
}
