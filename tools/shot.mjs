// Headless helper: drives the world clock by hand and photographs the canvas.
import { chromium } from 'playwright-core'
export async function open(url, o = {}) {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] })
  const c = await b.newContext({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1, ...o }); const p = await c.newPage(); const logs = []
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(m.type() + ': ' + m.text().slice(0, 600)) }); p.on('pageerror', (e) => logs.push('PAGE ' + e.stack?.slice(0, 600))); await p.goto(url); return { b, c, p, logs }
}
