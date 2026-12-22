/** App clock: real local time by default; preview and time-lapse are layered on top and never touch the real clock. */
export type ClockMode = 'live' | 'preview' | 'lapse'
export class Clock {
  mode: ClockMode = 'live'
  private anchor = 0; private anchorReal = 0; rate = 1
  /** Simulated "now" for tests, in whole-day offsets. */
  dayOffset = 0
  constructor(private real: () => number = Date.now) {}
  now(): Date {
    const r = this.real()
    const t = this.mode === 'live' ? r : this.anchor + (r - this.anchorReal) * this.rate
    if (!this.dayOffset) return new Date(t)
    const d = new Date(t); d.setDate(d.getDate() + this.dayOffset); return d
  }
  live() { this.mode = 'live'; this.rate = 1 }
  /** Freeze the scene near a chosen local hour (time keeps ticking at normal speed). */
  preview(hours: number) {
    const d = new Date(this.real()); d.setHours(Math.floor(hours), Math.round((hours % 1) * 60), 0, 0)
    this.anchor = d.getTime(); this.anchorReal = this.real(); this.rate = 1; this.mode = 'preview'
  }
  lapse(minutesPerDay = 2) {
    const base = this.now().getTime() - this.dayOffset * 86400000
    this.anchor = base; this.anchorReal = this.real(); this.rate = 1440 / minutesPerDay; this.mode = 'lapse'
  }
}
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** Whole local calendar days since 2024-01-01: identical all day, unaffected by DST or reloads. */
export const dayNumber = (d: Date) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2024, 0, 1)) / 86400000)
