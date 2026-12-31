// The signed-out screens: sign in (password or code), create account and reset password.
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { signInWith, useAuthOptions, useCode, useSubmit, type AuthState, type EmailCheck } from '../auth'
import { AuthPage, CodeForm, PasswordInput, Problem, SendForm, SocialButtons, SocialCheck } from '../authui'

/** The address or number that the previous screen passed along. */
const useTyped = () => (useLocation().state as AuthState)?.id ?? ''

/** A link to another of these screens that keeps what was typed and where to go afterwards. */
function To({ path, id, children }: { path: string; id: string; children: string }) {
  const state = useLocation().state as AuthState
  return <Link className="link" to={path} state={{ ...state, id }}>{children}</Link>
}

export function SignIn() {
  const options = useAuthOptions()
  const [id, setId] = useState(useTyped())
  const [password, setPassword] = useState('')
  const [check, setCheck] = useState<EmailCheck | null>(null)
  const { busy, error, run } = useSubmit()
  if (check) return <SocialCheck check={check} onChange={setCheck} onBack={() => setCheck(null)} />
  return (
    <AuthPage title="Sign in to Tthoron AI">
      <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void run(() => signInWith('/v1/auth/login', { identifier: id, password })) }}>
        <div className="field">
          <label htmlFor="id">Email or mobile number</label>
          <input id="id" className="input" autoFocus={!id} required autoComplete="username" autoCapitalize="none" spellCheck={false} value={id} onChange={(e) => setId(e.target.value)} />
        </div>
        <PasswordInput label="Password" current autoFocus={!!id} value={password} onChange={setPassword} />
        <Problem error={error} id={id} />
        <button className="btn primary block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <div className="row auth-links">
          <To path="/forgot" id={id}>Forgot password?</To>
          <To path="/signin/code" id={id}>Use a code instead</To>
        </div>
      </form>
      <SocialButtons options={options} onCheck={setCheck} />
      <p className="auth-foot">New here? <To path="/signup" id={id}>Create account</To></p>
    </AuthPage>
  )
}

export function SignInCode() {
  const { channels } = useAuthOptions()
  const { to, sent, send, again, back } = useCode('/v1/auth/otp/send', useTyped())
  return (
    <AuthPage title={sent ? 'Check your messages' : 'Sign in with a code'} note={!sent && "No password needed. If you're new, this creates your account."}>
      {sent ? <CodeForm sent={sent} to={to} label="Sign in" again={again} back={back} finish={(proof) => signInWith('/v1/auth/otp/verify', proof)} />
        : <SendForm channels={channels} to={to} send={send} />}
      <p className="auth-foot"><To path="/signin" id={to.destination}>Use your password instead</To></p>
    </AuthPage>
  )
}

export function SignUp() {
  const options = useAuthOptions()
  const { to, sent, send, again, back } = useCode('/v1/auth/signup/code', useTyped())
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [check, setCheck] = useState<EmailCheck | null>(null)
  if (check) return <SocialCheck check={check} onChange={setCheck} onBack={() => setCheck(null)} />
  return (
    <AuthPage title={sent ? 'Check your messages' : 'Create your account'} note={!sent && "It's free to start."}>
      {sent ? (
        <CodeForm sent={sent} to={to} label="Create account" again={again} back={back}
          finish={(proof) => signInWith('/v1/auth/signup', { ...proof, password, display_name: name.trim() })}>
          <div className="field">
            <label htmlFor="name">Your name (optional)</label>
            <input id="name" className="input" maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <PasswordInput label="Password" hint="At least 8 characters." value={password} onChange={setPassword} />
        </CodeForm>
      ) : (
        <>
          <SendForm channels={options.channels} to={to} send={send} label="Continue" />
          <SocialButtons options={options} onCheck={setCheck} />
        </>
      )}
      <p className="auth-foot">Already have an account? <To path="/signin" id={to.destination}>Sign in</To></p>
    </AuthPage>
  )
}

export function Forgot() {
  const { channels } = useAuthOptions()
  const { to, sent, send, again, back } = useCode('/v1/auth/password/forgot', useTyped())
  const [password, setPassword] = useState('')
  return (
    <AuthPage title={sent ? 'Choose a new password' : 'Reset your password'}
      note={sent ? 'This signs you out on your other devices.' : "We'll send a code to the email or mobile number on your account."}>
      {sent ? (
        <CodeForm sent={sent} to={to} label="Save and sign in" again={again} back={back} finish={(proof) => signInWith('/v1/auth/password/reset', { ...proof, password })}>
          <PasswordInput label="New password" hint="At least 8 characters." value={password} onChange={setPassword} />
        </CodeForm>
      ) : <SendForm channels={channels} to={to} send={send} />}
      <p className="auth-foot"><To path="/signin" id={to.destination}>Back to sign in</To></p>
    </AuthPage>
  )
}
