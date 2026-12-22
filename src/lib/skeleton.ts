import type { Glyph } from './strokes'
/** For characters outside the pen fonts (Tamil, Hindi, Japanese, emoji...): thin the shape to a centre line and trace it into strokes. */
export function thin(b: Uint8Array, W: number, H: number) {
  const N = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1]; let ch = true
  while (ch) { ch = false
    for (const step of [0, 1]) { const del: number[] = []
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!b[i]) continue
        const p = N.map((o) => b[i + o]); const s = p.reduce((a, v) => a + v, 0); if (s < 2 || s > 6) continue
        let t = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) t++; if (t !== 1) continue
        if (step ? p[0] * p[2] * p[6] || p[0] * p[4] * p[6] : p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) continue
        del.push(i) }
      for (const i of del) b[i] = 0; if (del.length) ch = true } }
}
export function trace(b: Uint8Array, W: number, H: number): number[][] {
  const out: number[][] = [], N = [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1], seen = new Uint8Array(W * H)
  const nb = (i: number) => N.map((o) => i + o).filter((j) => b[j])
  const walk = (s: number) => { const p = [s]; seen[s] = 1; let c = s, dx = 0, dy = 0
    for (;;) { const o = nb(c).filter((j) => !seen[j]); if (!o.length) break
      o.sort((a, q) => { const f = (j: number) => ((j % W) - (c % W)) * dx + (((j / W) | 0) - ((c / W) | 0)) * dy; return f(q) - f(a) })
      const n = o[0]; dx = dx * 0.6 + ((n % W) - (c % W)); dy = dy * 0.6 + (((n / W) | 0) - ((c / W) | 0)); seen[n] = 1; p.push(n); c = n }
    return p }
  const px: number[] = []; for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (b[y * W + x]) px.push(y * W + x)
  for (const pass of [1, 0]) for (const i of px) if (!seen[i] && (pass ? nb(i).length === 1 : true)) { const p = walk(i); if (p.length > 2 || nb(i).length === 0) out.push(p.flatMap((j) => [j % W, (j / W) | 0])) }
  return out
}
/** Colour emoji are filled shapes, which would thin down to a dot. Draw them the way a person would: the outline, then the features inside. */
function colourParts(d: Uint8ClampedArray, b: Uint8Array, W: number, H: number, n: number): Uint8Array[] | null {
  let sat = 0; const lum: number[] = []; const L = (i: number) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11
  for (let i = 0; i < b.length; i++) if (b[i]) { sat += Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) - Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); lum.push(L(i)) }
  if (sat / n < 25) return null
  const mid = lum.sort((p, q) => p - q)[lum.length >> 1], edge = new Uint8Array(b.length), inner = new Uint8Array(b.length)
  const deep = (i: number, r: number) => b[i - r] && b[i + r] && b[i - r * W] && b[i + r * W]
  for (let y = 5; y < H - 5; y++) for (let x = 5; x < W - 5; x++) { const i = y * W + x; if (!b[i]) continue; if (!deep(i, 2)) edge[i] = 1; else if (deep(i, 5) && Math.abs(L(i) - mid) > 48) inner[i] = 1 }
  return [edge, inner]
}
const smooth = (p: number[]) => { const q = p.slice(); for (let r = 0; r < 3; r++) for (let k = 2; k < q.length - 2; k++) q[k] = (q[k - 2] + 2 * q[k] + q[k + 2]) / 4; const o: number[] = []; for (let k = 0; k < q.length; k += 6) o.push(q[k], q[k + 1]); if (q.length % 6 !== 2 || o.length < 4) o.push(q[q.length - 2], q[q.length - 1]); return o }
const cache = new Map<string, Glyph | null>()
export function skeletonGlyph(c: string): Glyph | null {
  if (cache.has(c)) return cache.get(c)!
  let g: Glyph | null = null
  try {
    const F = 72, W = 200, H = 130, base = 92, cv = document.createElement('canvas'); cv.width = W; cv.height = H
    const x = cv.getContext('2d', { willReadFrequently: true })!; x.font = `${F}px "Noto Sans Tamil","Noto Sans Devanagari","Nirmala UI","Tamil Sangam MN","Kohinoor Devanagari","Hiragino Sans","Noto Sans CJK JP",system-ui,sans-serif`
    const w = Math.min(W - 16, x.measureText(c).width); x.fillText(c, 8, base)
    const d = x.getImageData(0, 0, W, H).data, b = new Uint8Array(W * H); let n = 0
    for (let i = 0; i < b.length; i++) { b[i] = d[i * 4 + 3] > 110 ? 1 : 0; n += b[i] }
    for (let i = 0; i < W; i++) b[i] = b[(H - 1) * W + i] = 0; for (let j = 0; j < H; j++) b[j * W] = b[j * W + W - 1] = 0
    if (n) { const parts = colourParts(d, b, W, H, n) ?? [b]; for (const q of parts) thin(q, W, H); const k = 760 / F, s = parts.flatMap((q) => trace(q, W, H)).map((p) => smooth(p).map((v, i) => Math.round(i % 2 ? (base - v) * k : (v - 8) * k))); if (s.length) g = [Math.round(w * k + 40), s] }
  } catch { /* no canvas: caller draws a box so nothing is silently dropped */ }
  cache.set(c, g); return g
}
