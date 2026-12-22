import type { SupabaseClient } from '@supabase/supabase-js'
import type { Doc, PushResult, Remote } from './types'
const strip = ({ dirty: _d, ...d }: Doc) => d
/** Production backend: Postgres with row-level security; see supabase/schema.sql. */
export class SupabaseRemote implements Remote {
  readonly name: string
  constructor(private c: SupabaseClient, private uid: string) { this.name = `supabase:${uid}` }
  async pull(cursor: string | null) {
    const docs: Doc[] = []; let cur = cursor
    for (;;) {
      let q = this.c.from('documents').select('data,rev,change_seq').order('change_seq').limit(200)
      if (cur) q = q.gt('change_seq', cur)
      const { data, error } = await q; if (error) throw new Error(error.message)
      for (const r of data) { docs.push({ ...(r.data as Doc), rev: r.rev, dirty: false }); cur = String(r.change_seq) }
      if (data.length < 200) return { docs, cursor: cur }
    }
  }
  async push(d: Doc): Promise<PushResult> {
    const { data, error } = await this.c.rpc('save_document', { p_id: d.id, p_base_rev: d.rev, p_data: strip(d) }); if (error) throw new Error(error.message)
    const r = data as { ok: boolean; rev: number; data: Doc }
    return r.ok ? { ok: true, rev: r.rev } : { ok: false, server: { ...r.data, rev: r.rev, dirty: false } }
  }
  subscribe(cb: () => void) {
    const ch = this.c.channel(`docs-${this.uid}`).on('postgres_changes', { event: '*', schema: 'public', table: 'documents', filter: `user_id=eq.${this.uid}` }, cb).subscribe()
    const poll = setInterval(cb, 45000), up = () => cb(); addEventListener('online', up); addEventListener('focus', up)
    return () => { void this.c.removeChannel(ch); clearInterval(poll); removeEventListener('online', up); removeEventListener('focus', up) }
  }
}
/* eslint-disable @typescript-eslint/no-explicit-any */
/** Hosted-preview backend: the signed-in viewer's private space on claude.ai. Same account, same journal, on any device. */
export class ClaudeRemote implements Remote {
  readonly name: string
  constructor(private db: any, private uid: string) { this.name = `claude:${uid}` }
  private col() { return this.db.collection(`data/users/${this.uid}`) }
  private static un(s: any): Doc { const d = s.data(); return { ...(JSON.parse(d.json) as Doc), rev: d.rev, dirty: false } }
  async pull() { const s = await this.col().get(); return { docs: s.docs.filter((d: any) => d.data()?.json).map(ClaudeRemote.un), cursor: null } }
  async push(d: Doc): Promise<PushResult> {
    const ref = this.db.doc(`data/users/${this.uid}/${d.id}`), s = await ref.get(); if (s.metadata?.fromCache) throw new Error('offline') // a cached copy cannot prove nobody else saved
    if (s.exists && s.data().rev !== d.rev) return { ok: false, server: ClaudeRemote.un(s) }
    const rev = d.rev + 1; await ref.set({ rev, updatedAt: d.updatedAt, json: JSON.stringify(strip({ ...d, rev })) }); return { ok: true, rev }
  }
  subscribe(cb: () => void) { let first = true; const u = this.col().onSnapshot(() => { if (first) first = false; else cb() }); addEventListener('online', cb); return () => { u?.(); removeEventListener('online', cb) } }
}
export async function claudeRemote(): Promise<ClaudeRemote | null> {
  const c = (globalThis as any).claude; if (!c?.use) return null
  try { const [db, user] = await Promise.all([c.use('db'), c.use('user')]); if (!db || !user) return null; const id = await user.id(); return id ? new ClaudeRemote(db, id) : null } catch { return null }
}
