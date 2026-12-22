import { create } from 'zustand'
import { World, type Pick, type Quality, type Weather } from './engine/world'
import type { View } from './engine/camera'
import { asset, CONFIG } from './config'
import { layoutText, DEFAULT_STYLE, type StrokeFont, type WritingStyle, type Layout, PAGE } from './lib/strokes'
import { skeletonGlyph } from './lib/skeleton'
import { outfitForDate, WARDROBE } from './lib/wardrobe'
import { dayKey } from './lib/clock'
import { sunTimes, placeFromTimezone, type Place } from './lib/solar'
import { Library, newDoc, isEmpty, titleOf, BOOK_COLORS } from './data/library'
import type { Doc, DrawStroke, Shape, ToolId } from './data/types'
import { cloudConfigured, onSession, signOut } from './data/auth'
import { claudeRemote, SupabaseRemote } from './data/remotes'
import { renderPage, TOOLS } from './engine/ink'

export type Mode = 'room' | 'write' | 'draw' | 'library' | 'outside'
export type Panel = null | 'controls' | 'style' | 'shelve' | 'account' | 'help' | 'versions'
interface Settings { lampMode: 'auto' | 'on' | 'off'; weather: Weather; outfit: string; quality: 'auto' | Quality; speed: number; wmode: 'compose' | 'live'; style: WritingStyle; gps: boolean; hand: boolean; roomLights: boolean }
export interface AppState extends Settings {
  phase: 'loading' | 'ready' | 'error'; progress: number; stage: string; error: string
  mode: Mode; panel: Panel; busy: string; doc: Doc | null; playing: boolean; onPaper: number; total: number; written: boolean; stale: boolean; page: number; pages: number
  tool: ToolId; shape: Shape; width: Record<ToolId, number>; canUndo: boolean; canRedo: boolean
  sky: { alt: number; rain: number; cover: number; simulated: boolean }; clockMode: 'live' | 'preview' | 'lapse'; dayOffset: number; place: Place; windowOpen: boolean; doorOpen: boolean; lampOn: boolean; view: View
  libTick: number; account: { email: string } | null; cloud: 'none' | 'supabase' | 'claude'; toast: string; hover: { label: string; x: number; y: number } | null; saved: boolean; tick: number
}
const KEY = 'living-journal:settings'
const load = (): Partial<Settings> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
const DEF: Settings = { lampMode: 'auto', weather: 'auto', outfit: 'daily', quality: 'auto', speed: 1.6, wmode: 'compose', style: { ...DEFAULT_STYLE }, gps: false, hand: true, roomLights: true }
const pre = { ...DEF, ...load() }
export const useApp = create<AppState>(() => ({ ...pre, phase: 'loading', progress: 0, stage: '', error: '', mode: 'room', panel: null, busy: '', doc: null, playing: false, onPaper: 0, total: 0, written: true, stale: false, page: 0, pages: 1, tool: 'pen', shape: 'free', width: Object.fromEntries(Object.entries(TOOLS).map(([k, t]) => [k, t.width])) as Record<ToolId, number>, canUndo: false, canRedo: false, sky: { alt: 0, rain: 0, cover: 0, simulated: true }, clockMode: 'live', dayOffset: 0, place: placeFromTimezone(), windowOpen: false, doorOpen: false, lampOn: false, view: 'room', libTick: 0, account: null, cloud: 'none', toast: '', hover: null, saved: true, tick: 0 }))
const set = useApp.setState, get = useApp.getState
export const library = new Library()
export let world: World
const fonts = new Map<string, StrokeFont>()
let layout: Layout | null = null, saveT: ReturnType<typeof setTimeout> | undefined, toastT: ReturnType<typeof setTimeout> | undefined, wornFor = ''
type Op = { page: number; add?: DrawStroke; cleared?: DrawStroke[] }
let undoS: Op[] = [], redoS: Op[] = []
export const say = (m: string, ms = 3200) => { clearTimeout(toastT); set({ toast: m }); toastT = setTimeout(() => set({ toast: '' }), ms) }
function persist(p: Partial<Settings>) { set(p); const s = get(), o: Settings = { lampMode: s.lampMode, weather: s.weather, outfit: s.outfit, quality: s.quality, speed: s.speed, wmode: s.wmode, style: s.style, gps: s.gps, hand: s.hand, roomLights: s.roomLights }; try { localStorage.setItem(KEY, JSON.stringify(o)) } catch { /* private mode: settings last for this visit */ } }
async function font(id: string) { if (!fonts.has(id)) fonts.set(id, (await (await fetch(asset(`fonts/${id}.json`))).json()) as StrokeFont); return fonts.get(id)! }
export const collectionColor = (id: string) => library.collections().find((c) => c.id === id)?.color
export const bookColor = (d: Doc) => d.color || collectionColor(d.collection) || BOOK_COLORS[[...d.id].reduce((a, c) => a + c.charCodeAt(0), 0) % BOOK_COLORS.length]
const shelve = () => world?.shelf?.build(library.list().filter((d) => !isEmpty(d)), bookColor)

// ------------------------------------------------------------------ start-up
export async function boot(canvas: HTMLCanvasElement) {
  await library.open(); library.on(() => { set((s) => ({ libTick: s.libTick + 1 })); shelve() }); void connect()
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This browser has 3D graphics (WebGL 2) turned off, so the room cannot be drawn. Your journal is still available in the library.')
    const q = get().quality; world = new World(canvas, q === 'auto' ? undefined : q); world.autoQuality = q === 'auto'; const s = get(); world.lampMode = s.lampMode; world.weather = s.weather; world.handVisible = s.hand; world.roomLights = s.roomLights
    world.onBusy = (busy) => set({ busy }); world.onSky = (sky) => { set({ sky, lampOn: world.lampOn, tick: get().tick + 1, clockMode: world.clock.mode, view: world.rig.view }); dress() }
    await Promise.all([world.load((progress, stage) => set({ progress, stage })), font(get().style.font)]); dress(true); shelve(); hookWriter(); if (s.gps) void useGps(true); set({ phase: 'ready' }); world.start(); document.fonts?.ready.then(shelve).catch(() => {})
    if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) Object.assign(window, { lj: { world, library, useApp, act: actions } })
  } catch (e) { console.error(e); set({ phase: 'error', error: e instanceof Error ? e.message : String(e) }) }
}
async function connect() {
  const c = await claudeRemote(); if (c) { await library.open(c.name.replace(/\W/g, '_')); library.attach(c); set({ cloud: 'claude' }); return }
  if (!cloudConfigured) return; set({ cloud: 'supabase' })
  await onSession(async (s) => { const prev = get().account?.email; if (s?.user) { if (prev === s.user.email) return; const guest = [...library.docs.values()].filter((d) => !isEmpty(d) || d.kind === 'collection'), first = !prev; await flush(); await library.open(s.user.id); if (first && guest.length) { for (const d of guest) if (!library.get(d.id)) await library.save({ ...d, rev: 0 }); const device = new Library(); await device.open(); for (const d of guest) await device.forget(d.id) } const { supabase } = await import('./data/auth'); library.attach(new SupabaseRemote(await supabase(), s.user.id)); set({ account: { email: s.user.email ?? 'Signed in' }, panel: null }) } else if (prev) { library.attach(null); await library.open(); set({ account: null, doc: null }) } })
}
function dress(force = false) { const d = world.clock.now(), k = dayKey(d) + get().outfit; if (!force && (k === wornFor || world.seated)) return; wornFor = k; const o = get().outfit; world.char.wear(o === 'daily' ? outfitForDate(d) : WARDROBE.find((w) => w.id === o) ?? outfitForDate(d)) }
export const currentOutfit = () => { const o = get().outfit; return o === 'daily' ? outfitForDate(world?.clock.now() ?? new Date()) : WARDROBE.find((w) => w.id === o)! }
function hookWriter() { const w = world.writer; let last = 0; w.speed = get().speed; const sync = (f = false) => { const n = performance.now(); if (!f && n - last < 200) return; last = n; set({ onPaper: w.done, total: w.total, written: w.finished, playing: w.playing }) }; w.onProgress = () => sync(); w.onDone = () => sync(true); const op = w.onPage; w.onPage = (p) => { op?.(p); set({ page: p }) } }

// ------------------------------------------------------------------ the open document
async function relayout(o: { keep?: boolean; finish?: boolean } = {}) { const d = get().doc; if (!d) return; const f = await font(d.style.font); if (get().doc?.id !== d.id) return; layout = layoutText(d.text, d.style, f, skeletonGlyph); const w = world.writer; world.paper.setStyle(d.style); if (!o.keep) { world.paper.setStrokes([], 0); w.reset() } w.setLayout(layout, !!o.keep); if (!o.keep) world.paper.clearFrom(layout.strokes, 0); if (o.finish) w.finishAll(); set({ onPaper: w.done, total: w.total, written: w.finished, pages: Math.max(layout.pages, d.drawing.length || 1, get().page + 1), stale: false }) }
function mount(d: Doc) { undoS = []; redoS = []; set({ doc: d, page: 0, canUndo: false, canRedo: false, saved: true, stale: false, playing: false }); world.paper.drawing = d.drawing; world.paper.page = 0; world.writer.reset(); world.writer.tip.page = 0 }
export async function flush() { clearTimeout(saveT); const d = get().doc; if (!d || get().saved) return; if (isEmpty(d) && !library.get(d.id)) return; const n = await library.save({ ...d, drawing: d.drawing }, { snapshot: Date.now() - lastSnap > 60000 }); if (Date.now() - lastSnap > 60000) lastSnap = Date.now(); if (get().doc?.id === n.id) set({ saved: true, doc: { ...get().doc!, rev: n.rev, updatedAt: n.updatedAt } }) }
let lastSnap = 0
function edit(p: Partial<Doc>) { const d = get().doc; if (!d) return; set({ doc: { ...d, ...p }, saved: false }); clearTimeout(saveT); saveT = setTimeout(() => void flush(), CONFIG.autosaveMs) }
const seatInto = (mode: 'write' | 'draw', tool: ToolId) => { set({ mode, panel: null, hover: null, tool }); return world.beginWriting(tool, 'write') }

export const actions = {
  /** + New: a fresh page, and he comes to the desk to write it. */
  async create(mode: 'write' | 'draw' = 'write') { await flush(); mount(newDoc({ style: { ...get().style } })); await relayout(); world.paper.redraw(); await seatInto(mode, mode === 'draw' ? 'pencil' : 'pen'); if (get().mode === mode && get().wmode === 'live' && mode === 'write') world.writer.playing = true },
  async open(id: string, o: { walk?: boolean } = {}) { const d = library.get(id); if (!d) return; await flush(); set({ panel: null }); if (o.walk !== false && !world.seated) await world.handleBook(d, bookColor(d), 'take'); mount(structuredClone(d)); await relayout({ finish: true }); world.paper.goto(0, false); world.paper.redraw(); world.writer.tip.page = 0; const draw = !d.text.trim() && d.drawing.some((p) => p?.length); await seatInto(draw ? 'draw' : 'write', draw ? 'pencil' : 'pen') },
  setText(text: string) { edit({ text }); if (get().wmode === 'live') void relayout({ keep: true }).then(() => { if (world.seated || world.busy) world.writer.playing = true; set({ playing: true }) }); else set({ stale: true }) },
  setTitle(title: string) { edit({ title }) }, setCollection(collection: string) { edit({ collection }) }, setTags(tags: string[]) { edit({ tags }) }, setColor(color: string) { edit({ color }) },
  async start() { const w = world.writer; if (get().stale || !layout) await relayout({ keep: true }); if (w.finished && w.total) { await relayout() } if (get().page !== (layout?.strokes[w.done]?.page ?? 0)) { const p = layout?.strokes[w.done]?.page ?? 0; w.tip.page = p; world.paper.goto(p); set({ page: p }) } world.rig.follow = true; world.rig.panX = world.rig.panY = 0; w.playing = true; set({ playing: true }); if (!world.seated && !world.busy) void seatInto('write', get().tool) },
  pause() { world.writer.playing = false; set({ playing: false }) }, resume() { world.writer.playing = true; world.rig.follow = true; set({ playing: true }) },
  async finish() { if (get().stale) await relayout({ keep: true }); world.writer.finishAll(); world.paper.redraw(); set({ playing: false, written: true, onPaper: world.writer.done }) },
  setSpeed(speed: number) { world.writer.speed = speed; persist({ speed }) }, setWmode(wmode: 'compose' | 'live') { persist({ wmode }); if (wmode === 'live') void relayout({ keep: true }).then(() => { world.writer.playing = true; set({ playing: true }) }) },
  async setStyle(p: Partial<WritingStyle>) { const d = get().doc, style = { ...(d?.style ?? get().style), ...p }; persist({ style }); if (!d) return; const w = world.writer, frac = w.total ? w.done / w.total : 0, was = w.playing, fin = w.finished; edit({ style }); await relayout({ finish: fin }); if (!fin && frac > 0) { const n = Math.floor(frac * w.total); while (w.done < n) { const s = layout!.strokes[w.done]; world.paper.stroke(s); w.done++; w.tip.page = s.page } } w.playing = was; world.paper.page = Math.min(get().page, layout!.pages - 1); world.paper.redraw() },
  async setTool(tool: ToolId) { set({ tool }); if (tool === 'eraser' && get().mode === 'write') this.setMode('draw'); const was = world.writer.playing; await world.selectTool(tool); world.writer.playing = was },
  setWidth(w: number) { set((s) => ({ width: { ...s.width, [s.tool]: w } })) }, setShape(shape: Shape) { set({ shape }) },
  setMode(mode: 'write' | 'draw') { if (mode === 'draw') { world.writer.playing = false; set({ playing: false }) } else world.drawPoint = null; set({ mode, panel: null }) },
  goPage(p: number) { const n = Math.max(0, Math.min(p, get().pages - 1)); world.paper.goto(n); if (!world.writer.playing) world.writer.tip.page = n; set({ page: n }) },
  addPage() { const n = get().pages; set({ pages: n + 1 }); this.goPage(n) },
  async toRoom() { set({ mode: 'room', panel: null }); world.writer.playing = false; world.drawPoint = null; set({ playing: false }); await flush(); if (world.seated || world.busy === 'Coming to the desk') await world.leaveDesk(); else await world.goHome() },
  fullRoom() { set({ mode: 'room', panel: null }); world.rig.go('room') }, // look around while he keeps writing
  backToPage() { if (!get().doc) return; set({ mode: 'write' }); world.rig.go('write'); if (!world.seated && !world.busy) void world.beginWriting(get().tool) },
  async openLibrary() { await flush(); world.writer.playing = false; world.drawPoint = null; set({ mode: 'library', panel: null, playing: false }); await world.goShelf() },
  /** Finish the page, carry it across the room and slide it into place. */
  async shelve(collection?: string) { const d = get().doc; if (!d || isEmpty(d)) return say('There is nothing on the page yet.'); if (collection !== undefined) edit({ collection }); await flush(); if (!get().doc?.title.trim()) edit({ title: titleOf(d) }); await flush(); const id = d.id; set({ mode: 'library', panel: null, playing: false }); world.writer.playing = false; world.rig.go('shelf', 2.8); await world.goShelf(); const n = library.get(id); if (n) await world.handleBook(n, bookColor(n), 'put'); set({ doc: null }); say(`“${titleOf(n ?? d)}” is on your shelf.`) },
  toggleWindow() { set({ windowOpen: world.toggleWindow() }) }, toggleDoor() { set({ doorOpen: world.toggleDoor() }) },
  outside() { set({ mode: 'outside', panel: null }); world.lookOutside(); set({ windowOpen: true }) }, view(v: View) { if (v === 'outside') return this.outside(); set({ mode: v === 'write' && get().doc ? 'write' : 'room' }); world.rig.go(v) },
  backInside() { set({ mode: 'room' }); world.rig.go('room', 2.6) },
  lamp(m: 'auto' | 'on' | 'off') { world.lampMode = m; persist({ lampMode: m }) }, toggleLamp() { this.lamp(world.lampOn ? 'off' : 'on') }, lights(roomLights: boolean) { world.roomLights = roomLights; persist({ roomLights }) },
  weather(weather: Weather) { world.weather = weather; persist({ weather }) }, outfit(outfit: string) { persist({ outfit }); if (world.seated) say('He will change after this writing session.'); else dress(true) },
  quality(quality: 'auto' | Quality) { persist({ quality }); world.autoQuality = quality === 'auto'; if (quality !== 'auto') world.setQuality(quality) }, showHand(hand: boolean) { world.handVisible = hand; persist({ hand }) },
  time(h: number) { world.clock.preview(h); set({ clockMode: 'preview' }) }, lapse() { world.clock.lapse(2); set({ clockMode: 'lapse' }) }, live() { world.clock.live(); world.clock.dayOffset = 0; set({ clockMode: 'live', dayOffset: 0 }); dress() }, day(dayOffset: number) { world.clock.dayOffset = dayOffset; set({ dayOffset }); dress() },
  greet() { world.greet() },
  undo() { const o = undoS.pop(); if (!o) return; const P = page(o.page); if (o.add) P.pop(); else P.push(...o.cleared!); redoS.push(o); drawn(o.page) }, redo() { const o = redoS.pop(); if (!o) return; const P = page(o.page); if (o.add) P.push(o.add); else P.length = 0; undoS.push(o); drawn(o.page) },
  clear() { const p = get().page, P = page(p); if (!P.length) return; undoS.push({ page: p, cleared: P.splice(0) }); redoS = []; drawn(p) },
  async export(kind: 'txt' | 'png' | 'json', d = get().doc) { if (kind === 'json' && !d) return download(`living-journal-backup-${dayKey(new Date())}.json`, library.export(), 'application/json'); if (!d) return; const name = titleOf(d).replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'page'; if (kind === 'txt') return download(`${name}.txt`, d.text, 'text/plain'); const l = layoutText(d.text, d.style, await font(d.style.font), skeletonGlyph), n = Math.max(l.pages, d.drawing.length); for (let p = 0; p < n; p++) { const c = renderPage(l.strokes, d.drawing[p], p, d.style), b = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/png')); await download(`${name}${n > 1 ? ` page ${p + 1}` : ''}.png`, b, 'image/png') } },
  async restoreVersion(v: { title: string; text: string; drawing: DrawStroke[][] }) { const d = get().doc; if (!d) return; await library.snapshot(d); edit({ title: v.title, text: v.text, drawing: structuredClone(v.drawing) }); world.paper.drawing = get().doc!.drawing; await relayout({ finish: true }); world.paper.redraw(); set({ panel: null }); say('Earlier version restored. The one you replaced is still in the history.') },
  async gps(on: boolean) { persist({ gps: on }); if (on) await useGps(); else { const p = placeFromTimezone(); world.place = p; set({ place: p }) } }, async signOut() { await flush(); await signOut() },
}
async function useGps(quiet = false) { try { const p = await new Promise<GeolocationPosition>((ok, no) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: false, timeout: 9000, maximumAge: 3.6e6 }) : no(new Error('unavailable')))); const place: Place = { lat: Math.round(p.coords.latitude * 10) / 10, lon: Math.round(p.coords.longitude * 10) / 10, source: 'gps', label: 'Your area' }; world.place = place; set({ place }) } catch { persist({ gps: false }); if (!quiet) say('Location is not available here, so sunrise and sunset keep following your time zone.') } }
/* eslint-disable @typescript-eslint/no-explicit-any */
export async function download(filename: string, data: string | Blob, type: string) { const blob = typeof data === 'string' ? new Blob([data], { type }) : data, c = (globalThis as any).claude; if (c?.use) { try { const d = await c.use('downloads'); if (d) { await d.save({ filename, data: blob }); return } } catch { return say('The download was not saved.') } } const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
const page = (p: number) => { const d = world.paper.drawing; while (d.length <= p) d.push([]); return (d[p] ??= []) }
function drawn(p: number) { if (world.paper.page === p) world.paper.redraw(); else actions.goPage(p); edit({ drawing: world.paper.drawing }); set({ canUndo: !!undoS.length, canRedo: !!redoS.length }) }

// ------------------------------------------------------------------ pointer: camera, objects and the pen share one canvas but never fight over a gesture
export function attachPointer(el: HTMLCanvasElement) {
  const P = new Map<number, { x: number; y: number; t: string }>(); let down: { x: number; y: number; at: number; moved: boolean } | null = null, stroke: DrawStroke | null = null, sid = -1, penSeen = 0, pinch = 0, anchor: { x: number; y: number } | null = null, hoverAt = 0
  const rel = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const pressure = (e: PointerEvent) => (e.pointerType === 'mouse' || e.pressure === 0 || e.pressure === 0.5 ? 0.5 : e.pressure)
  const add = (e: PointerEvent, s: DrawStroke) => { const L = (e.getCoalescedEvents?.() ?? []).length ? e.getCoalescedEvents() : [e]; const n = s.p.length / 3; for (const c of L) { const q = rel(c), m = world.pagePoint(q.x, q.y), x = Math.round(m.x * 100), y = Math.round(m.y * 100), k = s.p.length; if (k && Math.hypot(x - s.p[k - 3], y - s.p[k - 2]) < 12) continue; s.p.push(x, y, Math.round(pressure(c) * 100)) } if (s.p.length / 3 > n || n === 0) world.paper.liveDraw(s, Math.max(1, n)); const m = s.p.length; world.drawPoint = { x: s.p[m - 3] / 100, y: s.p[m - 2] / 100, down: true } }
  const shaped = (s: DrawStroke, a: { x: number; y: number }, b: { x: number; y: number }, kind: Shape) => { const q: number[] = [], pt = (x: number, y: number) => q.push(Math.round(x * 100), Math.round(y * 100), 50); if (kind === 'line') for (let i = 0; i <= 24; i++) pt(a.x + ((b.x - a.x) * i) / 24, a.y + ((b.y - a.y) * i) / 24); else if (kind === 'rect') { const c = [[a.x, a.y], [b.x, a.y], [b.x, b.y], [a.x, b.y], [a.x, a.y]]; for (let k = 0; k < 4; k++) for (let i = 0; i <= 12; i++) pt(c[k][0] + ((c[k + 1][0] - c[k][0]) * i) / 12, c[k][1] + ((c[k + 1][1] - c[k][1]) * i) / 12) } else for (let i = 0; i <= 56; i++) { const t = (i / 56) * Math.PI * 2; pt((a.x + b.x) / 2 + (Math.cos(t) * (b.x - a.x)) / 2, (a.y + b.y) / 2 + (Math.sin(t) * (b.y - a.y)) / 2) } s.p = q }
  const cancel = () => { if (stroke) { stroke = null; sid = -1; world.paper.redraw(); if (world.drawPoint) world.drawPoint.down = false } }
  const commit = () => { if (!stroke) return; const s = stroke, p = get().page; stroke = null; sid = -1; if (world.drawPoint) world.drawPoint.down = false; if (!s.p.length) return; page(p).push(s); undoS.push({ page: p, add: s }); redoS = []; drawn(p) }
  el.addEventListener('pointerdown', (e) => { if (!world?.ready) return; try { el.setPointerCapture(e.pointerId) } catch { /* synthetic event */ } world.poke(4); const q = rel(e); P.set(e.pointerId, { ...q, t: e.pointerType }); if (e.pointerType === 'pen') penSeen = Date.now(); (document.activeElement as HTMLElement)?.blur?.(); set({ hover: null })
    const drawing = get().mode === 'draw' && world.seated && !world.busy && world.rig.view === 'write', palm = e.pointerType === 'touch' && Date.now() - penSeen < 60000 // with a stylus in use, fingers only navigate
    if (P.size >= 2) { cancel(); down = null; const [a, b] = [...P.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); return }
    if (drawing && !palm && (e.button === 0 || e.pointerType !== 'mouse')) { const s = get(), m = world.pagePoint(q.x, q.y); if (m.x > -4 && m.x < PAGE.w + 4 && m.y > -4 && m.y < PAGE.h + 4) { stroke = { t: s.tool, w: s.width[s.tool], p: [] }; sid = e.pointerId; anchor = m; if (s.shape === 'free' || s.tool === 'eraser') add(e, stroke); return } }
    down = { ...q, at: performance.now(), moved: false } })
  el.addEventListener('pointermove', (e) => { if (!world?.ready) return; const q = rel(e), was = P.get(e.pointerId)
    if (stroke && e.pointerId === sid) { const sh = get().shape; if (sh === 'free' || stroke.t === 'eraser') add(e, stroke); else { const m = world.pagePoint(q.x, q.y); if (e.shiftKey && sh !== 'line') { const d = Math.max(Math.abs(m.x - anchor!.x), Math.abs(m.y - anchor!.y)); m.x = anchor!.x + Math.sign(m.x - anchor!.x) * d; m.y = anchor!.y + Math.sign(m.y - anchor!.y) * d } shaped(stroke, anchor!, m, sh); world.paper.redraw(); world.paper.liveDraw(stroke, 1); world.drawPoint = { ...m, down: true } } return }
    if (!was) { if (e.pointerType !== 'touch') { if (get().mode === 'draw' && world.seated) { const m = world.pagePoint(q.x, q.y); world.drawPoint = { ...m, down: false }; world.poke(0.6) } else if (performance.now() - hoverAt > 90 && !world.busy) { hoverAt = performance.now(); const k = hit(q.x, q.y); set({ hover: k ? { label: k.label, ...q } : null }); el.style.cursor = k ? 'pointer' : 'grab' } } return }
    P.set(e.pointerId, { ...q, t: e.pointerType }); world.poke(2)
    if (P.size >= 2) { const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) world.rig.scale(d / pinch); pinch = d; world.rig.drag((q.x - was.x) / 2, (q.y - was.y) / 2); return }
    if (down) { if (!down.moved && Math.hypot(q.x - down.x, q.y - down.y) > (e.pointerType === 'mouse' ? 4 : 9)) down.moved = true; if (down.moved) { world.rig.drag(q.x - was.x, q.y - was.y); el.style.cursor = 'grabbing' } } })
  const up = (e: PointerEvent) => { P.delete(e.pointerId); if (P.size < 2) pinch = 0; if (stroke && e.pointerId === sid) { if (e.type === 'pointercancel') cancel(); else commit(); return } if (down && !down.moved && e.type === 'pointerup' && performance.now() - down.at < 600) { const k = hit(down.x, down.y); if (k) tap(k) } down = null; el.style.cursor = get().mode === 'draw' ? 'crosshair' : 'grab' }
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => set({ hover: null })); el.addEventListener('contextmenu', (e) => e.preventDefault())
  el.addEventListener('wheel', (e) => { e.preventDefault(); if (!world?.ready) return; world.poke(2); if (world.rig.view === 'write' && !e.ctrlKey) world.rig.drag(-e.deltaX, -e.deltaY); else world.rig.scale(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0012))) }, { passive: false })
}
function hit(x: number, y: number): Pick | null { const m = get().mode; if (m === 'draw' || (m === 'write' && world.rig.view === 'write')) { const k = world.pick(x, y); return k?.what === 'tool' ? k : null } if (m === 'outside') return null; return world.pick(x, y) }
function tap(k: Pick) {
  switch (k.what) { case 'window': return actions.toggleWindow(); case 'door': return actions.toggleDoor(); case 'lamp': return actions.toggleLamp(); case 'shelf': return void actions.openLibrary(); case 'book': return void actions.open(k.slot!.doc.id); case 'chair': case 'paper': return void (get().doc && world.seated ? actions.backToPage() : actions.create()); case 'character': return actions.greet()
    case 'tool': if (world.seated) return void actions.setTool(k.tool!); set({ tool: k.tool! }); return void actions.create(k.tool === 'pen' ? 'write' : 'draw').then(() => actions.setTool(k.tool!)) }
}
export function sunInfo() { const now = world?.clock.now() ?? new Date(), p = get().place; return { now, ...sunTimes(now, p.lat, p.lon) } }
addEventListener('pagehide', () => void flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) void flush() })
