import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp, actions as A, library, bookColor, say, collectionColor, world } from '../app'
import { titleOf, isEmpty, BOOK_COLORS } from '../data/library'
import type { Doc, Version } from '../data/types'
import { cloudConfigured, signIn, signUp, resetPassword } from '../data/auth'
import { Btn, Panel, Seg } from './App'
import { Icon } from './icons'
const when = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
type Sort = 'new' | 'old' | 'title'

export function LibraryPanel() {
  useApp((s) => s.libTick); const [q, setQ] = useState(''), [col, setCol] = useState<string>('*'), [tag, setTag] = useState(''), [sort, setSort] = useState<Sort>('new'), [sel, setSel] = useState<string | null>(null), [bin, setBin] = useState(false), [naming, setNaming] = useState(false), [name, setName] = useState(''), box = useRef<HTMLElement>(null)
  useEffect(() => { const f = () => { const r = box.current?.getBoundingClientRect(); if (r) world.rig.inset = innerWidth < 820 ? { l: 0, r: 0, t: 0, b: innerHeight - r.top } : { l: r.right, r: 0, t: 0, b: 0 } }; f(); const o = new ResizeObserver(f); o.observe(box.current!); return () => { o.disconnect(); world.rig.inset = { l: 0, r: 0, t: 0, b: 0 } } }, [])
  const all = (bin ? library.trash().filter((d) => d.deletedAt !== 1) : library.list()).filter((d) => !isEmpty(d)), cols = library.collections(), tags = useMemo(() => [...new Set(all.flatMap((d) => d.tags))].sort(), [all.length, useApp.getState().libTick]) // eslint-disable-line
  const needle = q.trim().toLocaleLowerCase(), docs = all.filter((d) => (col === '*' || d.collection === col) && (!tag || d.tags.includes(tag)) && (!needle || `${d.title}\n${d.text}\n${d.tags.join(' ')}`.toLocaleLowerCase().includes(needle))).sort((a, b) => (sort === 'title' ? titleOf(a).localeCompare(titleOf(b)) : sort === 'new' ? b.updatedAt - a.updatedAt : a.updatedAt - b.updatedAt))
  return <section className="library" ref={box} aria-label="Library">
    <header><h2>{bin ? 'Recently deleted' : 'Your shelf'}</h2><span className="count">{all.length}</span><span className="sp" /><Btn icon="plus" label="New entry" onClick={() => void A.create()} /><Btn icon="close" label="Back to the room" onClick={() => void A.toRoom()} /></header>
    <label className="find"><Icon n="search" /><input id="find" type="search" placeholder="Search titles, words and tags" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></label>
    <div className="chips"><button className="chip" aria-pressed={col === '*'} onClick={() => setCol('*')}>All</button><button className="chip" aria-pressed={col === ''} onClick={() => setCol('')}>Loose pages</button>{cols.map((c) => <button key={c.id} className="chip" aria-pressed={col === c.id} onClick={() => setCol(c.id)}><i className="dot" style={{ background: c.color }} />{c.title}</button>)}
      {naming ? <form onSubmit={async (e) => { e.preventDefault(); if (name.trim()) { const c = await library.addCollection(name); setCol(c.id) } setName(''); setNaming(false) }}><input id="new-collection" autoFocus className="mini" placeholder="Collection name" aria-label="Collection name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => !name && setNaming(false)} /></form> : <button className="chip add" onClick={() => setNaming(true)}>New collection</button>}</div>
    {col !== '*' && col && <div className="line"><input className="mini" aria-label="Rename collection" key={col} defaultValue={library.get(col)?.title} onBlur={(e) => { const c = library.get(col); if (c && e.target.value.trim() && e.target.value !== c.title) void library.save({ ...c, title: e.target.value.trim() }) }} /><button className="chip" onClick={async () => { for (const d of library.list()) if (d.collection === col) await library.save({ ...d, collection: '' }); await library.remove(col); setCol('*'); say('Collection removed. Its pages are now loose pages.') }}>Remove collection</button></div>}
    {tags.length > 0 && <div className="chips tags">{tags.map((t) => <button key={t} className="chip" aria-pressed={tag === t} onClick={() => setTag(tag === t ? '' : t)}>#{t}</button>)}</div>}
    <div className="line"><Seg label="Sort" value={sort} options={[['new', 'Newest'], ['old', 'Oldest'], ['title', 'Title']]} onChange={setSort} /></div>
    <ul className="books">{docs.map((d) => <li key={d.id}><button className="book" aria-expanded={sel === d.id} onClick={() => setSel(sel === d.id ? null : d.id)}><i style={{ background: bookColor(d) }} /><span><b>{titleOf(d)}</b><small>{when(d.updatedAt)}{d.collection && library.get(d.collection) ? ` · ${library.get(d.collection)!.title}` : ''}{d.drawing.some((p) => p?.length) ? ' · drawing' : ''}{d.tags.length ? ` · ${d.tags.map((t) => '#' + t).join(' ')}` : ''}</small></span></button>{sel === d.id && <Details d={d} bin={bin} done={() => setSel(null)} />}</li>)}</ul>
    {!docs.length && <p className="empty">{bin ? 'Nothing here. Deleted entries wait 30 days before they are gone.' : all.length ? 'No entry matches that.' : 'The shelf is waiting for its first book. Press + to write one.'}</p>}
    {world.shelf.overflow > 0 && !bin && <p className="note">{world.shelf.overflow} more than the shelf can show. They are all in this list.</p>}
    <footer><button className="chip" aria-pressed={bin} onClick={() => { setBin(!bin); setSel(null) }}>{bin ? 'Back to the shelf' : 'Recently deleted'}</button><button className="chip" onClick={() => void A.export('json', null)}>Save a backup</button><label className="chip">Load a backup<input type="file" accept="application/json,.json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const n = await library.import(await f.text()); say(n ? `${n} brought back from the backup.` : 'Everything in that backup is already here.') } catch (x) { say(x instanceof Error ? x.message : 'That file could not be read.') } }} /></label></footer>
  </section>
}
function Details({ d, bin, done }: { d: Doc; bin: boolean; done: () => void }) {
  const [sure, setSure] = useState(false), up = (p: Partial<Doc>) => void library.save({ ...library.get(d.id)!, ...p })
  if (bin) return <div className="details"><button className="go" onClick={() => { void library.restore(d.id); done(); say('Back on the shelf.') }}>Restore</button><button className="chip danger" onClick={() => (sure ? (void library.purge(d.id), done()) : setSure(true))}>{sure ? 'Yes, delete forever' : 'Delete forever'}</button></div>
  return <div className="details">
    <p className="peek">{d.text.trim().slice(0, 180) || 'A drawing'}{d.text.trim().length > 180 ? '…' : ''}</p>
    <button className="go" onClick={() => void A.open(d.id)}>Open at the desk</button>
    <label>Title<input id={`t-${d.id}`} defaultValue={d.title} placeholder={titleOf(d)} onBlur={(e) => e.target.value !== d.title && up({ title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).blur()} /></label>
    <label>Collection<select id={`c-${d.id}`} value={d.collection} onChange={(e) => up({ collection: e.target.value })}><option value="">Loose pages</option>{library.collections().map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
    <label>Tags<input id={`g-${d.id}`} defaultValue={d.tags.join(', ')} placeholder="ideas, travel" onBlur={(e) => up({ tags: [...new Set(e.target.value.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean))] })} /></label>
    <div className="inks" role="radiogroup" aria-label="Book colour"><button className="chip" role="radio" aria-checked={!d.color} onClick={() => up({ color: '' })}>Match collection</button>{BOOK_COLORS.map((c) => <button key={c} role="radio" aria-checked={d.color === c} aria-label={`Colour ${c}`} style={{ background: c }} onClick={() => up({ color: c })} />)}</div>
    <div className="line"><Btn icon="save" label="Save as picture" onClick={() => void A.export('png', d)} />{d.text.trim() && <button className="chip" onClick={() => void A.export('txt', d)}>Save as text</button>}<span className="sp" /><Btn icon="trash" label="Delete" onClick={() => { void library.remove(d.id); done(); say('Moved to Recently deleted. You can restore it for 30 days.') }} /></div>
  </div>
}
export function ShelvePanel() {
  useApp((s) => s.libTick); const d = useApp((s) => s.doc)!, [name, setName] = useState('')
  return <Panel title="Which shelf?" onClose={() => useApp.setState({ panel: null })}>
    <label className="field">Title<input id="shelve-title" value={d.title} placeholder={titleOf(d)} onChange={(e) => A.setTitle(e.target.value)} /></label>
    <label className="field">Tags<input id="shelve-tags" defaultValue={d.tags.join(', ')} placeholder="ideas, travel" onBlur={(e) => A.setTags([...new Set(e.target.value.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean))])} /></label>
    <h3>Collection</h3><div className="chips"><button className="chip" aria-pressed={!d.collection} onClick={() => A.setCollection('')}>Loose pages</button>{library.collections().map((c) => <button key={c.id} className="chip" aria-pressed={d.collection === c.id} onClick={() => A.setCollection(c.id)}><i className="dot" style={{ background: collectionColor(c.id) }} />{c.title}</button>)}</div>
    <form className="line" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; const c = await library.addCollection(name); A.setCollection(c.id); setName('') }}><input id="shelve-new" className="mini" placeholder="New collection" aria-label="New collection" value={name} onChange={(e) => setName(e.target.value)} /><button className="chip" disabled={!name.trim()}>Add</button></form>
    <button className="go wide" onClick={() => void A.shelve()}><Icon n="book" />Put it on the shelf</button>
  </Panel>
}
export function VersionsPanel() {
  const d = useApp((s) => s.doc)!, [v, setV] = useState<Version[] | null>(null); useEffect(() => { void library.versions(d.id).then(setV) }, [d.id])
  return <Panel title="Earlier versions" onClose={() => useApp.setState({ panel: null })}>{v === null ? <p className="note">Looking through the drafts</p> : v.length ? <ul className="versions">{v.map((x) => <li key={x.key}><div><b>{new Date(x.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</b><small>{x.text.trim().slice(0, 90) || 'Drawing only'}</small></div><button className="chip" onClick={() => void A.restoreVersion(x)}>Restore</button></li>)}</ul> : <p className="note">No earlier versions yet. One is kept each time you change an entry over a longer session, on this device.</p>}</Panel>
}
export function AccountPanel() {
  useApp((s) => s.libTick); const s = useApp(), [email, setE] = useState(''), [pw, setP] = useState(''), [err, setErr] = useState(''), [mode, setM] = useState<'in' | 'up'>('in'), [wait, setW] = useState(false)
  const st = { local: 'Saved on this device', synced: 'Everything is synced', syncing: 'Syncing', offline: 'Offline. Changes will sync when you reconnect', error: `Sync will retry. ${library.lastError}` }[library.state]
  return <Panel title="Account and sync" onClose={() => useApp.setState({ panel: null })}>
    <p className="status">{st}</p>
    {s.cloud === 'claude' && <p className="note">Your journal is stored privately with your Claude account. Open this page signed in on your phone or laptop and the same shelf is there.</p>}
    {s.cloud === 'none' && !cloudConfigured && <p className="note">This copy has no cloud account set up, so entries stay in this browser. Save a backup from the bookshelf to move them, or connect Supabase as the README describes.</p>}
    {s.cloud === 'supabase' && (s.account ? <><p>Signed in as <b>{s.account.email}</b></p><button className="chip" onClick={() => void A.signOut()}>Sign out</button></> : <form className="auth" onSubmit={async (e) => { e.preventDefault(); setErr(''); setW(true); try { if (mode === 'in') await signIn(email, pw); else if (!(await signUp(email, pw))) setErr('Check your email for a confirmation link, then sign in.') } catch (x) { setErr(x instanceof Error ? x.message : String(x)) } setW(false) }}>
      <Seg label="Account" value={mode} options={[['in', 'Sign in'], ['up', 'Create account']]} onChange={setM} />
      <label className="field">Email<input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setE(e.target.value)} /></label><label className="field">Password<input id="password" type="password" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setP(e.target.value)} /></label>
      {err && <p className="err" role="alert">{err}</p>}<button className="go wide" disabled={wait}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>{mode === 'in' && <button type="button" className="chip" disabled={!email} onClick={async () => { try { await resetPassword(email); setErr('A reset link is on its way.') } catch (x) { setErr(String(x)) } }}>I forgot my password</button>}
      <p className="note">Entries already on this device come with you when you sign in.</p></form>)}
    {s.cloud !== 'none' && <button className="chip" onClick={() => void library.sync()}>Sync now</button>}
  </Panel>
}
