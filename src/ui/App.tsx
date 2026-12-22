import { createElement, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useApp, boot, actions as A, attachPointer, world, library, sunInfo, currentOutfit, bookColor, say } from '../app'
import { CONFIG } from '../config'
import { WARDROBE } from '../lib/wardrobe'
import { TOOLS } from '../engine/ink'
import { titleOf } from '../data/library'
import type { ToolId, Shape } from '../data/types'
import type { PaperKind } from '../lib/strokes'
import { Icon } from './icons'
import { LibraryPanel, ShelvePanel, AccountPanel, VersionsPanel } from './Library'

const time = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
export const Btn = ({ icon, label, on, onClick, text, className = '', disabled }: { icon: string; label: string; on?: boolean; onClick: () => void; text?: boolean; className?: string; disabled?: boolean }) => <button className={`btn ${text ? 'with-text' : ''} ${className}`} aria-label={label} title={label} aria-pressed={on} onClick={onClick} disabled={disabled}><Icon n={icon} />{text && <span>{label}</span>}</button>
export const Seg = <T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) => <div className="seg" role="radiogroup" aria-label={label}>{options.map(([v, t]) => <button key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>
const Row = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => <div className="row"><div className="row-l">{label}{hint && <small>{hint}</small>}</div><div className="row-c">{children}</div></div>
export const Panel = ({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) => <section className={`panel ${className}`} aria-label={title}><header><h2>{title}</h2><Btn icon="close" label="Close" onClick={onClose} /></header><div className="panel-body">{children}</div></section>

function Sky() {
  useApp((s) => s.tick); const { sky, place, clockMode } = useApp.getState(); if (!world?.ready) return null; const { now, rise, set } = sunInfo()
  const next = [rise && { t: rise, n: 'sunrise' }, set && { t: set, n: 'sunset' }].filter((x): x is { t: Date; n: string } => !!x && x.t > now)[0], w = sky.rain > 0.4 ? 'light rain' : sky.cover > 0.62 ? 'cloudy' : sky.cover > 0.38 ? 'some cloud' : 'clear'
  return <div className="sky" aria-live="off"><b>{time(now)}</b><span>{next ? `${next.n} ${time(next.t)}` : set ? `sun set ${time(set)}` : ''}</span><span title={`Sun position from ${place.label}`}>{w}{sky.simulated ? ' (simulated weather)' : ''}</span>{clockMode !== 'live' && <button className="chip" onClick={() => A.live()}>{clockMode === 'lapse' ? 'Time-lapse' : 'Previewing'}: back to now</button>}</div>
}

function Controls() {
  const s = useApp(), hour = (() => { const d = world.clock.now(); return d.getHours() + d.getMinutes() / 60 })(), rot = (d: number) => { world.rig.view === 'outside' ? world.rig.drag(d * 420, 0) : (world.rig.theta += d) ; world.poke() }
  const [h, setH] = useState(hour); useEffect(() => { if (s.clockMode !== 'preview') setH(hour) }, [s.tick, s.clockMode]) // eslint-disable-line
  return <Panel title="Room controls" className="controls" onClose={() => useApp.setState({ panel: null })}>
    <h3>Look around</h3>
    <div className="pad"><Btn icon="left" label="Turn left" onClick={() => rot(-0.55)} /><Btn icon="right" label="Turn right" onClick={() => rot(0.55)} /><Btn icon="minus" label="Zoom out" onClick={() => { world.rig.scale(0.8); world.poke() }} /><Btn icon="plus" label="Zoom in" onClick={() => { world.rig.scale(1.25); world.poke() }} /></div>
    <div className="chips">{([['room', 'Whole room'], ['side', 'The desk'], ['shelf', 'Bookshelf'], ['window', 'At the window'], ['outside', 'Outside'], ['character', 'Him']] as const).map(([v, t]) => <button key={v} className="chip" aria-pressed={s.view === v} onClick={() => A.view(v)}>{t}</button>)}</div>
    <h3>Open and light</h3>
    <Row label="Window"><button className="chip" onClick={() => A.toggleWindow()}>{s.windowOpen ? 'Close it' : 'Open it'}</button></Row>
    <Row label="Door"><button className="chip" onClick={() => A.toggleDoor()}>{s.doorOpen ? 'Close it' : 'Open it'}</button></Row>
    <Row label="Desk lamp" hint={s.lampMode === 'auto' ? 'Turns itself on around sunset' : 'Stays as you set it'}><Seg label="Desk lamp" value={s.lampMode} options={[['auto', 'Auto'], ['on', 'On'], ['off', 'Off']]} onChange={(v) => A.lamp(v)} /></Row>
    <Row label="Room lanterns"><Seg label="Room lanterns" value={s.roomLights ? 'on' : 'off'} options={[['on', 'On'], ['off', 'Off']]} onChange={(v) => A.lights(v === 'on')} /></Row>
    <h3>Time and sky</h3>
    <Row label={s.clockMode === 'live' ? 'Real time' : s.clockMode === 'lapse' ? 'Time-lapse' : 'Preview'} hint="Your real clock is never changed"><button className="chip" aria-pressed={s.clockMode === 'live'} onClick={() => A.live()}>Now</button><button className="chip" aria-pressed={s.clockMode === 'lapse'} onClick={() => A.lapse()}>Play a day</button></Row>
    <label className="slider">Hour<input id="hour" type="range" min={0} max={23.75} step={0.25} value={h} onChange={(e) => { setH(+e.target.value); A.time(+e.target.value) }} /><output>{time(new Date(2026, 0, 1, Math.floor(h), Math.round((h % 1) * 60)))}</output></label>
    <div className="chips">{[6, 9, 12, 17, 18, 21, 0].map((x) => <button key={x} className="chip" onClick={() => { setH(x); A.time(x) }}>{time(new Date(2026, 0, 1, x))}</button>)}</div>
    <Row label="Date" hint={world.clock.now().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}><button className="chip" aria-label="Previous day" onClick={() => A.day(s.dayOffset - 1)}>−1 day</button><button className="chip" aria-label="Next day" onClick={() => A.day(s.dayOffset + 1)}>+1 day</button></Row>
    <Row label="Weather" hint="Simulated, not a forecast"><Seg label="Weather" value={s.weather} options={[['auto', 'Auto'], ['clear', 'Clear'], ['cloudy', 'Cloud'], ['rain', 'Rain']]} onChange={(v) => A.weather(v)} /></Row>
    <Row label="Sunrise and sunset" hint={s.place.label}><button className="chip" aria-pressed={s.gps} onClick={() => void A.gps(!s.gps)}>{s.gps ? 'Stop using location' : 'Use my rough location'}</button></Row>
    <h3>Him</h3>
    <Row label="Today’s clothes" hint={currentOutfit().name}><button className="chip" onClick={() => A.greet()}>Say hello</button></Row>
    <div className="swatches" role="radiogroup" aria-label="Clothes"><button role="radio" aria-checked={s.outfit === 'daily'} className="chip" onClick={() => A.outfit('daily')}>Daily rotation</button>{WARDROBE.map((o) => <button key={o.id} role="radio" aria-checked={s.outfit === o.id} aria-label={o.name} title={o.name} className="outfit" onClick={() => A.outfit(o.id)}><i style={{ background: o.top }} /><i style={{ background: o.tee }} /><i style={{ background: o.legs }} /></button>)}</div>
    <Row label="Picture quality" hint="Auto follows your device’s real speed"><Seg label="Picture quality" value={s.quality} options={[['auto', 'Auto'], ['low', 'Low'], ['medium', 'Mid'], ['high', 'High']]} onChange={(v) => A.quality(v)} /></Row>
  </Panel>
}

function StylePanel() {
  const d = useApp((s) => s.doc)!, st = d.style; const S = (k: 'size' | 'width' | 'spacing' | 'leading', label: string, min: number, max: number, step: number) => <label className="slider">{label}<input id={`st-${k}`} type="range" min={min} max={max} step={step} value={st[k]} onChange={(e) => void A.setStyle({ [k]: +e.target.value })} /><output>{k === 'width' ? `${st[k].toFixed(2)} mm` : `${Math.round(st[k] * 100)}%`}</output></label>
  return <Panel title="Hand and paper" onClose={() => useApp.setState({ panel: null })}>
    <h3>Handwriting</h3><div className="chips">{([['casual', 'Everyday'], ['neat', 'Tall and neat'], ['pepita', 'Schoolbook'], ['allure', 'Flowing'], ['swiss', 'Clear print']] as const).map(([v, t]) => <button key={v} className="chip" aria-pressed={st.font === v} onClick={() => void A.setStyle({ font: v })}>{t}</button>)}</div>
    <h3>Ink</h3><div className="inks" role="radiogroup" aria-label="Ink colour">{['#1f2f6b', '#1c1c20', '#5a2323', '#28533b', '#5b3a1e', '#4b2f63'].map((c) => <button key={c} role="radio" aria-checked={st.color === c} aria-label={`Ink ${c}`} style={{ background: c }} onClick={() => void A.setStyle({ color: c })} />)}<input id="ink-custom" type="color" aria-label="Any ink colour" value={st.color} onChange={(e) => void A.setStyle({ color: e.target.value })} /></div>
    {S('width', 'Line', 0.25, 0.9, 0.01)}{S('size', 'Size', 0.75, 1.6, 0.05)}{S('spacing', 'Spacing', 0.85, 1.3, 0.01)}{S('leading', 'Lines apart', 0.85, 1.6, 0.05)}
    <h3>Paper</h3><Seg label="Paper" value={st.paper} options={[['ruled', 'Ruled'], ['plain', 'Plain'], ['grid', 'Grid'], ['dots', 'Dots']] as [PaperKind, string][]} onChange={(v) => void A.setStyle({ paper: v })} />
  </Panel>
}

function Desk() {
  const s = useApp(), d = s.doc, ta = useRef<HTMLTextAreaElement>(null), [open, setOpen] = useState(true), box = useRef<HTMLDivElement>(null)
  useEffect(() => { const f = () => { if (!world) return; const r = box.current?.getBoundingClientRect(), m = innerWidth < 820; world.rig.inset = r ? (m ? { l: 0, r: 0, t: 56, b: innerHeight - r.top } : { l: r.right, r: 0, t: 0, b: 0 }) : { l: 0, r: 0, t: 0, b: 0 } }; f(); const o = new ResizeObserver(f); if (box.current) o.observe(box.current); addEventListener('resize', f); return () => { o.disconnect(); removeEventListener('resize', f); if (world) world.rig.inset = { l: 0, r: 0, t: 0, b: 0 } } }, [open, s.mode])
  useEffect(() => { if (s.mode === 'write' && !s.busy && innerWidth >= 820) ta.current?.focus({ preventScroll: true }) }, [s.busy === '', d?.id]) // eslint-disable-line
  if (!d) return null; const draw = s.mode === 'draw', live = s.wmode === 'live', pct = s.total ? Math.round((s.onPaper / s.total) * 100) : 0
  return <div className={`desk ${open ? '' : 'shut'}`} ref={box}>
    <div className="desk-top"><button className="grip" aria-label={open ? 'Hide the writing panel' : 'Show the writing panel'} aria-expanded={open} onClick={() => setOpen(!open)}><Icon n={open ? 'down' : 'up'} /></button><Seg label="Write or draw" value={draw ? 'draw' : 'write'} options={[['write', 'Write'], ['draw', 'Draw']]} onChange={(v) => A.setMode(v)} /><span className="saved">{s.saved ? 'Saved' : 'Saving'}</span></div>
    {open && <>
      <input id="title" className="title" placeholder="Title (optional)" aria-label="Title" value={d.title} maxLength={120} onChange={(e) => A.setTitle(e.target.value)} />
      {!draw ? <>
        <textarea id="entry" ref={ta} className="entry" placeholder={live ? 'Type, and he writes along with you.' : 'Write what is on your mind. He will put it on paper, exactly as you type it.'} aria-label="Your entry" value={d.text} onChange={(e) => A.setText(e.target.value)} spellCheck />
        <div className="line"><Seg label="When he writes" value={s.wmode} options={[['compose', 'When I’m done'], ['live', 'As I type']]} onChange={(v) => A.setWmode(v)} /></div>
        <div className="line">{s.playing ? <button className="go" onClick={() => A.pause()}><Icon n="pause" />Pause</button> : <button className="go" disabled={!d.text.trim() || !!s.busy} onClick={() => (s.stale || !s.onPaper || s.written ? void A.start() : A.resume())}><Icon n="play" />{s.stale || !s.onPaper ? 'Start writing' : s.written ? 'Write it again' : 'Resume'}</button>}<Btn icon="fast" label="Finish now" text onClick={() => void A.finish()} disabled={!d.text.trim() || (s.written && !s.stale)} /></div>
        <label className="slider">Pace<input id="pace" type="range" min={0} max={1} step={0.01} value={Math.log(s.speed / 0.5) / Math.log(40)} onChange={(e) => A.setSpeed(0.5 * 40 ** +e.target.value)} /><output>{s.speed.toFixed(1)}×</output></label>
        {s.total > 0 && !s.written && <div className="progress" role="progressbar" aria-valuenow={pct} aria-label="Written so far"><i style={{ width: `${pct}%` }} /></div>}
      </> : <>
        <div className="tools" role="radiogroup" aria-label="Drawing tool">{(Object.keys(TOOLS) as ToolId[]).map((t) => <button key={t} role="radio" aria-checked={s.tool === t} onClick={() => void A.setTool(t)}><i style={{ background: t === 'eraser' ? '#efe6da' : TOOLS[t].color }} />{TOOLS[t].name}</button>)}</div>
        <div className="line">{([['free', 'Freehand'], ['line', 'Line'], ['rect', 'Rectangle'], ['ellipse', 'Ellipse']] as [Shape, string][]).map(([k, t]) => <Btn key={k} icon={k} label={t} on={s.shape === k} onClick={() => A.setShape(k)} />)}<Btn icon="undo" label="Undo" onClick={() => A.undo()} disabled={!s.canUndo} /><Btn icon="redo" label="Redo" onClick={() => A.redo()} disabled={!s.canRedo} /><Btn icon="trash" label="Clear this page’s drawing" onClick={() => A.clear()} /></div>
        <label className="slider">Thickness<input id="thick" type="range" min={0.2} max={s.tool === 'eraser' ? 16 : 4} step={0.05} value={s.width[s.tool]} onChange={(e) => A.setWidth(+e.target.value)} /><output>{s.width[s.tool].toFixed(1)} mm</output></label>
        <p className="note">Two fingers move and zoom the page. With a stylus, your fingers only navigate.</p>
      </>}
      <div className="line pages"><Btn icon="back" label="Previous page" onClick={() => A.goPage(s.page - 1)} disabled={s.page === 0} /><span>Page {s.page + 1} of {s.pages}</span><Btn icon="next" label="Next page" onClick={() => A.goPage(s.page + 1)} disabled={s.page >= s.pages - 1} />{draw && <Btn icon="plus" label="Add a page" onClick={() => A.addPage()} />}<span className="sp" /><Btn icon="style" label="Hand and paper" on={s.panel === 'style'} onClick={() => useApp.setState({ panel: s.panel === 'style' ? null : 'style' })} /><Btn icon="hand" label={s.hand ? 'Move his hand aside' : 'Bring his hand back'} on={s.hand} onClick={() => A.showHand(!s.hand)} /></div>
      <div className="line end"><Btn icon="book" label="Put on the shelf" text onClick={() => useApp.setState({ panel: 'shelve' })} /><Btn icon="save" label="Save as picture" onClick={() => void A.export('png')} /><Btn icon="history" label="Earlier versions" onClick={() => useApp.setState({ panel: 'versions' })} /><Btn icon="eye" label="See the room" onClick={() => A.fullRoom()} /><Btn icon="room" label="Leave the desk" text onClick={() => void A.toRoom()} /></div>
    </>}
  </div>
}

function Help() {
  return <Panel title="Getting around" onClose={() => useApp.setState({ panel: null })}><dl className="keys">{[['N', 'New entry'], ['L', 'Bookshelf'], ['W', 'Open or close the window'], ['O', 'Look outside'], ['K', 'Desk lamp'], ['C', 'Room controls'], ['Space', 'Pause or resume his writing'], ['← →', 'Turn'], ['+ −', 'Zoom'], ['Ctrl Z', 'Undo a drawing stroke'], ['Esc', 'Back to the room']].map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl><p className="note">Drag to look around, pinch or scroll to zoom. Tap the window, door, lamp, chair, pens, books or him.</p><p className="note">Entries save on this device as you type. {useApp.getState().cloud === 'none' ? 'Cloud accounts are not set up in this copy, so use a backup file to move entries between devices.' : 'They also sync to your account.'}</p></Panel>
}

function keys(e: KeyboardEvent) {
  const t = e.target as HTMLElement, typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName), s = useApp.getState(); if (s.phase !== 'ready') return
  if (e.key === 'Escape') { if (typing) t.blur(); if (s.panel) return useApp.setState({ panel: null }); if (s.mode === 'outside') return A.backInside(); if (s.mode === 'write' || s.mode === 'draw') return A.fullRoom(); if (s.mode === 'library') return void A.toRoom(); return }
  if (typing) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? A.redo() : A.undo() } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); return A.redo() } if (e.ctrlKey || e.metaKey || e.altKey) return
  const k = e.key.toLowerCase(); world.poke(2); const turn = (d: number) => { if (world.rig.view === 'outside' || world.rig.view === 'window') world.rig.drag(d * 200, 0); else world.rig.theta += d * 0.35 }
  const m: Record<string, () => unknown> = { n: () => A.create(), l: () => A.openLibrary(), w: () => A.toggleWindow(), o: () => (s.mode === 'outside' ? A.backInside() : A.outside()), k: () => A.toggleLamp(), c: () => useApp.setState({ panel: s.panel === 'controls' ? null : 'controls' }), '?': () => useApp.setState({ panel: 'help' }), arrowleft: () => turn(-1), arrowright: () => turn(1), arrowup: () => world.rig.drag(0, 40), arrowdown: () => world.rig.drag(0, -40), '+': () => world.rig.scale(1.2), '=': () => world.rig.scale(1.2), '-': () => world.rig.scale(0.83), ' ': () => (s.playing ? A.pause() : s.doc && !s.written && A.resume()) }
  if (m[k] && !(k === ' ' && t.tagName === 'BUTTON')) { e.preventDefault(); void m[k]() }
}

export function App() {
  const cv = useRef<HTMLCanvasElement>(null), s = useApp(), once = useRef(false)
  useEffect(() => { if (once.current) return; once.current = true; attachPointer(cv.current!); void boot(cv.current!); addEventListener('keydown', keys); addEventListener('resize', () => world?.resize()) }, [])
  const ready = s.phase === 'ready', atDesk = s.mode === 'write' || s.mode === 'draw', home = s.mode === 'room', writingAway = home && s.doc && !s.written && s.playing, skip = useMemo(() => s.busy && !['Changing tools', 'Saying hello'].includes(s.busy), [s.busy])
  return <>
    <canvas ref={cv} className="stage" aria-label="A wooden study with a writing desk, a bookshelf and a window onto the street" tabIndex={-1} />
    {atDesk && <div className="vignette" />}
    {s.phase === 'loading' && <div className="loading"><h1>{CONFIG.appName}</h1><div className="progress"><i style={{ width: `${Math.round(s.progress * 100)}%` }} /></div><p>{s.stage || 'Unlocking the door'}</p></div>}
    {s.phase === 'error' && <div className="loading"><h1>The room could not open</h1><p>{s.error}</p><p>Your entries are safe on this device.</p><button className="go" onClick={() => location.reload()}>Try again</button><button className="chip" onClick={() => void A.export('json', null)}>Save a backup file</button></div>}
    {ready && <>
      <header className="top"><h1>{CONFIG.appName}</h1><Sky /><span className="sp" />{createElement('claude-share')}<Btn icon={s.account || s.cloud === 'claude' ? 'cloud' : 'user'} label="Account and sync" onClick={() => useApp.setState({ panel: s.panel === 'account' ? null : 'account' })} /><Btn icon="help" label="Help" onClick={() => useApp.setState({ panel: s.panel === 'help' ? null : 'help' })} /></header>
      {skip && <div className="doing" role="status"><span>{s.busy}</span><button className="chip" onClick={() => world.hurry()}>Skip ahead</button></div>}
      {home && !s.busy && <nav className="dock" aria-label="Main"><Btn icon="book" label="Bookshelf" text onClick={() => void A.openLibrary()} /><button className="new" onClick={() => void A.create()}><Icon n="plus" s={22} />New</button><Btn icon="tree" label="Outside" text onClick={() => A.outside()} /></nav>}
      {home && s.doc && !s.busy && <button className="resume chip" onClick={() => A.backToPage()}>{writingAway ? 'He is still writing. ' : ''}Back to “{titleOf(s.doc)}”</button>}
      {s.mode === 'outside' && <nav className="dock" aria-label="Outside"><Btn icon="room" label="Back inside" text onClick={() => A.backInside()} /><Btn icon="window" label="Close the window" text onClick={() => { A.backInside(); setTimeout(() => A.toggleWindow(), 1700) }} /></nav>}
      {atDesk && <Desk />}
      {s.mode === 'library' && <LibraryPanel />}
      {!atDesk && s.mode !== 'library' && <button className="ctl" aria-label="Room controls" aria-expanded={s.panel === 'controls'} title="Room controls" onClick={() => useApp.setState({ panel: s.panel === 'controls' ? null : 'controls' })}><Icon n="dial" s={24} /></button>}
      {atDesk && <button className="ctl desk-ctl" aria-label="Room controls" aria-expanded={s.panel === 'controls'} title="Room controls" onClick={() => useApp.setState({ panel: s.panel === 'controls' ? null : 'controls' })}><Icon n="dial" s={24} /></button>}
      {s.panel === 'controls' && <Controls />}{s.panel === 'style' && s.doc && <StylePanel />}{s.panel === 'help' && <Help />}{s.panel === 'shelve' && s.doc && <ShelvePanel />}{s.panel === 'account' && <AccountPanel />}{s.panel === 'versions' && s.doc && <VersionsPanel />}
      {s.hover && !s.busy && <div className="tip" style={{ left: s.hover.x, top: s.hover.y }}>{s.hover.label}</div>}
      {library.memoryOnly && <div className="warn" role="alert">This browser is not letting the journal store anything. Save a backup before you close the page.</div>}
    </>}
    {s.toast && <div className="toast" role="status">{s.toast}</div>}
  </>
}
void bookColor; void say
