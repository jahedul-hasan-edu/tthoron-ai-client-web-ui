// What the sign-in screens and Settings share: codes by email or phone, and sign-in with Google and Facebook.
import { useCallback, useEffect, useState } from 'react'
import { ApiError, api, deviceId, post, setTokens, type Tokens } from './api'

export type Channel = 'email' | 'sms' | 'whatsapp'
export const LABEL: Record<Channel, string> = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' }
export const isPhone = (c: Channel) => c !== 'email'

export type Provider = 'google' | 'facebook'
export const PROVIDER: Record<Provider, string> = { google: 'Google', facebook: 'Facebook' }

/** Carried between the sign-in screens: where to go afterwards, and the address or number typed so far. */
export type AuthState = { from?: string; id?: string } | null

export function errorText(e: unknown) {
  if (!(e instanceof ApiError)) return 'Network error. Check your connection and try again.'
  return e.message[0].toUpperCase() + e.message.slice(1)
}

/** Runs one request at a time and keeps its error. run resolves to whether it worked. */
export function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function run(work: () => Promise<unknown>) {
    setError(null)
    setBusy(true)
    try {
      await work()
      return true
    } catch (e) {
      setError(e)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, clear: () => setError(null), run }
}

// ── what the server offers ──

export type AuthOptions = {
  channels: Channel[]
  google: { client_id: string } | null
  facebook: { app_id: string; version: string } | null
}
let known: AuthOptions = { channels: ['email'], google: null, facebook: null } // until the server says more

export function useAuthOptions(): AuthOptions {
  const [options, setOptions] = useState(known)
  useEffect(() => {
    const learn = (o: Partial<AuthOptions>) => setOptions((known = { ...known, ...o }))
    api<{ channels: Channel[] }>('/v1/auth/otp/channels')
      .then((r) => {
        const channels = r.channels.filter((c) => c in LABEL)
        if (channels.length) learn({ channels })
      })
      .catch(() => {})
    api<Omit<AuthOptions, 'channels'>>('/v1/auth/social').then(learn).catch(() => {})
  }, [])
  return options
}

// ── codes ──

export type To = { channel: Channel; destination: string }
export type Sent = { challenge_id: string; expires_in: number; dev_code?: string }
export type Proof = { challenge_id: string; code: string }

/** For display: +880 17… whichever way the number was typed. */
export const shown = (to: To) => (isPhone(to.channel) ? '+880 ' + to.destination.replace(/^\+?(880|0)/, '') : to.destination)

/** The two steps of every code: send it somewhere, then use it. path is the route that sends it. */
export function useCode(path: string, id = '') {
  const [to, setTo] = useState<To>({ channel: /^\+?[\d -]+$/.test(id) ? 'sms' : 'email', destination: id })
  const [sent, setSent] = useState<Sent | null>(null)
  const send = useCallback(async (t: To) => {
    const r = await post<Sent>(path, t)
    setTo(t)
    setSent(r)
    return r
  }, [path])
  return { to, sent, send, again: () => send(to), back: () => setSent(null) }
}

/** Trades a code, or a password, for a signed-in session. */
export async function signInWith(path: string, body: object) {
  setTokens(await post<Tokens>(path, { ...body, device_id: deviceId() }))
}

// ── Google and Facebook ──

/** The provider's address needs a code before it counts. */
export type EmailCheck = Sent & { email: string; provider: Provider; token: string }

/** Signs in with a provider's token, or returns what must be confirmed first. */
export async function socialSignIn(provider: Provider, token: string, withoutEmail = false): Promise<EmailCheck | null> {
  const r = await post<Tokens | (Sent & { email: string })>('/v1/auth/social', { provider, token, device_id: deviceId(), without_email: withoutEmail })
  if ('challenge_id' in r) return { ...r, provider, token }
  setTokens(r)
  return null
}

type GoogleID = {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void
  renderButton: (el: HTMLElement, o: Record<string, string | number>) => void
}
type FB = {
  init: (o: { appId: string; version: string; cookie: boolean; xfbml: boolean }) => void
  login: (done: (r: { authResponse?: { accessToken?: string } | null }) => void, o: { scope: string }) => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleID } }
    FB?: FB
    fbAsyncInit?: () => void
  }
}

function addScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      s.remove() // so that the next visit tries again
      reject(new Error('blocked or offline'))
    }
    document.head.append(s)
  })
}

let googleLoad: Promise<GoogleID> | null = null
let onGoogle: (token: string) => void = () => {}

/** Draws Google's own button (its rules don't allow another one) in el. Resolves once it's there. */
export async function drawGoogle(el: HTMLElement, clientID: string, dark: boolean, onToken: (token: string) => void) {
  googleLoad ??= (window.google ? Promise.resolve() : addScript('https://accounts.google.com/gsi/client?hl=en')).then(() => {
    const id = window.google!.accounts.id
    id.initialize({ client_id: clientID, callback: (r) => onGoogle(r.credential) }) // once per page load
    return id
  })
  const id = await googleLoad.catch((e) => {
    googleLoad = null
    throw e
  })
  if (!el.isConnected) return
  onGoogle = onToken
  el.replaceChildren()
  id.renderButton(el, { theme: dark ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'continue_with', logo_alignment: 'center', locale: 'en', width: Math.min(400, el.clientWidth) })
}

let facebookLoad: Promise<void> | null = null
export function loadFacebook(o: { app_id: string; version: string }): Promise<void> {
  facebookLoad ??= new Promise<void>((resolve, reject) => {
    const init = () => {
      window.FB!.init({ appId: o.app_id, version: o.version, cookie: false, xfbml: false })
      resolve()
    }
    if (window.FB) return init()
    window.fbAsyncInit = init
    addScript('https://connect.facebook.net/en_US/sdk.js').catch((e) => {
      facebookLoad = null
      reject(e)
    })
  })
  return facebookLoad
}

/** Opens Facebook's window; null when the person closes it. Call it straight from a click, or browsers block the window. */
export function facebookToken(): Promise<string | null> {
  return new Promise((resolve) => window.FB!.login((r) => resolve(r.authResponse?.accessToken ?? null), { scope: 'public_profile,email' }))
}
