// Small sounds, all made here: a click when a plug goes in, and the voices of the buzzers.
let ctx: AudioContext | undefined, out: GainNode | undefined, muted = false;
export function wake() { if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ctx.destination); } if (ctx.state === "suspended") void ctx.resume(); }
export function setMuted(m: boolean) { muted = m; if (out && ctx) out.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02); }
function hit(at: number, hz: number, to: number, long: number, loud: number, type: OscillatorType = "sine") { if (!ctx || !out) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.type = type; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(to, t + long); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0008, t + long); o.connect(g).connect(out); o.start(t); o.stop(t + long + 0.02); }
function tick(at: number, long: number, loud: number, band: number) { if (!ctx || !out) return; const n = Math.ceil(ctx.sampleRate * long), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = "bandpass"; f.frequency.value = band; f.Q.value = 1.4; g.gain.value = loud; s.connect(f).connect(g).connect(out); s.start(ctx.currentTime + at); }
export type Sound = "click" | "unplug" | "no" | "pick" | "drop" | "sad" | "relay" | "key" | "whoosh" | "quack";
export function sound(s: Sound) {
  if (!ctx || muted) return;
  if (s === "click") { tick(0, 0.03, 0.9, 2600); tick(0.055, 0.04, 1.3, 1500); hit(0.055, 210, 120, 0.08, 0.4); }
  else if (s === "unplug") { tick(0, 0.05, 0.9, 1200); hit(0, 190, 330, 0.07, 0.25); }
  else if (s === "no") { hit(0, 170, 150, 0.09, 0.4, "triangle"); hit(0.12, 140, 120, 0.12, 0.4, "triangle"); }
  else if (s === "pick") { tick(0, 0.03, 0.5, 900); hit(0, 320, 480, 0.06, 0.13); } else if (s === "drop") { tick(0, 0.05, 0.9, 420); hit(0, 130, 70, 0.09, 0.45); }
  else if (s === "sad") { hit(0, 300, 180, 0.28, 0.16, "triangle"); } else if (s === "relay") tick(0, 0.022, 1.3, 3200); else if (s === "key") { tick(0, 0.02, 0.6, 2000); }
  else if (s === "whoosh") tick(0, 0.22, 0.35, 500); else { hit(0, 620, 330, 0.11, 0.18, "sawtooth"); hit(0.13, 560, 290, 0.13, 0.18, "sawtooth"); }
}
/** One voice for every part that hums: buzzers by tone, fans and motors by speed. */
const voices = new Map<string, { o: OscillatorNode; g: GainNode }>();
export function voice(id: string, hz: number, loud: number, type: OscillatorType = "square") {
  if (!ctx || !out) return; let v = voices.get(id); if (hz <= 0 || loud <= 0) { if (v) { v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.008); const dead = v; voices.delete(id); setTimeout(() => dead.o.stop(), 80); } return; }
  if (!v) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; g.gain.value = 0; o.connect(g).connect(out); o.start(); voices.set(id, (v = { o, g })); }
  v.o.frequency.setTargetAtTime(Math.min(12000, hz), ctx.currentTime, 0.004); v.g.gain.setTargetAtTime(loud, ctx.currentTime, 0.008);
}
export function hush(keep: Set<string>) { for (const id of voices.keys()) if (!keep.has(id)) voice(id, 0, 0); }
