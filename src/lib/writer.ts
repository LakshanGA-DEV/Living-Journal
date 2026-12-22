import { commonPrefix, type Layout, type Stroke } from './strokes'
export interface Tip { x: number; y: number; lift: number; page: number; down: boolean; dx: number; dy: number }
export interface InkSink { segment(s: Stroke, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number): void; stroke(s: Stroke): void; clearFrom(strokes: Stroke[], n: number): void; /** The stroke list changed but the first n strokes on paper are still right. */ setStrokes?(strokes: Stroke[], n: number): void }
/** Drives the pen along the strokes. The same tip position moves the hand and lays the ink, so they cannot drift apart. */
export class Writer {
  layout: Layout | null = null
  done = 0; speed = 1; playing = false
  readonly tip: Tip = { x: 30, y: 30, lift: 12, page: 0, down: false, dx: 1, dy: 0 }
  private seg = 0; private at = 0; private travel: { x: number; y: number; t: number; T: number; h: number; page: number } | null = null; private hold = 0; private v = 0; private clock = 0; private w = 0.7
  onProgress?: () => void; onPage?: (p: number) => void; onDone?: () => void
  constructor(private ink: InkSink) {}
  get total() { return this.layout?.strokes.length ?? 0 }
  get finished() { return !!this.layout && this.done >= this.layout.strokes.length }
  get charsWritten() { const s = this.layout?.strokes; return !s?.length ? 0 : this.done >= s.length ? Infinity : s[this.done].char }
  /** Swap in a new layout; strokes already on paper and unchanged stay put. */
  setLayout(l: Layout, keepInk = true) {
    const keep = this.layout && keepInk ? Math.min(commonPrefix(this.layout.strokes, l.strokes), this.done) : 0
    const same = keep === this.done && !!this.layout && this.done < this.layout.strokes.length && this.done < l.strokes.length && commonPrefix([this.layout.strokes[this.done]], [l.strokes[this.done]]) === 1
    this.layout = l; this.ink.setStrokes?.(l.strokes, keep)
    if (!same) { if (this.done !== keep || this.seg || this.at) this.ink.clearFrom(l.strokes, keep); this.done = keep; this.seg = 0; this.at = 0; this.travel = null }
  }
  finishAll() { const l = this.layout; if (!l) return; for (; this.done < l.strokes.length; this.done++) this.ink.stroke(l.strokes[this.done]); this.seg = 0; this.at = 0; this.travel = null; const s = l.strokes[l.strokes.length - 1]; if (s) { if (s.page !== this.tip.page) { this.tip.page = s.page; this.onPage?.(s.page) } this.tip.x = s.pts[s.pts.length - 2] + 3; this.tip.y = s.pts[s.pts.length - 1]; this.tip.lift = 5; this.tip.down = false } this.playing = false; this.onProgress?.(); this.onDone?.() }
  reset() { this.done = 0; this.seg = 0; this.at = 0; this.travel = null; this.playing = false }
  update(dt: number) {
    if (!this.playing || !this.layout) return
    let left = Math.min(dt, 0.1) * this.speed; const S = this.layout.strokes, t = this.tip; let guard = 0
    while (left > 1e-5 && guard++ < 4000) {
      if (this.done >= S.length) { this.playing = false; t.down = false; t.lift = 5; this.onDone?.(); break }
      const s = S[this.done]
      if (this.hold > 0) { const u = Math.min(this.hold, left); this.hold -= u; left -= u; continue }
      if (!this.seg && !this.at && !t.down && !this.travel) { // pen-up move to where this stroke starts
        const d = Math.hypot(s.pts[0] - t.x, s.pts[1] - t.y), np = s.page !== t.page
        this.travel = { x: t.x, y: t.y, t: 0, T: np ? 0.9 : 0.035 + d / (90 + d * 2.2), h: Math.min(7, 0.7 + d * 0.11), page: s.page }
        const prev = S[this.done - 1]; if (prev && s.char - prev.char > 1) this.hold = 0.03 + 0.05 * ((this.done * 7919 % 100) / 100)
        if (np) { t.page = s.page; this.onPage?.(s.page) }
      }
      if (this.travel) { const k = this.travel; const u = Math.min(left, k.T - k.t); k.t += u; left -= u; const q = Math.min(1, k.t / k.T), e = q * q * (3 - 2 * q); t.x = k.x + (s.pts[0] - k.x) * e; t.y = k.y + (s.pts[1] - k.y) * e; t.lift = Math.sin(Math.PI * q) * k.h; t.down = false; if (q >= 1) { this.travel = null; t.down = true; t.lift = 0; this.v = 14 } continue }
      const p = s.pts, i = this.seg * 2, x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3], L = Math.hypot(x1 - x0, y1 - y0) || 1e-4
      // slow into tight turns, speed up on straights
      const nx = p[i + 4] ?? x1 + (x1 - x0), ny = p[i + 5] ?? y1 + (y1 - y0), L2 = Math.hypot(nx - x1, ny - y1) || 1e-4
      const bend = 1 - ((x1 - x0) * (nx - x1) + (y1 - y0) * (ny - y1)) / (L * L2)
      const vt = (62 + 14 * Math.sin(this.clock * 3.1) + 8 * Math.sin(this.clock * 7.7)) / (1 + 1.5 * Math.min(1.4, bend))
      const rem = L - this.at, step = Math.min(rem, Math.max(0.02, this.v * left)), u = step / this.v
      this.v += (vt - this.v) * Math.min(1, u * 26); this.clock += u; left -= u
      const a = this.at / L, b = (this.at + step) / L, w0 = this.w; this.w += (1.12 - this.v / 170 - this.w) * 0.35
      this.ink.segment(s, x0 + (x1 - x0) * a, y0 + (y1 - y0) * a, x0 + (x1 - x0) * b, y0 + (y1 - y0) * b, w0, this.w)
      t.dx = (x1 - x0) / L; t.dy = (y1 - y0) / L; t.x = x0 + (x1 - x0) * b; t.y = y0 + (y1 - y0) * b
      this.at += step
      if (this.at >= L - 1e-6) { this.seg++; this.at = 0; if (this.seg * 2 >= p.length - 2) { this.seg = 0; this.done++; t.down = false; const n = S[this.done]; if (n && n.char !== s.char && /[.,!?;:]/.test(this.layout.chars.find((c) => c.i === s.char)?.c ?? '')) this.hold = 0.16; this.onProgress?.() } }
    }
  }
}
