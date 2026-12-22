import { openDB, type IDBPDatabase } from 'idb'
import { DEFAULT_STYLE } from '../lib/strokes'
import { CONFIG } from '../config'
import type { Doc, Remote, Version } from './types'

export const BOOK_COLORS = ['#7b2d24', '#2f4858', '#8a6a34', '#3f5239', '#5b3550', '#a4552f', '#23394a', '#6d6a4f']
const uuid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16))
export function newDoc(p: Partial<Doc> = {}): Doc {
  const now = Date.now()
  return { id: uuid(), kind: 'doc', title: '', text: '', style: { ...DEFAULT_STYLE }, drawing: [], collection: '', tags: [], color: '', createdAt: now, updatedAt: now, deletedAt: null, rev: 0, dirty: true, ...p }
}
const same = (a: Doc, b: Doc) => a.title === b.title && a.text === b.text && a.collection === b.collection && a.color === b.color && a.deletedAt === b.deletedAt && a.tags.join('\n') === b.tags.join('\n') && JSON.stringify(a.style) === JSON.stringify(b.style) && JSON.stringify(a.drawing) === JSON.stringify(b.drawing)
export const isEmpty = (d: Doc) => !d.text.trim() && !d.title.trim() && !d.drawing.some((p) => p?.length)
export const titleOf = (d: Doc) => d.title.trim() || d.text.trim().split('\n')[0].slice(0, 48).trim() || (d.drawing.some((p) => p?.length) ? 'Untitled drawing' : 'Untitled')
export type SyncState = 'local' | 'synced' | 'syncing' | 'offline' | 'error'

/** IndexedDB is the source of truth on each device; a Remote (if any) is reconciled in the background. */
export class Library {
  docs = new Map<string, Doc>(); state: SyncState = 'local'; lastError = ''; lastSync = 0; memoryOnly = false
  private db: IDBPDatabase | null = null; private remote: Remote | null = null; private unsub?: () => void
  private fromRemote = new Map<string, number>() // id -> rev of the last content that arrived from another device
  private listeners = new Set<() => void>(); private running: Promise<void> | null = null; private queued: Promise<void> | null = null; private again = false; private timer: ReturnType<typeof setTimeout> | undefined; private retry = 0
  constructor(private dbName = 'living-journal') {}
  on(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f) } }
  private emit() { this.listeners.forEach((f) => f()) }
  async open(scope = 'device') {
    this.db?.close(); this.db = null; this.docs.clear()
    try {
      this.db = await openDB(`${this.dbName}:${scope}`, 1, { upgrade(d) { d.createObjectStore('docs', { keyPath: 'id' }); d.createObjectStore('meta'); d.createObjectStore('versions', { keyPath: 'key', autoIncrement: true }).createIndex('doc', 'docId') } })
      for (const d of (await this.db.getAll('docs')) as Doc[]) this.docs.set(d.id, d)
      const cut = Date.now() - CONFIG.trashDays * 86400000
      for (const d of [...this.docs.values()]) if (d.deletedAt && d.deletedAt < cut && !d.dirty) { this.docs.delete(d.id); await this.db.delete('docs', d.id) }
    } catch (e) { this.memoryOnly = true; this.lastError = String(e) }
    this.emit()
  }
  list() { return [...this.docs.values()].filter((d) => d.kind === 'doc' && !d.deletedAt) }
  trash() { return [...this.docs.values()].filter((d) => d.kind === 'doc' && d.deletedAt) }
  collections() { return [...this.docs.values()].filter((d) => d.kind === 'collection' && !d.deletedAt).sort((a, b) => a.createdAt - b.createdAt) }
  get(id: string) { return this.docs.get(id) }
  private async write(d: Doc) { this.docs.set(d.id, d); try { await this.db?.put('docs', d) } catch (e) { this.memoryOnly = true; this.lastError = String(e) } }
  /** Save locally first (survives refresh and offline), then schedule a sync. */
  async save(d: Doc, opts: { snapshot?: boolean } = {}) {
    const old = this.docs.get(d.id), n: Doc = { ...d, rev: Math.max(d.rev, old?.rev ?? 0), updatedAt: Date.now(), dirty: true }
    if (old && opts.snapshot && (old.text !== n.text || JSON.stringify(old.drawing) !== JSON.stringify(n.drawing)) && !isEmpty(old)) await this.snapshot(old)
    // The caller (an open editor) never saw what another device wrote: keep that beside this save.
    if (old && !old.deletedAt && d.rev < (this.fromRemote.get(d.id) ?? 0) && !same(old, n)) await this.keepCopy(old)
    await this.write(n); this.emit(); this.schedule(); return n
  }
  private async keepCopy(d: Doc) { if (d.kind === 'doc') await this.write(newDoc({ ...d, id: uuid(), title: `${titleOf(d)} (edited on another device)`, rev: 0, dirty: true })) }
  async snapshot(d: Doc) {
    if (!this.db) return
    await this.db.add('versions', { docId: d.id, at: Date.now(), title: d.title, text: d.text, drawing: d.drawing } satisfies Version)
    const all = await this.db.getAllKeysFromIndex('versions', 'doc', d.id); for (const k of all.slice(0, -20)) await this.db.delete('versions', k)
  }
  async versions(id: string): Promise<Version[]> { return this.db ? ((await this.db.getAllFromIndex('versions', 'doc', id)) as Version[]).reverse() : [] }
  async remove(id: string) { const d = this.docs.get(id); if (d) await this.save({ ...d, deletedAt: Date.now() }) }
  async restore(id: string) { const d = this.docs.get(id); if (d) await this.save({ ...d, deletedAt: null }) }
  /** Forget a document everywhere: its content is blanked before the tombstone syncs. */
  async purge(id: string) { const d = this.docs.get(id); if (!d) return; await this.save({ ...d, title: '', text: '', drawing: [], tags: [], deletedAt: 1 }); if (!this.remote) { this.docs.delete(id); await this.db?.delete('docs', id); this.emit() } }
  /** Drop the local copy only (used when entries move into an account). */
  async forget(id: string) { this.docs.delete(id); await this.db?.delete('docs', id) }
  async addCollection(name: string) { const n = this.collections().length; return this.save(newDoc({ kind: 'collection', title: name.trim(), color: BOOK_COLORS[n % BOOK_COLORS.length] })) }
  export() { return JSON.stringify({ app: CONFIG.appName, version: 1, exportedAt: new Date().toISOString(), documents: [...this.docs.values()].filter((d) => d.deletedAt !== 1) }, null, 1) }
  async import(json: string) {
    const o = JSON.parse(json); if (!Array.isArray(o?.documents)) throw new Error('This file is not a journal backup.')
    let n = 0
    for (const r of o.documents) { if (typeof r?.id !== 'string' || typeof r?.text !== 'string') continue; const cur = this.docs.get(r.id); if (cur && cur.updatedAt >= (r.updatedAt ?? 0)) continue; await this.write({ ...newDoc(), ...r, rev: cur?.rev ?? 0, dirty: true }); n++ }
    this.emit(); this.schedule(); return n
  }

  // ---- synchronisation
  attach(r: Remote | null) { this.unsub?.(); this.unsub = undefined; this.remote = r; this.state = r ? 'syncing' : 'local'; if (r) { this.unsub = r.subscribe?.(() => this.schedule(300)); this.schedule(0) } this.emit() }
  schedule(ms = 1200) { if (!this.remote) return; clearTimeout(this.timer); this.timer = setTimeout(() => void this.sync(), ms) }
  /** Resolves only after a run that started no earlier than this call, so edits saved just before it are included. */
  sync(): Promise<void> { if (this.running) return this.queued ??= this.running.then(() => { this.queued = null; return this.sync() }); this.running = this.run().finally(() => { this.running = null; if (this.again) { this.again = false; this.schedule(50) } }); return this.running }
  private async run() {
    const r = this.remote; if (!r) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { this.state = 'offline'; this.emit(); return }
    this.state = 'syncing'; this.emit()
    try {
      const key = `cursor:${r.name}`, cursor = ((await this.db?.get('meta', key)) as string) ?? null
      const got = await r.pull(cursor)
      for (const s of got.docs) await this.merge(s)
      if (got.cursor) await this.db?.put('meta', got.cursor, key)
      // iterate the live map, so a conflict copy made during this loop is uploaded too
      for (const d of this.docs.values()) {
        if (!d.dirty || (d.rev === 0 && isEmpty(d) && !d.deletedAt)) continue
        const sent = { ...d }, res = await r.push(sent)
        if (res.ok) { const now = this.docs.get(d.id)!; await this.write({ ...now, rev: res.rev, dirty: now.updatedAt !== sent.updatedAt }) } else await this.merge(res.server)
      }
      this.state = 'synced'; this.lastSync = Date.now(); this.lastError = ''; this.retry = 0
      if ([...this.docs.values()].some((d) => d.dirty && !(d.rev === 0 && isEmpty(d)))) this.again = true
    } catch (e) {
      const off = typeof navigator !== 'undefined' && navigator.onLine === false
      this.state = off ? 'offline' : 'error'; this.lastError = e instanceof Error ? e.message : String(e); this.retry = Math.min(this.retry + 1, 6)
      clearTimeout(this.timer); this.timer = setTimeout(() => void this.sync(), 2000 * 2 ** this.retry)
    }
    this.emit()
  }
  /** Server copy wins the id; unsynced local edits are kept beside it as a separate document, never discarded. */
  private async merge(s: Doc) {
    const l = this.docs.get(s.id)
    if (!l || !l.dirty) { if (!l || s.rev > l.rev) { if (l && !same(l, s)) this.fromRemote.set(s.id, s.rev); await this.write({ ...s, dirty: false }) } return }
    if (s.rev <= l.rev) return
    if (same(l, s)) { await this.write({ ...s, dirty: false }); return }
    if (s.deletedAt && !l.deletedAt) { await this.write({ ...l, rev: s.rev }); return } // edited here after being deleted elsewhere: keep the edit
    if (l.deletedAt && !s.deletedAt) { await this.write({ ...s, dirty: false }); return } // the other device kept writing: its text is safer than our delete
    await this.keepCopy(l); this.fromRemote.set(s.id, s.rev)
    await this.write({ ...s, dirty: false })
  }
}
