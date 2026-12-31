import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ApiError } from './api'
import { LABEL, PROVIDER, drawGoogle, errorText, facebookToken, isPhone, loadFacebook, shown, signInWith, socialSignIn, useSubmit,
  type AuthOptions, type AuthState, type Channel, type EmailCheck, type Proof, type Provider, type Sent, type To } from './auth'
import { useSession } from './session'
import { isDark } from './theme'

/** The frame of every signed-out screen. Leaves for the app as soon as someone is signed in, in this tab or another. */
export function AuthPage({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  const { signedIn } = useSession()
  const from = (useLocation().state as AuthState)?.from ?? '/'
  if (signedIn) return <Navigate to={from} replace />
  return (
    <div className="auth">
      <main className="auth-in">
        <div className="auth-head">
          <span className="mark big" aria-hidden />
          <h1>{title}</h1>
          {note && <p className="muted">{note}</p>}
        </div>
        {children}
      </main>
    </div>
  )
}

// Where to go when the server says that this is the wrong screen.
const INSTEAD: Record<string, [path: string, label: string][]> = {
  account_exists: [['/signin', 'Sign in'], ['/forgot', 'Reset password']],
  no_account: [['/signup', 'Create account']],
}

/** An error, with links to the right screen when there is one. id is the address or number typed so far. */
export function Problem({ error, id, children }: { error: unknown; id?: string; children?: ReactNode }) {
  const state = useLocation().state as AuthState
  if (!error) return null
  const links = error instanceof ApiError ? INSTEAD[String(error.data.reason)] : undefined
  return (
    <div className="error" role="alert">
      {errorText(error)}
      {links && <div className="row auth-links">{links.map(([to, label]) => <Link key={to} className="link" to={to} state={{ ...state, id }}>{label}</Link>)}</div>}
      {children}
    </div>
  )
}

export function PasswordInput({ label, value, onChange, current, autoFocus, hint }: {
  label: string; value: string; onChange: (v: string) => void; current?: boolean; autoFocus?: boolean; hint?: string
}) {
  const [show, setShow] = useState(false)
  const id = current ? 'current-password' : 'new-password'
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password">
        <input id={id} className="input" type={show ? 'text' : 'password'} required minLength={current ? undefined : 8} autoComplete={id} autoFocus={autoFocus}
          aria-describedby={hint && id + '-hint'} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" aria-pressed={show} aria-label="Show password" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
      </div>
      {hint && <span id={id + '-hint'} className="caption">{hint}</span>}
    </div>
  )
}

/** Step 1 of a code: choose where it goes. */
export function SendForm({ channels, to, send, label = 'Send code' }: { channels: Channel[]; to: To; send: (to: To) => Promise<unknown>; label?: string }) {
  const [picked, setPicked] = useState(to.channel)
  const [email, setEmail] = useState(isPhone(to.channel) ? '' : to.destination)
  const [phone, setPhone] = useState(isPhone(to.channel) ? to.destination : '')
  const { busy, error, clear, run } = useSubmit()
  const channel = channels.includes(picked) ? picked : ((isPhone(picked) && channels.find(isPhone)) || channels[0])
  const destination = (isPhone(channel) ? phone : email).trim()
  const others = (error instanceof ApiError ? ((error.data.alternatives as Channel[] | undefined) ?? []) : []).filter((c) => channels.includes(c))
  const pick = (c: Channel) => {
    setPicked(c)
    clear()
  }
  return (
    <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void run(() => send({ channel, destination })) }}>
      {channels.length > 1 && (
        <div className="seg" role="group" aria-label="Get your code by" style={{ gridTemplateColumns: `repeat(${channels.length}, 1fr)` }}>
          {channels.map((c) => (
            <button key={c} type="button" aria-pressed={channel === c} className={channel === c ? 'on' : ''} onClick={() => pick(c)}>{LABEL[c]}</button>
          ))}
        </div>
      )}
      <div className="field">
        <label htmlFor="dest">{isPhone(channel) ? 'Mobile number' : 'Email address'}</label>
        {isPhone(channel) ? (
          <input key="phone" id="dest" className="input" autoFocus required type="tel" inputMode="numeric" placeholder="01XXXXXXXXX" autoComplete="tel"
            value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+]/g, '').slice(0, 14))} />
        ) : (
          <input key="email" id="dest" className="input" autoFocus required type="email" placeholder="you@example.com" autoComplete="email"
            value={email} onChange={(e) => setEmail(e.target.value)} />
        )}
      </div>
      <Problem error={error}>
        {others.length > 0 && (
          <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            {others.map((c) => <button key={c} type="button" className="btn ghost" onClick={() => pick(c)}>Use {LABEL[c]}</button>)}
          </div>
        )}
      </Problem>
      <button className="btn primary block" disabled={busy || !destination}>{busy ? 'Sending…' : label}</button>
    </form>
  )
}

/** Step 2 of a code: type it, with any fields (children) that go along with it. */
export function CodeForm({ sent, to, label, finish, again, back, children }: {
  sent: Sent; to: To; label: string; finish: (proof: Proof) => Promise<unknown>; again: () => Promise<Sent>; back?: () => void; children?: ReactNode
}) {
  const [code, setCode] = useState(sent.dev_code ?? '')
  const [resent, setResent] = useState(false)
  const { busy, error, run } = useSubmit()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setResent(false)
    void run(() => finish({ challenge_id: sent.challenge_id, code }))
  }
  const resend = async () => {
    setResent(false)
    setResent(await run(async () => setCode((await again()).dev_code ?? '')))
  }
  return (
    <form className="auth-form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="code">Enter the 6-digit code sent{isPhone(to.channel) && ` by ${LABEL[to.channel]}`} to {shown(to)}</label>
        <input id="code" className="input otp" autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" title="Six digits" maxLength={6}
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </div>
      {sent.dev_code && <div className="banner">Local dev: the code is filled in for you.</div>}
      {/* Tells password managers which account a new password belongs to. */}
      {children && <input className="sr-only" type="text" autoComplete="username" value={to.destination} readOnly tabIndex={-1} aria-hidden />}
      {children}
      <Problem error={error} id={to.destination} />
      {resent && <p className="small muted" role="status">We sent a new code. The old one no longer counts.</p>}
      <button className="btn primary block" disabled={busy || code.length !== 6}>{busy ? 'One moment…' : label}</button>
      <div className="row auth-links">
        <button type="button" className="link" disabled={busy} onClick={resend}>Send a new code</button>
        {back && <button type="button" className="link" onClick={back}>{isPhone(to.channel) ? 'Change number' : 'Change email'}</button>}
      </div>
    </form>
  )
}

// ── Google and Facebook ──

/** The buttons for the providers that the server has set up; nothing when it has none. */
export function SocialButtons({ options, onCheck }: { options: AuthOptions; onCheck: (c: EmailCheck) => void }) {
  const { google, facebook } = options
  const { busy, error, run } = useSubmit()
  const [blocked, setBlocked] = useState<Provider[]>([])
  const [fbReady, setFbReady] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const use = (p: Provider, token: string) => run(async () => {
    const check = await socialSignIn(p, token)
    if (check) onCheck(check)
  })
  const latest = useRef(use)
  useEffect(() => void (latest.current = use))

  const clientID = google?.client_id
  useEffect(() => {
    if (!clientID || !box.current) return
    drawGoogle(box.current, clientID, isDark(), (token) => void latest.current('google', token)).catch(() => setBlocked((b) => [...b, 'google']))
  }, [clientID])
  const appID = facebook?.app_id
  const version = facebook?.version
  useEffect(() => {
    if (!appID || !version) return
    loadFacebook({ app_id: appID, version }).then(() => setFbReady(true)).catch(() => setBlocked((b) => [...b, 'facebook']))
  }, [appID, version])

  if (!google && !facebook) return null
  const off = [...new Set(blocked)]
  return (
    <div className="auth-form" aria-busy={busy}>
      <div className="or">or</div>
      {google && !off.includes('google') && <div ref={box} className="google-btn" />}
      {facebook && !off.includes('facebook') && (
        <button type="button" className="btn block facebook-btn" disabled={!fbReady || busy}
          onClick={() => void facebookToken().then((token) => { if (token) void use('facebook', token) })}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.990 4.388 10.954 10.125 11.854v-8.385H7.078v-3.470h3.047V9.430c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.830c-1.491 0-1.956.925-1.956 1.874v2.250h3.328l-.532 3.470h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
          </svg>
          Continue with Facebook
        </button>
      )}
      <Problem error={error} />
      {off.length > 0 && <p className="caption">{off.map((p) => PROVIDER[p]).join(' and ')} sign-in couldn't load. An ad or tracker blocker may be stopping it.</p>}
    </div>
  )
}

/** Shown when the provider's email address must be proven before it counts. */
export function SocialCheck({ check, onChange, onBack }: { check: EmailCheck; onChange: (c: EmailCheck) => void; onBack: () => void }) {
  const { busy, error, run } = useSubmit()
  const name = PROVIDER[check.provider]
  const again = async () => {
    const c = await socialSignIn(check.provider, check.token)
    if (c) onChange(c)
    return c ?? check
  }
  return (
    <AuthPage title="Check your email" note={`This is the address on your ${name} account. Confirm once that it's yours; next time ${name} is enough.`}>
      <CodeForm sent={check} to={{ channel: 'email', destination: check.email }} label="Continue" again={again}
        finish={(proof) => signInWith('/v1/auth/social/confirm', proof)} />
      <div className="auth-form">
        <Problem error={error} />
        <button type="button" className="btn block" disabled={busy} onClick={() => void run(() => socialSignIn(check.provider, check.token, true))}>
          I can't open that mailbox: continue without it
        </button>
        <button type="button" className="btn ghost block" onClick={onBack}>Back</button>
      </div>
    </AuthPage>
  )
}
