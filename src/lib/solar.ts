/** NOAA solar position (about ±0.1° for contemporary dates) plus a low-precision moon. */
const R = Math.PI / 180
export interface SunPos { alt: number; az: number }
const days = (d: Date) => d.getTime() / 86400000 + 2440587.5 - 2451545.0

function toHorizontal(raDeg: number, decDeg: number, d: number, lat: number, lon: number): SunPos {
  const gmst = 280.46061837 + 360.98564736629 * d
  const H = (((gmst + lon - raDeg) % 360) + 540) % 360 - 180
  const h = H * R, la = lat * R, de = decDeg * R
  const alt = Math.asin(Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(h))
  const az = Math.atan2(-Math.sin(h), Math.tan(de) * Math.cos(la) - Math.sin(la) * Math.cos(h))
  return { alt: alt / R, az: ((az / R) + 360) % 360 }
}
export function sunPosition(date: Date, lat: number, lon: number): SunPos {
  const d = days(date), g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 3.6e-7 * d) * R
  const p = toHorizontal(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / R, Math.asin(Math.sin(e) * Math.sin(L)) / R, d, lat, lon)
  const a = p.alt // atmospheric refraction lifts the sun near the horizon
  return { alt: a > -1 ? a + 0.0167 / Math.tan((a + 10.3 / (a + 5.11)) * R) : a, az: p.az }
}
export function moonPosition(date: Date, lat: number, lon: number) {
  const d = days(date), L = (218.316 + 13.176396 * d) * R, M = (134.963 + 13.064993 * d) * R, F = (93.272 + 13.22935 * d) * R
  const l = L + 6.289 * R * Math.sin(M), b = 5.128 * R * Math.sin(F), e = 23.4397 * R
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l))
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l))
  const phase = (((date.getTime() / 86400000 - 10962.76) / 29.530588853) % 1 + 1) % 1 // 0 new, .5 full
  return { ...toHorizontal(ra / R, dec / R, d, lat, lon), phase }
}
/** Sunrise and sunset on the local calendar day of `date`; null in polar day or night. */
export function sunTimes(date: Date, lat: number, lon: number): { rise: Date | null; set: Date | null } {
  const start = new Date(date); start.setHours(0, 0, 0, 0)
  let rise: Date | null = null, set: Date | null = null
  const f = (t: number) => sunPosition(new Date(t), lat, lon).alt + 0.27 // upper limb, refraction already included
  let p = f(start.getTime())
  for (let m = 10; m <= 1440; m += 10) {
    const t = start.getTime() + m * 60000, c = f(t)
    if (p <= 0 !== c <= 0) {
      let a = t - 600000, b = t
      for (let i = 0; i < 14; i++) { const k = (a + b) / 2; if (f(k) <= 0 === p <= 0) a = k; else b = k }
      if (c > 0) rise ??= new Date(b); else set ??= new Date(b)
    }
    p = c
  }
  return { rise, set }
}
/** Representative cities per IANA zone, so sunrise works without asking for location. */
const TZ: Record<string, [number, number]> = {
  'Asia/Kolkata': [13.08, 80.27], 'Asia/Calcutta': [13.08, 80.27], 'Asia/Colombo': [6.93, 79.85], 'Asia/Dhaka': [23.8, 90.4], 'Asia/Karachi': [24.86, 67], 'Asia/Kathmandu': [27.7, 85.3],
  'Asia/Dubai': [25.2, 55.27], 'Asia/Riyadh': [24.7, 46.7], 'Asia/Singapore': [1.35, 103.8], 'Asia/Kuala_Lumpur': [3.14, 101.7], 'Asia/Bangkok': [13.75, 100.5], 'Asia/Jakarta': [-6.2, 106.8],
  'Asia/Manila': [14.6, 121], 'Asia/Hong_Kong': [22.3, 114.2], 'Asia/Shanghai': [31.2, 121.5], 'Asia/Taipei': [25, 121.5], 'Asia/Seoul': [37.57, 127], 'Asia/Tokyo': [35.68, 139.7],
  'Australia/Sydney': [-33.87, 151.2], 'Australia/Melbourne': [-37.8, 145], 'Australia/Perth': [-31.95, 115.9], 'Pacific/Auckland': [-36.85, 174.8],
  'Europe/London': [51.5, -0.13], 'Europe/Dublin': [53.35, -6.26], 'Europe/Paris': [48.86, 2.35], 'Europe/Berlin': [52.52, 13.4], 'Europe/Madrid': [40.4, -3.7], 'Europe/Rome': [41.9, 12.5], 'Europe/Amsterdam': [52.37, 4.9], 'Europe/Stockholm': [59.33, 18.07], 'Europe/Istanbul': [41, 29], 'Europe/Moscow': [55.75, 37.6],
  'Africa/Cairo': [30.04, 31.24], 'Africa/Lagos': [6.45, 3.4], 'Africa/Nairobi': [-1.29, 36.82], 'Africa/Johannesburg': [-26.2, 28.05],
  'America/New_York': [40.71, -74], 'America/Toronto': [43.65, -79.38], 'America/Chicago': [41.88, -87.63], 'America/Denver': [39.74, -105], 'America/Phoenix': [33.45, -112.07], 'America/Los_Angeles': [37.77, -122.4], 'America/Vancouver': [49.28, -123.1], 'America/Mexico_City': [19.43, -99.13], 'America/Bogota': [4.71, -74.07], 'America/Lima': [-12.05, -77.04], 'America/Sao_Paulo': [-23.55, -46.63], 'America/Argentina/Buenos_Aires': [-34.6, -58.38], 'Pacific/Honolulu': [21.3, -157.86],
}
export interface Place { lat: number; lon: number; source: 'gps' | 'timezone' | 'offset' | 'default'; label: string }
export function placeFromTimezone(tz = Intl.DateTimeFormat().resolvedOptions().timeZone, now = new Date()): Place {
  const p = TZ[tz]
  if (p) return { lat: p[0], lon: p[1], source: 'timezone', label: tz.split('/').pop()!.replace(/_/g, ' ') + ' (time zone)' }
  // Unknown zone: longitude from the UTC offset, a mild 30° latitude in the likely hemisphere.
  const south = /^(Australia|Antarctica)|Pacific\/(Auckland|Fiji)/.test(tz)
  return { lat: south ? -30 : 30, lon: -now.getTimezoneOffset() / 4, source: 'offset', label: `${tz || 'UTC offset'} (estimated)` }
}
