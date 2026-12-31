// Typed client for the Tthoron API (/v1). Handles bearer auth, silent refresh with rotation,
// RFC 9457 problem errors, and SSE over fetch (POST + headers, which EventSource can't do).

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? ''

export type Tokens = { access_token: string; refresh_token: string; expires_in: number; is_new_user?: boolean }

export class ApiError extends Error {
  code: string
  status: number
  data: Record<string, unknown>
  constructor(status: number, data: Record<string, unknown>) {
    super(String(data.title ?? 'Request failed'))
    this.status = status
    this.code = String(data.code ?? 'unknown')
    this.data = data
  }
}

const KEY = 'tthoron.tokens'
/** The tokens every tab shares; null when signed out or storage is unavailable. */
function stored(): Tokens | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}
let tokens = stored()
const listeners = new Set<(signedIn: boolean) => void>()

export function setTokens(t: Tokens | null) {
  tokens = t
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t))
    else localStorage.removeItem(KEY)
  } catch {
    /* storage unavailable: session-only */
  }
  listeners.forEach((l) => l(!!t))
}
// Another tab signed in, signed out or renewed the session. key is null when storage was cleared.
addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return
  tokens = stored()
  listeners.forEach((l) => l(!!tokens))
})
export const isSignedIn = () => !!tokens
export function onAuthChange(fn: (signedIn: boolean) => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function deviceId(): string {
  try {
    let id = localStorage.getItem('tthoron.device')
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem('tthoron.device', id)
    }
    return id
  } catch {
    return crypto.randomUUID()
  }
}

// Each refresh token works once, so concurrent 401s share one renewal: within a tab through this promise,
// across tabs through a browser lock. The server's 10 s grace period covers what that misses (plain http has no locks).
let refreshing: Promise<boolean> | null = null
function refresh(): Promise<boolean> {
  refreshing ??= (navigator.locks ? navigator.locks.request('tthoron.refresh', renew) : renew()).finally(() => (refreshing = null))
  return refreshing
}

/** True with new tokens, false when the session is over. Throws, keeping the session, when the server can't be reached. */
async function renew(): Promise<boolean> {
  const old = tokens
  if (!old) return false
  const adopt = () => {
    const t = stored()
    if (!t || t.refresh_token === old.refresh_token) return false
    tokens = t // another tab renewed it first
    return true
  }
  if (adopt()) return true
  const send = () =>
    fetch(`${BASE}/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: old.refresh_token }),
      signal: AbortSignal.timeout(8000), // so that the retry still falls in the server's grace period
    })
  const r = await send().catch(send).catch(() => null)
  if (r?.ok) {
    const t: Tokens = await r.json()
    if (tokens?.refresh_token !== old.refresh_token) return !!tokens // signed out, or in again, meanwhile
    setTokens(t)
    return true
  }
  if (r?.status !== 401) throw new ApiError(r?.status ?? 0, { title: "Can't reach the server. Check your connection and try again.", code: 'network' })
  if (adopt()) return true
  if (tokens?.refresh_token === old.refresh_token) setTokens(null)
  return false
}

async function raw(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const sent = tokens?.access_token
  if (sent) headers.set('Authorization', `Bearer ${sent}`)
  headers.set('X-Device-Id', deviceId())
  const r = await fetch(`${BASE}${path}`, { ...init, headers })
  // Any 401 is worth one renewal: the refresh token outlives the access token and the key that signed it.
  // Tokens that changed while this request was on its way are already renewed.
  if (r.status === 401 && retry && sent && tokens && (tokens.access_token !== sent || (await refresh()))) return raw(path, init, false)
  return r
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await raw(path, init)
  if (r.status === 204) return undefined as T
  const data = await r.json().catch(() => ({ title: r.statusText }))
  if (!r.ok) throw new ApiError(r.status, data)
  return data as T
}

export const post = <T>(path: string, body?: unknown, headers?: HeadersInit) =>
  api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers })
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) })

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- SSE payloads vary per event (01 §6.3)
export type SSEEvent = { id: number; event: string; data: any }

/** Sends (or, without a body, reattaches) and yields parsed SSE events until the stream ends. Throws ApiError on a non-SSE reply. */
export async function* stream(path: string, body?: unknown, headers?: HeadersInit): AsyncGenerator<SSEEvent> {
  const r = await raw(path, body === undefined ? { headers } : { method: 'POST', body: JSON.stringify(body), headers })
  if (!r.ok || !r.headers.get('Content-Type')?.includes('text/event-stream')) {
    throw new ApiError(r.status, await r.json().catch(() => ({ title: r.statusText })))
  }
  const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    buf += value
    let i: number
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i)
      buf = buf.slice(i + 2)
      const ev: SSEEvent = { id: 0, event: 'message', data: null }
      let data = ''
      for (const line of block.split('\n')) {
        if (line.startsWith(':')) continue
        const [k, ...rest] = line.split(': ')
        const v = rest.join(': ')
        if (k === 'id') ev.id = Number(v)
        else if (k === 'event') ev.event = v
        else if (k === 'data') data += v
      }
      if (!data) continue
      try {
        ev.data = JSON.parse(data)
      } catch {
        ev.data = data
      }
      yield ev
    }
  }
}

// ── types ──────────────────────────────────────────────────────────────

export type Features = { text: boolean; image: boolean; video: boolean }
export type Entitlements = {
  plan_id: string
  paid: boolean
  features: Features
  tiers: string[]
  upstreams: string[]
  daily_allowance_mc: number
  concurrency: number
  rpm: number
  max_input_tokens: number
  topup_unlock: boolean
}
export type Me = {
  id: string
  display_name: string
  email: string | null
  phone: string | null
  has_password: boolean
  linked_accounts: ('google' | 'facebook')[]
  locale: string
  entitlements: Entitlements
}
export type Model = {
  id: string
  provider_id: string
  display_name: string
  description: string
  tier: 'lite' | 'standard' | 'frontier'
  capabilities: Record<string, boolean>
  context_window: number
  max_output: number
  status: string
  modes: ('text' | 'image' | 'video')[]
  cost_type: 'low' | 'medium' | 'high'
  price: { in_mc_per_1k: number; out_mc_per_1k: number }
}
export type Category = { id: string; name: string }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- plan entitlements carry extra, plan-specific keys
export type Plan = { id: string; name: string; rank: number; price_poisha: number; monthly_credits_mc: number; entitlements: Entitlements & Record<string, any> }
export type Product = { id: string; kind: string; price_poisha: number; credits_mc: number }
export type Conversation = { id: string; title: string; model_id: string | null; category_id: string | null; pinned: boolean; archived: boolean; last_message_at: string }
export type Message = {
  id: string
  parent_id: string | null
  generation_id: string | null
  role: 'user' | 'assistant'
  content: string
  model_id: string | null
  status: string
  credits_mc: number
  out_tokens: number
}
export type Wallet = { balance_mc: number; held_mc: number; available_mc: number; buckets: { source: string; remaining_mc: number; expires_at: string }[] }
export type LedgerRow = { id: string; kind: string; amount_mc: number; balance_after_mc: number; label: string; created_at: string }
export type Intent = { id: string; purpose: string; ref_id: string; amount_poisha: number; credits_mc: number; status: string; checkout_url?: string; gateway_fee_poisha: number }
export type Subscription = { plan_id: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean }

// ── formatting ─────────────────────────────────────────────────────────

/** Credits with up to one decimal (1 credit = 1000 mc). */
export const credits = (mc: number) => {
  const c = mc / 1000
  return c >= 100 ? Math.floor(c).toLocaleString('en-IN') : c.toLocaleString('en-IN', { maximumFractionDigits: 1 })
}
/** BDT with lakh grouping (৳1,00,000). */
export const taka = (poisha: number) => '৳' + (poisha / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
export const idem = () => crypto.randomUUID()
