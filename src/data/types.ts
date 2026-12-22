import type { WritingStyle } from '../lib/strokes'
export type ToolId = 'pen' | 'pencil' | 'red' | 'green' | 'gold' | 'eraser'
export type Shape = 'free' | 'line' | 'rect' | 'ellipse'
/** pts are x,y,pressure triplets in page millimetres (x100, integers) to keep documents small. */
export interface DrawStroke { t: ToolId; w: number; p: number[] }
export interface Doc {
  id: string; kind: 'doc' | 'collection'
  title: string; text: string; style: WritingStyle; drawing: DrawStroke[][]
  collection: string; tags: string[]; color: string
  createdAt: number; updatedAt: number; deletedAt: number | null
  /** Last server revision this copy is based on; 0 = never synced. */
  rev: number; dirty: boolean
}
export interface Version { key?: number; docId: string; at: number; title: string; text: string; drawing: DrawStroke[][] }
export type PushResult = { ok: true; rev: number } | { ok: false; server: Doc }
export interface Remote {
  readonly name: string
  pull(cursor: string | null): Promise<{ docs: Doc[]; cursor: string | null }>
  /** Compare-and-set: succeeds only when the server still holds `doc.rev`. */
  push(doc: Doc): Promise<PushResult>
  subscribe?(onChange: () => void): () => void
}
