import { dayNumber } from './clock'
export interface Outfit { id: string; name: string; top: string; tee: string; legs: string }
/** Append to this list to grow the wardrobe; the rotation picks it up automatically. */
export const WARDROBE: Outfit[] = [
  { id: 'charcoal', name: 'Charcoal overshirt, ivory tee, olive trousers', top: '#3b3d41', tee: '#efe8d8', legs: '#5a5b3c' },
  { id: 'midnight', name: 'Midnight navy shirt, white tee, stone trousers', top: '#1d2740', tee: '#f4f3ef', legs: '#b3a78f' },
  { id: 'forest', name: 'Forest green overshirt, black tee, charcoal trousers', top: '#2b4634', tee: '#18181a', legs: '#3a3c40' },
  { id: 'burgundy', name: 'Burgundy shirt, cream tee, dark navy trousers', top: '#5e1f2b', tee: '#eee3cb', legs: '#1c2336' },
  { id: 'slate', name: 'Slate-blue shirt, light-grey tee, black trousers', top: '#4f667f', tee: '#c9cbce', legs: '#1b1b1d' },
  { id: 'camel', name: 'Camel overshirt, white tee, espresso trousers', top: '#b0824e', tee: '#f4f3ef', legs: '#3b2820' },
  { id: 'teal', name: 'Deep-teal shirt, ivory tee, beige trousers', top: '#17494c', tee: '#efe8d8', legs: '#bda98a' },
  { id: 'black', name: 'Black shirt, muted-sage tee, charcoal trousers', top: '#1c1c1f', tee: '#9aa88e', legs: '#3a3c40' },
  { id: 'rust', name: 'Rust-brown overshirt, off-white tee, dark-olive trousers', top: '#8a4526', tee: '#efece3', legs: '#3f4229' },
  { id: 'plum', name: 'Plum shirt, grey tee, black trousers', top: '#4c2743', tee: '#8f9196', legs: '#1b1b1d' },
]
export const outfitForDate = (d: Date, list = WARDROBE) => list[((dayNumber(d) % list.length) + list.length) % list.length]
