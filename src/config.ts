/** Everything a fork is likely to rename or re-tune lives here. */
export const CONFIG = {
  appName: 'The Living Journal',
  /** Compass bearing the window looks toward (degrees clockwise from north). */
  windowAzimuth: 195,
  /** Used only when neither location nor time zone gives a usable position. */
  fallbackLocation: { lat: 13.08, lon: 80.27, label: 'Chennai (default)' },
  defaultHandwriting: 'casual',
  trashDays: 30,
  autosaveMs: 900,
}
export const asset = (p: string) => new URL(`./assets/${p}`, document.baseURI).href
