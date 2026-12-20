// Small shared helpers: easing, tweens on the showroom's own clock, and the canvas textures for the walls and glows.
import * as THREE from "three";

export const DEG = Math.PI / 180;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const easeIO = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A CSS-style cubic Bézier easing (x1, y1, x2, y2). */
export function bezier(x1: number, y1: number, x2: number, y2: number) {
  return (t: number) => {
    if (t <= 0) return 0; if (t >= 1) return 1;
    let lo = 0, hi = 1, u = t;
    for (let i = 0; i < 24; i++) {
      const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
      if (Math.abs(x - t) < 1e-5) break;
      if (x < t) lo = u; else hi = u;
      u = (lo + hi) / 2;
    }
    return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  };
}
/** Every camera move accelerates and settles on this curve. */
export const easeCam = bezier(0.66, 0, 0.34, 1);

interface Tween { t: number; dur: number; fn: (k: number) => void; res: () => void }
const tweens = new Set<Tween>();
/** Runs fn(k) for k 0 → 1 over dur seconds of showroom time; resolves at the end. */
export function tween(dur: number, fn: (k: number) => void, from = 0): Promise<void> {
  return new Promise((res) => { const tw: Tween = { t: from * dur, dur, fn, res }; tweens.add(tw); fn(from); });
}
export function stepTweens(dt: number) {
  for (const tw of tweens) {
    tw.t += dt; const k = Math.min(1, tw.t / tw.dur); tw.fn(k);
    if (k >= 1) { tweens.delete(tw); tw.res(); }
  }
}

/** Tileable value noise on a canvas (the plaster walls). */
export function noiseCanvas(size = 512, layers: [number, number][] = [[8, 0.5], [32, 0.3], [128, 0.2]]) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const ctx = c.getContext("2d")!; const img = ctx.createImageData(size, size);
  const acc = new Float32Array(size * size);
  for (const [cells, amp] of layers) {
    const g = new Float32Array(cells * cells).map(() => Math.random());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, fy = (y / size) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy); let tx = fx - x0, ty = fy - y0;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
      const a = g[y0 * cells + x0], b = g[y0 * cells + x1], cc = g[y1 * cells + x0], d = g[y1 * cells + x1];
      acc[y * size + x] += amp * (a + (b - a) * tx + (cc - a) * ty + (a - b - cc + d) * tx * ty);
    }
  }
  for (let i = 0; i < acc.length; i++) { const v = clamp(acc[i] + (Math.random() - 0.5) * 0.06, 0, 1) * 255; img.data.set([v, v, v, 255], i * 4); }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
/** A pale dot-grid wall: a grid of small round dots (and a faint ghost dot between them) on smooth white plaster, drawn once.
 *  The same picture is the bump map, so the dots read as shallow round pits. */
export function flutedCanvas(size = 512, dots = 16) {
  const c = document.createElement("canvas"); c.width = c.height = size; const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, size, size);
  const pitch = size / dots;
  for (let j = 0; j < dots; j++) for (let i = 0; i < dots; i++) {
    const x = (i + 0.5) * pitch, y = (j + 0.5) * pitch;
    ctx.fillStyle = "#c9c9ce"; ctx.beginPath(); ctx.arc(x, y, pitch * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e2e2e6"; ctx.beginPath(); ctx.arc(x + pitch / 2, y + pitch / 2, pitch * 0.07, 0, Math.PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
