import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { Library, newDoc } from '../src/data/library'
import { SupabaseRemote } from '../src/data/remotes'
/** Runs against a real Supabase-compatible backend: `npm run backend:local`, then `LJ_BACKEND=http://127.0.0.1:54321 npm test`. */
const URL_ = process.env.LJ_BACKEND
describe.skipIf(!URL_)('real backend', async () => {
  const key = URL_ ? (process.env.LJ_ANON ?? (await (await fetch(`${URL_}/anon`)).text())) : ''
  const user = async (email: string, up = true) => { const c = createClient(URL_!, key, { auth: { persistSession: false } }); const r = up ? await c.auth.signUp({ email, password: 'correct-horse-9' }) : await c.auth.signInWithPassword({ email, password: 'correct-horse-9' }); if (r.error) throw r.error; return { c, id: r.data.user!.id } }
  const t = Date.now(), A = `a${t}@example.com`, B = `b${t}@example.com`
  const device = async (n: string, u: { c: any; id: string }) => { const l = new Library(`${n}${t}`); await l.open(); l.attach({ name: `s:${u.id}`, pull: (c) => new SupabaseRemote(u.c, u.id).pull(c), push: (d) => new SupabaseRemote(u.c, u.id).push(d) }); await l.sync(); return l }
  it('syncs one account across two devices, both ways, and keeps both sides of a conflict', async () => {
    const a1 = await user(A), a2 = await user(A, false), mac = await device('mac', a1), text = 'Line one\n  spaced  “quotes” தமிழ் 🙂\n'; const d = await mac.save(newDoc({ title: 'From Mac', text, drawing: [[{ t: 'pencil', w: 0.6, p: [100, 200, 50, 300, 400, 80] }]] })); await mac.sync(); expect(mac.state).toBe('synced')
    const phone = await device('phone', a2); expect(phone.get(d.id)!.text).toBe(text); expect(phone.get(d.id)!.drawing).toEqual(d.drawing)
    await phone.save({ ...phone.get(d.id)!, text: text + 'edited on phone' }); await phone.sync(); await mac.sync(); expect(mac.get(d.id)!.text).toBe(text + 'edited on phone')
    await mac.save({ ...mac.get(d.id)!, text: 'mac wins' }); await phone.save({ ...phone.get(d.id)!, text: 'phone too' }); await mac.sync(); await phone.sync(); await phone.sync(); await mac.sync(); for (const l of [mac, phone]) expect(l.list().map((x) => x.text).sort()).toEqual(['mac wins', 'phone too'])
    await mac.remove(d.id); await mac.sync(); await phone.sync(); expect(phone.trash().map((x) => x.id)).toContain(d.id); mac.attach(null); phone.attach(null)
  }, 30000)
  it('never shows, changes or deletes another user’s documents', async () => {
    const a = await user(A, false), b = await user(B); const mine = await a.c.from('documents').select('id,rev'); expect(mine.data!.length).toBeGreaterThan(0); const id = mine.data![0].id
    expect((await b.c.from('documents').select('*')).data).toEqual([]); expect((await b.c.from('documents').update({ data: {} }).eq('id', id).select()).data).toEqual([]); expect((await b.c.from('documents').delete().eq('id', id).select()).data).toEqual([])
    expect((await b.c.rpc('save_document', { p_id: id, p_base_rev: mine.data![0].rev, p_data: { text: 'stolen' } })).error).toBeTruthy(); expect((await b.c.from('documents').insert({ id: crypto.randomUUID(), user_id: a.id, data: {} })).error).toBeTruthy()
    const anon = createClient(URL_!, key, { auth: { persistSession: false } }); expect((await anon.from('documents').select('*')).error).toBeTruthy(); expect((await anon.rpc('save_document', { p_id: crypto.randomUUID(), p_base_rev: 0, p_data: {} })).error).toBeTruthy(); expect((await a.c.from('documents').select('id').eq('id', id)).data!.length).toBe(1)
  }, 30000)
})
