/** Text -> ordered pen strokes. Coordinates are millimetres on the page, origin top-left, y down. */
export type Glyph = [advance: number, strokes: number[][]]
export interface StrokeFont { name: string; em: number; g: Record<string, Glyph> }
export type PaperKind = 'ruled' | 'plain' | 'grid' | 'dots'
export interface WritingStyle { font: string; size: number; color: string; width: number; spacing: number; leading: number; paper: PaperKind }
export const DEFAULT_STYLE: WritingStyle = { font: 'casual', size: 1, color: '#1f2f6b', width: 0.42, spacing: 1, leading: 1, paper: 'ruled' }
export const PAGE = { w: 148, h: 210, left: 16, right: 10, top: 21, bottom: 13 }
export const LINE = 8 // mm between rules at leading 1
export interface Stroke { page: number; char: number; pts: Float32Array; len: number }
export interface Layout { strokes: Stroke[]; pages: number; /** source text covered, for exactness checks */ chars: { i: number; c: string; page: number; x: number; y: number; n: number }[]; end: { page: number; x: number; y: number } }
export type Fallback = (cluster: string) => Glyph | null

const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
export function clusters(text: string): { i: number; c: string }[] {
  const out: { i: number; c: string }[] = []
  let ascii = true
  for (let k = 0; k < text.length; k++) if (text.charCodeAt(k) > 0x2ff) { ascii = false; break }
  if (ascii || typeof Intl === 'undefined' || !('Segmenter' in Intl)) { let i = 0; for (const c of text) { out.push({ i, c }); i += c.length } return out }
  for (const s of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) out.push({ i: s.index, c: s.segment })
  return out
}
/** Same letter, different code point: drawn alike, never rewritten in the stored text. */
const LOOKALIKE: Record<string, string> = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u00a0': ' ', '\u2010': '-', '\u2011': '-' }
const BOX: Glyph = [560, [[60, 0, 60, 600, 480, 600, 480, 0, 60, 0]]]

export function layoutText(text: string, style: WritingStyle, font: StrokeFont, fallback?: Fallback): Layout {
  const scale = (9.4 * style.size) / font.em, lead = LINE * style.leading * Math.max(1, style.size * 0.96)
  const maxX = PAGE.w - PAGE.right, strokes: Stroke[] = [], chars: Layout['chars'] = []
  const cl = clusters(text.replace(/\r\n?/g, (m) => (m.length === 2 ? '\n\u200b' : '\n')))
  const glyph = (c: string): Glyph => font.g[c] ?? font.g[LOOKALIKE[c]] ?? font.g[c.normalize('NFC')] ?? fallback?.(c) ?? BOX
  let page = 0, x = PAGE.left, y = PAGE.top + lead
  const newline = () => { x = PAGE.left; y += lead; if (y > PAGE.h - PAGE.bottom) { page++; y = PAGE.top + lead } }
  const adv = (c: string) => (glyph(c)[0] * scale + 0.0) * style.spacing
  const put = (i: number, c: string) => {
    const [, ss] = glyph(c), w = adv(c), n0 = strokes.length
    const jx = (rnd(i) - 0.5) * 0.22, jy = (rnd(i + 0.37) - 0.5) * 0.34, rot = (rnd(i + 0.71) - 0.5) * 0.035, sc = scale * (1 + (rnd(i + 0.13) - 0.5) * 0.05)
    // joined-up accents and dots come last, as people write them; order inside the font is kept
    for (const s of ss) {
      const p = new Float32Array(s.length === 2 ? 4 : s.length); let len = 0
      for (let k = 0; k < p.length; k += 2) {
        const gx = s[k % s.length] * sc + (s.length === 2 && k ? 0.12 : 0), gy = -s[(k + 1) % s.length] * sc
        p[k] = x + jx + gx - gy * rot; p[k + 1] = y + jy + gy + gx * rot
        if (k) len += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1])
      }
      strokes.push({ page, char: i, pts: p, len })
    }
    chars.push({ i, c, page, x, y, n: strokes.length - n0 }); x += w
  }
  for (let k = 0; k < cl.length;) {
    const { i, c } = cl[k]
    if (c === '\u200b') { chars.push({ i, c, page, x, y, n: 0 }); k++; continue }
    if (c === '\n') { chars.push({ i, c, page, x, y, n: 0 }); newline(); k++; continue }
    if (/^\s$/u.test(c)) { const w = c === '\t' ? adv(' ') * 4 : adv(' '); chars.push({ i, c, page, x, y, n: 0 }); if (x + w <= maxX + 4) x += w; k++; continue }
    let e = k, w = 0
    while (e < cl.length && !/^[\s\u200b]$/u.test(cl[e].c)) { w += adv(cl[e].c); e++ }
    if (x + w > maxX && x > PAGE.left + 0.01) newline()
    for (; k < e; k++) { if (x + adv(cl[k].c) > maxX && x > PAGE.left + 0.01) newline(); put(cl[k].i, cl[k].c) } // over-long words break
  }
  return { strokes, pages: page + 1, chars, end: { page, x, y } }
}
/** How many leading strokes two layouts share, so live edits only rewrite what changed. */
export function commonPrefix(a: Stroke[], b: Stroke[]): number {
  const n = Math.min(a.length, b.length); let k = 0
  for (; k < n; k++) { const p = a[k], q = b[k]; if (p.page !== q.page || p.pts.length !== q.pts.length || Math.abs(p.pts[0] - q.pts[0]) > 0.01 || Math.abs(p.pts[1] - q.pts[1]) > 0.01 || Math.abs(p.pts[p.pts.length - 1] - q.pts[q.pts.length - 1]) > 0.01) break }
  return k
}
