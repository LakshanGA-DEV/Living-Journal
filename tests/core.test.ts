import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { layoutText, commonPrefix, DEFAULT_STYLE, PAGE, type StrokeFont } from '../src/lib/strokes'
import { Writer } from '../src/lib/writer'
import { sunPosition, sunTimes, placeFromTimezone } from '../src/lib/solar'
import { Clock, dayKey } from '../src/lib/clock'
import { WARDROBE, outfitForDate } from '../src/lib/wardrobe'
import { Library, newDoc } from '../src/data/library'
import type { Doc, PushResult, Remote } from '../src/data/types'
const fonts = ['casual', 'neat', 'pepita', 'allure', 'swiss'].map((f) => [f, JSON.parse(fs.readFileSync(`public/assets/fonts/${f}.json`, 'utf8')) as StrokeFont] as const)
const SAMPLE = 'Dear Journal,\n\nToday (22 Dec 2026) I walked 3.5 km & felt GREAT! "Why?" you ask... It\'s simple: rest; food; #1 friends.\n\tTabs too, 100% @home_/\\[]{}<>=+-*^~`|$\n' + 'word '.repeat(300) + 'A' + 'very'.repeat(40) + 'LongWord.'

describe('handwriting', () => {
  for (const [name, font] of fonts) it(`${name}: every character is placed once, in order, inside the page`, () => {
    const l = layoutText(SAMPLE, DEFAULT_STYLE, font)
    expect(l.chars.map((c) => c.c).join('')).toBe(SAMPLE)
    for (const c of l.chars) if (!/\s/.test(c.c)) expect(c.n, `"${c.c}" has strokes`).toBeGreaterThan(0); else expect(c.n).toBe(0)
    for (const s of l.strokes) for (let k = 0; k < s.pts.length; k += 2) { expect(s.pts[k]).toBeGreaterThan(5); expect(s.pts[k]).toBeLessThan(PAGE.w); expect(s.pts[k + 1]).toBeGreaterThan(5); expect(s.pts[k + 1]).toBeLessThan(PAGE.h) }
    expect(l.pages).toBeGreaterThan(1)
  })
  it('ink is laid exactly under the pen tip, with nothing missing or repeated', () => {
    const l = layoutText('Hello, World 42!', DEFAULT_STYLE, fonts[0][1]); let ink = 0, last: any = null; const seen = new Set<any>()
    const w = new Writer({ segment: (s, x0, y0, x1, y1) => { expect(Math.hypot(x0 - w.tip.x, y0 - w.tip.y)).toBeLessThan(0.02); if (last?.s === s) expect(Math.hypot(last.x - x0, last.y - y0)).toBeLessThan(1e-3); ink += Math.hypot(x1 - x0, y1 - y0); last = { s, x: x1, y: y1 }; seen.add(s); expect(w.tip.lift).toBe(0) }, stroke() {}, clearFrom() {} })
    w.setLayout(l); w.playing = true; let t = 0; while (!w.finished && t < 200) { w.update(1 / 60); t += 1 / 60 }
    expect(w.finished).toBe(true); expect(seen.size).toBe(l.strokes.length); expect(ink).toBeCloseTo(l.strokes.reduce((a, s) => a + s.len, 0), 1)
  })
  it('live typing only rewrites what changed', () => { const f = fonts[0][1], a = layoutText('I like tea', DEFAULT_STYLE, f), b = layoutText('I like tea and rain', DEFAULT_STYLE, f); expect(commonPrefix(a.strokes, b.strokes)).toBe(a.strokes.length) })
  it('pausing stops the pen; speed scales the time taken', () => {
    const l = layoutText('The quick brown fox jumps.', DEFAULT_STYLE, fonts[0][1]); const run = (sp: number) => { const w = new Writer({ segment() {}, stroke() {}, clearFrom() {} }); w.setLayout(l); w.speed = sp; w.playing = true; let t = 0; while (!w.finished && t < 500) { w.update(1 / 60); t += 1 / 60 } return t }
    const a = run(1), b = run(4); expect(a / b).toBeGreaterThan(3); const w = new Writer({ segment() {}, stroke() {}, clearFrom() {} }); w.setLayout(l); w.playing = true; w.update(0.5); const x = w.tip.x, d = w.done; w.playing = false; w.update(1); expect([w.tip.x, w.done]).toEqual([x, d]); w.playing = true; for (let i = 0; i < 90; i++) w.update(1 / 60); expect(w.done).toBeGreaterThan(d)
  })
})
describe('sun and clock', () => {
  it('matches published sunrise/sunset for Chennai on 22 Dec 2026 within 4 minutes', () => {
    const t = sunTimes(new Date('2026-12-22T06:30:00Z'), 13.08, 80.27)
    const m = (d: Date) => ((d.getTime() / 60000) % 1440 + 330) % 1440 // IST minutes
    expect(Math.abs(m(t.rise!) - (6 * 60 + 26))).toBeLessThan(4); expect(Math.abs(m(t.set!) - (17 * 60 + 47))).toBeLessThan(4)
  })
  it('sun is high at noon and below the horizon at midnight', () => { expect(sunPosition(new Date('2026-12-22T06:38:00Z'), 13.08, 80.27).alt).toBeGreaterThan(50); expect(sunPosition(new Date('2026-12-21T18:30:00Z'), 13.08, 80.27).alt).toBeLessThan(-60) })
  it('time zone gives a place without asking for location', () => expect(placeFromTimezone('Asia/Calcutta').source).toBe('timezone'))
  it('preview and time-lapse never disturb real time', () => { let r = 1e12; const c = new Clock(() => r); c.preview(6); expect(c.now().getHours()).toBe(6); c.lapse(2); r += 60000; c.live(); expect(c.now().getTime()).toBe(r) })
})
describe('wardrobe', () => {
  it('is stable for a date, changes next day, and uses all ten in ten days', () => {
    const d = new Date(2026, 11, 22, 0, 5), e = new Date(2026, 11, 22, 23, 55); expect(outfitForDate(d)).toBe(outfitForDate(e)); expect(outfitForDate(new Date(2026, 11, 23))).not.toBe(outfitForDate(d))
    expect(new Set(Array.from({ length: 10 }, (_, k) => outfitForDate(new Date(2026, 11, 22 + k)).id)).size).toBe(WARDROBE.length); expect(dayKey(d)).toBe('2026-12-22')
  })
})
class FakeCloud implements Remote { name = 'fake'; rows = new Map<string, Doc & { seq: number }>(); seq = 0; down = false
  async pull(c: string | null) { if (this.down) throw new Error('network'); const r = [...this.rows.values()].filter((d) => d.seq > +(c ?? 0)); return { docs: structuredClone(r) as Doc[], cursor: String(this.seq) } }
  async push(d: Doc): Promise<PushResult> { if (this.down) throw new Error('network'); const s = this.rows.get(d.id); if (s && s.rev !== d.rev) return { ok: false, server: structuredClone(s) }; const rev = (s?.rev ?? 0) + 1; this.rows.set(d.id, { ...structuredClone(d), rev, seq: ++this.seq }); return { ok: true, rev } } }
describe('library and sync', () => {
  it('survives a reload', async () => { const a = new Library('t1'); await a.open(); const d = await a.save(newDoc({ title: 'One', text: 'exact  text\n' })); const b = new Library('t1'); await b.open(); expect(b.get(d.id)!.text).toBe('exact  text\n') })
  it('syncs two devices both ways, and offline edits catch up', async () => {
    const cloud = new FakeCloud(), mac = new Library('mac'), phone = new Library('phone'); await mac.open(); await phone.open(); const d = await mac.save(newDoc({ text: 'from mac' })); mac.attach(cloud); await mac.sync(); phone.attach(cloud); await phone.sync(); expect(phone.get(d.id)!.text).toBe('from mac')
    await phone.save({ ...phone.get(d.id)!, text: 'edited on phone' }); await phone.sync(); await mac.sync(); expect(mac.get(d.id)!.text).toBe('edited on phone')
    cloud.down = true; await mac.save({ ...mac.get(d.id)!, text: 'offline edit' }); await mac.sync(); expect(mac.state).toBe('error'); cloud.down = false; await mac.sync(); await phone.sync(); expect(phone.get(d.id)!.text).toBe('offline edit'); mac.attach(null); phone.attach(null)
  })
  it('a conflict keeps both versions', async () => {
    const cloud = new FakeCloud(), a = new Library('ca'), b = new Library('cb'); await a.open(); await b.open(); const d = await a.save(newDoc({ text: 'base' })); a.attach(cloud); await a.sync(); b.attach(cloud); await b.sync()
    cloud.down = true; await a.save({ ...a.get(d.id)!, text: 'A side' }); await b.save({ ...b.get(d.id)!, text: 'B side' }); cloud.down = false; await a.sync(); await b.sync(); await b.sync(); await a.sync()
    for (const l of [a, b]) expect(l.list().map((x) => x.text).sort()).toEqual(['A side', 'B side']); a.attach(null); b.attach(null)
  })
  it('a conflict found while uploading sends the kept copy in the same run', async () => {
    const cloud = new FakeCloud(), a = new Library('cu'); await a.open(); const d = await a.save(newDoc({ text: 'mine' }))
    cloud.rows.set(d.id, { ...structuredClone(d), text: 'theirs', rev: 2, seq: 0 }) // seq 0: not returned by pull, so only the upload sees it
    a.attach(cloud); await a.sync()
    expect([...cloud.rows.values()].map((x) => x.text).sort()).toEqual(['mine', 'theirs']); a.attach(null)
  })
  it('saving from a stale open editor keeps the other device\'s text', async () => {
    const cloud = new FakeCloud(), a = new Library('sea'), b = new Library('seb'); await a.open(); await b.open()
    const open = await a.save(newDoc({ text: 'base' })); a.attach(cloud); await a.sync(); b.attach(cloud); await b.sync()
    await b.save({ ...b.get(open.id)!, text: 'from phone' }); await b.sync(); await a.sync()
    await a.save({ ...open, text: 'typed on laptop' }); await a.sync() // \u0060open\u0060 is what the editor still holds
    expect(a.list().map((x) => x.text).sort()).toEqual(['from phone', 'typed on laptop']); a.attach(null); b.attach(null)
  })
  it('autosaving after your own upload makes no copy', async () => {
    const cloud = new FakeCloud(), a = new Library('own'); await a.open(); const open = await a.save(newDoc({ text: 'one' })); a.attach(cloud); await a.sync()
    await a.save({ ...open, text: 'two' }); await a.sync(); await a.save({ ...open, text: 'three' }); await a.sync()
    expect(a.list().map((x) => x.text)).toEqual(['three']); a.attach(null)
  })
  it('trash, restore and backup round-trip', async () => { const a = new Library('tr'); await a.open(); const d = await a.save(newDoc({ text: 'keep me' })); await a.remove(d.id); expect(a.list().length).toBe(0); await a.restore(d.id); expect(a.list().length).toBe(1); const b = new Library('tr2'); await b.open(); expect(await b.import(a.export())).toBe(1); expect(b.list()[0].text).toBe('keep me') })
})
