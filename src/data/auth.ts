import type { SupabaseClient, Session } from '@supabase/supabase-js'
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
/** True only when a project has been configured; the app is fully usable on one device without it. */
export const cloudConfigured = !!(url && key)
let client: Promise<SupabaseClient> | null = null
export const supabase = () => (client ??= import('@supabase/supabase-js').then((m) => m.createClient(url!, key!)))
export async function onSession(cb: (s: Session | null) => void) { const c = await supabase(); c.auth.onAuthStateChange((_e, s) => setTimeout(() => cb(s), 0)) }
export async function signIn(email: string, password: string) { const { error } = await (await supabase()).auth.signInWithPassword({ email, password }); if (error) throw new Error(error.message) }
export async function signUp(email: string, password: string) { const { data, error } = await (await supabase()).auth.signUp({ email, password }); if (error) throw new Error(error.message); return !!data.session }
export async function resetPassword(email: string) { const { error } = await (await supabase()).auth.resetPasswordForEmail(email); if (error) throw new Error(error.message) }
export async function signOut() { await (await supabase()).auth.signOut() }
