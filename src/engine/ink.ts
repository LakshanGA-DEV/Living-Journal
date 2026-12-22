import { PAGE, LINE, type Stroke, type PaperKind } from '../lib/strokes'
import type { DrawStroke, ToolId } from '../data/types'
export const TOOLS: Record<ToolId, { name: string; color: string; width: number; body: string }> = {
  pen: { name: 'Ink pen', color: '#1f2f6b', width: 0.45, body: '#1b2238' }, pencil: { name: 'Pencil', color: '#4a4a4e', width: 0.6, body: '#c98b2b' }, red: { name: 'Red pen', color: '#a8322a', width: 0.45, body: '#8f2a23' },
  green: { name: 'Green pen', color: '#2f6b45', width: 0.45, body: '#2b5a3c' }, gold: { name: 'Ochre brush pen', color: '#b9812c', width: 0.95, body: '#a87a34' }, eraser: { name: 'Eraser', color: '#ffffff', width: 5, body: '#e9ddd0' },
}
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export function inkSegment(x: Ctx, S: number, color: string, x0: number, y0: number, x1: number, y1: number, w: number) { x.strokeStyle = color; x.lineCap = 'round'; x.lineWidth = Math.max(0.8, w * S); x.beginPath(); x.moveTo(x0 * S, y0 * S); x.lineTo(x1 * S, y1 * S + (x0 === x1 && y0 === y1 ? 0.01 : 0)); x.stroke() }
/** Finished text stroke with the same pressure rhythm the live pen leaves. */
export function textStroke(x: Ctx, S: number, s: Stroke, color: string, width: number) { const p = s.pts; for (let i = 0; i + 3 < p.length; i += 2) { const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), w = width * Math.min(1.12, Math.max(0.74, 1.08 - L * 0.12)); inkSegment(x, S, color, p[i], p[i + 1], p[i + 2], p[i + 3], w) } }
const h = (n: number) => { const s = Math.sin(n * 91.17) * 43758.5453; return s - Math.floor(s) }
export function drawPart(x: Ctx, S: number, s: DrawStroke, from = 0) {
  const T = TOOLS[s.t], p = s.p, n = p.length / 3; if (!n) return
  const X = (i: number) => p[i * 3] / 100, Y = (i: number) => p[i * 3 + 1] / 100, P = (i: number) => p[i * 3 + 2] / 100
  x.globalCompositeOperation = s.t === 'eraser' ? 'destination-out' : 'source-over'
  if (n === 1) { inkSegment(x, S, T.color, X(0), Y(0), X(0), Y(0), s.w * (0.5 + P(0) * 0.8)) }
  for (let i = Math.max(1, from); i < n; i++) {
    const w = s.t === 'eraser' ? s.w : s.w * (s.t === 'gold' ? 0.35 + P(i) * 1.3 : 0.55 + P(i) * 0.85)
    if (s.t === 'pencil') { // graphite: many faint grains, denser with pressure
      const L = Math.hypot(X(i) - X(i - 1), Y(i) - Y(i - 1)), m = Math.max(1, Math.ceil(L * 14)); x.fillStyle = T.color
      for (let k = 0; k < m; k++) { const t = k / m, cx = X(i - 1) + (X(i) - X(i - 1)) * t, cy = Y(i - 1) + (Y(i) - Y(i - 1)) * t; for (let g = 0; g < 5; g++) { const a = h(i * 31 + k * 7 + g) * 6.28, r = Math.sqrt(h(i * 17 + k * 13 + g * 3)) * w * 0.55; x.globalAlpha = 0.10 + 0.30 * P(i) * h(i + k * 3 + g * 11); x.fillRect((cx + Math.cos(a) * r) * S, (cy + Math.sin(a) * r) * S, 0.13 * S, 0.13 * S) } } x.globalAlpha = 1
    } else inkSegment(x, S, T.color, X(i - 1), Y(i - 1), X(i), Y(i), w)
  }
  x.globalCompositeOperation = 'source-over'
}
export function paperBackground(kind: PaperKind, leading: number, size: number, S = 7) {
  const c = document.createElement('canvas'); c.width = PAGE.w * S; c.height = PAGE.h * S; const x = c.getContext('2d')!, lead = LINE * leading * Math.max(1, size * 0.96)
  x.fillStyle = '#f7f1e3'; x.fillRect(0, 0, c.width, c.height)
  const g = x.createRadialGradient(c.width / 2, c.height / 2, c.width * 0.3, c.width / 2, c.height / 2, c.width * 0.95); g.addColorStop(0, 'rgba(120,90,50,0)'); g.addColorStop(1, 'rgba(120,90,50,.10)'); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height)
  x.strokeStyle = 'rgba(90,120,150,.34)'; x.fillStyle = 'rgba(80,100,120,.42)'; x.lineWidth = 1.1; const L = (a: number, b: number, d: number, e: number) => { x.beginPath(); x.moveTo(a * S, b * S); x.lineTo(d * S, e * S); x.stroke() }
  if (kind === 'ruled') { for (let y = PAGE.top + lead + 1.4; y < PAGE.h - 6; y += lead) L(6, y, PAGE.w - 6, y); x.strokeStyle = 'rgba(180,80,70,.32)'; L(PAGE.left - 3, 6, PAGE.left - 3, PAGE.h - 6) }
  else if (kind === 'grid') { x.strokeStyle = 'rgba(90,120,150,.20)'; for (let y = 5; y < PAGE.h; y += 5) L(0, y, PAGE.w, y); for (let a = 4; a < PAGE.w; a += 5) L(a, 0, a, PAGE.h) }
  else if (kind === 'dots') for (let y = 5; y < PAGE.h; y += 5) for (let a = 4; a < PAGE.w; a += 5) { x.beginPath(); x.arc(a * S, y * S, 1.5, 0, 7); x.fill() }
  return c
}
/** Flat picture of a page for thumbnails and export: same strokes, same ink. */
export function renderPage(strokes: Stroke[], drawing: DrawStroke[] | undefined, page: number, st: { color: string; width: number; paper: PaperKind; leading: number; size: number }, S = 8) {
  const c = paperBackground(st.paper, st.leading, st.size, S), ink = document.createElement('canvas'); ink.width = c.width; ink.height = c.height; const x = ink.getContext('2d')!
  for (const s of drawing ?? []) drawPart(x, S, s); const y = c.getContext('2d')!; y.drawImage(ink, 0, 0); for (const s of strokes) if (s.page === page) textStroke(y, S, s, st.color, st.width); return c
}
