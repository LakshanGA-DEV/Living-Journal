import { open } from './shot.mjs'
/** Opens the real app, halts its animation loop and returns a pump that advances the world deterministically. */
export async function app(url, ctx = {}) {
  const o = await open(url, ctx), { p } = o; await p.waitForFunction('window.lj && lj.useApp.getState().phase!=="loading"', null, { timeout: 240000 }); const st = await p.evaluate('lj.useApp.getState().phase+" "+lj.useApp.getState().error'); if (!st.startsWith('ready')) throw new Error(st)
  await p.evaluate(() => { lj.world.stop(); window.pump = async (s, dt = 1 / 30) => { const w = lj.world; for (let i = 0; i < s / dt; i++) { w.step(dt); for (let k = 0; k < 6; k++) await 0; if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0)) } }; window.idle = async (max = 60) => { let t = 0; await pump(0.1); while (lj.world.busy && t < max) { await pump(0.5); t += 0.5 } return t }; window.until = async (f, max = 90) => { let t = 0; while (!f() && t < max) { await pump(0.25); t += 0.25 } return t } })
  o.shot = async (name) => { await p.evaluate(() => { lj.world.render() }); await p.screenshot({ path: name, type: 'jpeg', quality: 90 }) }; return o
}
