import { useState, type ReactNode } from 'react'
import { api, post, type Me } from './api'
import { PROVIDER, isPhone, shown, signInWith, useAuthOptions, useCode, useSubmit, type Channel, type Provider, type To } from './auth'
import { CodeForm, PasswordInput, Problem, SendForm } from './authui'
import { useSession } from './session'

type View = 'email' | 'phone' | 'change' | 'set' | Provider

/** Settings: how this account signs in. Each action replaces the list until it's done or cancelled. */
export default function Security({ me }: { me: Me }) {
  const { refresh } = useSession()
  const { channels } = useAuthOptions()
  const [view, setView] = useState<View | null>(null)
  const [note, setNote] = useState('')
  const open = (v: View) => {
    setNote('')
    setView(v)
  }
  const done = async (text: string) => {
    await refresh().catch(() => {})
    setNote(text)
    setView(null)
  }
  const phones = channels.filter(isPhone)
  const contact: To | null = me.email && channels.includes('email') ? { channel: 'email', destination: me.email }
    : me.phone && phones[0] ? { channel: phones[0], destination: me.phone } : null

  if (view) {
    return (
      <div className="auth-form set-form">
        {view === 'email' && <AddContact title="Add an email address" channels={['email']} onDone={() => done('Email address added.')} />}
        {view === 'phone' && <AddContact title="Add a phone number" channels={phones} onDone={() => done('Phone number added.')} />}
        {view === 'change' && <ChangePassword me={me} onForgot={contact ? () => open('set') : undefined} onDone={() => done('Password changed. Your other devices are signed out.')} />}
        {view === 'set' && contact && <SetPassword contact={contact} onDone={() => done('Password saved. Your other devices are signed out.')} />}
        {(view === 'google' || view === 'facebook') && <Unlink provider={view} onDone={() => done(`${PROVIDER[view]} removed. Your other devices are signed out.`)} />}
        <button type="button" className="btn ghost block" onClick={() => setView(null)}>Cancel</button>
      </div>
    )
  }
  return (
    <>
      <Row name="Email" value={me.email ?? 'Not added'}>{!me.email && channels.includes('email') && <button className="btn" onClick={() => open('email')}>Add</button>}</Row>
      <Row name="Phone" value={me.phone ? shown({ channel: 'sms', destination: me.phone }) : 'Not added'}>
        {!me.phone && phones.length > 0 && <button className="btn" onClick={() => open('phone')}>Add</button>}
      </Row>
      <Row name="Password" value={me.has_password ? 'Set' : contact ? 'Not set' : 'Add an email address or phone number first'}>
        {me.has_password ? <button className="btn" onClick={() => open('change')}>Change</button> : contact && <button className="btn" onClick={() => open('set')}>Set</button>}
      </Row>
      {me.linked_accounts.map((p) => (
        <Row key={p} name={PROVIDER[p]} value="Connected"><button className="btn" aria-label={`Remove ${PROVIDER[p]}`} onClick={() => open(p)}>Remove</button></Row>
      ))}
      <p className="small muted" role="status" style={{ paddingTop: 12 }}>{note}</p>
    </>
  )
}

function Row({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return <div className="set-row"><span>{name}<small>{value}</small></span>{children}</div>
}

function AddContact({ title, channels, onDone }: { title: string; channels: Channel[]; onDone: () => Promise<void> }) {
  const { to, sent, send, again, back } = useCode('/v1/me/contact/code')
  return (
    <>
      <h2>{title}</h2>
      {sent ? <CodeForm sent={sent} to={to} label="Add" again={again} back={back} finish={(proof) => post('/v1/me/contact', proof).then(onDone)} />
        : <SendForm channels={channels} to={to} send={send} />}
    </>
  )
}

function ChangePassword({ me, onForgot, onDone }: { me: Me; onForgot?: () => void; onDone: () => Promise<void> }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, run } = useSubmit()
  return (
    <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void run(() => post('/v1/auth/password/change', { current_password: current, password }).then(onDone)) }}>
      <h2>Change password</h2>
      <input className="sr-only" type="text" autoComplete="username" value={me.email ?? me.phone ?? ''} readOnly tabIndex={-1} aria-hidden />
      <PasswordInput label="Current password" current autoFocus value={current} onChange={setCurrent} />
      <PasswordInput label="New password" hint="At least 8 characters." value={password} onChange={setPassword} />
      <Problem error={error} />
      <button className="btn primary block" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      {onForgot && <div className="row auth-links"><button type="button" className="link" onClick={onForgot}>Forgot your current password?</button></div>}
    </form>
  )
}

/** The first password, or a new one when the current one is forgotten: a code proves who it is. */
function SetPassword({ contact, onDone }: { contact: To; onDone: () => Promise<void> }) {
  const { to, sent, send, again } = useCode('/v1/auth/password/forgot')
  const [password, setPassword] = useState('')
  const { busy, error, run } = useSubmit()
  if (sent) {
    return (
      <>
        <h2>Set a password</h2>
        <CodeForm sent={sent} to={to} label="Save password" again={again} finish={(proof) => signInWith('/v1/auth/password/reset', { ...proof, password }).then(onDone)}>
          <PasswordInput label="New password" hint="At least 8 characters." value={password} onChange={setPassword} />
        </CodeForm>
      </>
    )
  }
  return (
    <>
      <h2>Set a password</h2>
      <p className="muted">We'll send a code to {shown(contact)} first. Saving the password signs you out on your other devices.</p>
      <Problem error={error} />
      <button type="button" className="btn primary block" disabled={busy} onClick={() => void run(() => send(contact))}>{busy ? 'Sending…' : 'Send code'}</button>
    </>
  )
}

function Unlink({ provider, onDone }: { provider: Provider; onDone: () => Promise<void> }) {
  const { busy, error, run } = useSubmit()
  const name = PROVIDER[provider]
  return (
    <>
      <h2>Remove {name}?</h2>
      <p className="muted">Your other devices will be signed out. To connect {name} again later, sign in with it using the same email address.</p>
      <Problem error={error} />
      <button type="button" className="btn primary block" disabled={busy} onClick={() => void run(() => api(`/v1/me/linked-accounts/${provider}`, { method: 'DELETE' }).then(onDone))}>
        Remove {name}
      </button>
    </>
  )
}
