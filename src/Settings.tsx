import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, api, patch, type Conversation, type Me } from './api'
import Security from './Security'
import { signOut, useSession } from './session'
import { getTheme, setTheme, type Theme } from './theme'
import { IconButton, Modal } from './ui'

const TABS = ['General', 'Sign-in', 'Archived chats', 'Privacy'] as const

export default function Settings({ onClose, onRestored }: { onClose: () => void; onRestored: () => void }) {
  const { me } = useSession()
  const [tab, setTab] = useState<(typeof TABS)[number]>('General')
  return (
    <Modal label="Settings" className="settings" onClose={onClose}>
      <div className="modal-head"><h1>Settings</h1><IconButton icon="close" label="Close settings" onClick={onClose} /></div>
      <div className="settings-body">
        <nav aria-label="Settings sections">
          {TABS.map((t) => <button key={t} className={'side-row' + (t === tab ? ' on' : '')} aria-current={t === tab || undefined} onClick={() => setTab(t)}>{t}</button>)}
        </nav>
        <div className="settings-pane">
          {tab === 'General' && <General />}
          {tab === 'Sign-in' && me && <Security me={me} />}
          {tab === 'Archived chats' && <Archived onRestored={onRestored} />}
          {tab === 'Privacy' && <p className="muted">Your chats are never used to train models. Prompts never appear in our logs.</p>}
        </div>
      </div>
    </Modal>
  )
}

function General() {
  const { me } = useSession()
  const [theme, set] = useState<Theme>(getTheme())
  return (
    <>
      <div className="set-row">
        <label htmlFor="th">Theme</label>
        <select id="th" className="input" value={theme} onChange={(e) => { const t = e.target.value as Theme; set(t); setTheme(t) }}>
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </div>
      {me && <Profile me={me} />}
      <div className="set-row">
        <span>Signed in as<small>{me?.email ?? me?.phone ?? me?.display_name}</small></span>
        <button className="btn" onClick={() => void signOut().catch(() => {})}>Sign out</button>
      </div>
    </>
  )
}

function Profile({ me }: { me: Me }) {
  const { refresh } = useSession()
  const [name, setName] = useState(me.display_name)
  const [locale, setLocale] = useState(me.locale)
  const [msg, setMsg] = useState('')
  async function save(e: FormEvent) {
    e.preventDefault()
    setMsg('')
    try {
      await patch<Me>('/v1/me', { display_name: name, locale })
      await refresh()
      setMsg('Saved')
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Network error. Try again.')
    }
  }
  return (
    <form onSubmit={save}>
      <div className="set-row">
        <label htmlFor="nm">Name</label>
        <input id="nm" className="input" value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="set-row">
        <label htmlFor="lc">Language</label>
        <select id="lc" className="input" value={locale} onChange={(e) => setLocale(e.target.value)}>
          <option value="en">English</option>
          <option value="bn">বাংলা</option>
        </select>
      </div>
      <div className="set-row">
        <span className="small muted" role="status">{msg}</span>
        <button className="btn primary" disabled={name === me.display_name && locale === me.locale}>Save</button>
      </div>
    </form>
  )
}

function Archived({ onRestored }: { onRestored: () => void }) {
  const [items, setItems] = useState<Conversation[] | null>(null)
  const [next, setNext] = useState('')
  const [err, setErr] = useState('')
  const load = (cursor: string) => {
    api<{ items: Conversation[]; next_cursor: string }>('/v1/conversations?archived=true' + (cursor && '&cursor=' + encodeURIComponent(cursor)))
      .then((r) => {
        setItems((o) => [...(o ?? []).filter((x) => !r.items.some((y) => y.id === x.id)), ...r.items])
        setNext(r.next_cursor)
      })
      .catch(() => setErr("Couldn't load archived chats."))
  }
  useEffect(() => load(''), [])
  async function restore(c: Conversation) {
    setErr('')
    try {
      await patch(`/v1/conversations/${c.id}`, { archived: false })
      setItems((o) => o!.filter((x) => x.id !== c.id))
      onRestored()
    } catch {
      setErr("Couldn't restore that chat. Try again.")
    }
  }
  return (
    <>
      {err && <p className="error" role="alert">{err}</p>}
      {items?.length === 0 && <p className="muted">No archived chats.</p>}
      {items?.map((c) => (
        <div key={c.id} className="set-row">
          <span className="ellipsis">{c.title || 'New chat'}</span>
          <button className="btn" onClick={() => restore(c)}>Restore</button>
        </div>
      ))}
      {next && <button className="btn" onClick={() => load(next)}>Show more</button>}
    </>
  )
}
