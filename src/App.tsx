import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ApiError, api, patch, type Conversation } from './api'
import { SessionProvider, useSession } from './session'
import { Shell, TopBar } from './ui'
import Sidebar, { type ChatChange } from './Sidebar'
import Search from './Search'
import Settings from './Settings'
import { Forgot, SignIn, SignInCode, SignUp } from './pages/Auth'
import Chat from './pages/Chat'
import Wallet from './pages/Wallet'
import Plans from './pages/Plans'
import Usage from './pages/Usage'

export default function App() {
  return (
    <SessionProvider>
      <Routes>
        <Route path="/signin" element={<SignIn />} />
        <Route path="/signin/code" element={<SignInCode />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/*" element={<Protected />} />
      </Routes>
    </SessionProvider>
  )
}

function Protected() {
  const { signedIn } = useSession()
  const loc = useLocation()
  if (!signedIn) return <Navigate to="/signin" replace state={{ from: loc.pathname + loc.search }} />
  return <Frame />
}

const SIDE = 'tthoron.sidebar'
const wide = () => matchMedia('(min-width: 861px)').matches
type Page = { items: Conversation[]; next_cursor: string }

/** Adds or updates chats in the list: pinned first, then newest. */
function merge(old: Conversation[], add: Conversation[]) {
  const m = new Map(old.map((c) => [c.id, c]))
  add.forEach((c) => m.set(c.id, c))
  return [...m.values()].sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.last_message_at) - Date.parse(a.last_message_at))
}

function Frame() {
  const [convos, setConvos] = useState<Conversation[]>([])
  const [cursor, setCursor] = useState('')
  const [side, setSide] = useState(() => wide() && localStorage.getItem(SIDE) !== 'closed')
  const [search, setSearch] = useState(false)
  const [note, setNote] = useState<{ text: string; undo?: () => void } | null>(null)
  const timer = useRef(0)
  const started = useRef(false)
  const loc = useLocation()
  const nav = useNavigate()

  const load = useCallback(async () => {
    const r = await api<Page>('/v1/conversations').catch(() => null)
    if (!r) return
    setConvos((o) => merge(o, r.items))
    if (!started.current) setCursor(r.next_cursor)
    started.current = true
  }, [])
  useEffect(() => void load(), [load])
  const more = async () => {
    const r = await api<Page>('/v1/conversations?cursor=' + encodeURIComponent(cursor)).catch(() => null)
    if (!r) return toast("Couldn't load older chats. Try again.")
    setConvos((o) => merge(o, r.items))
    setCursor(r.next_cursor)
  }

  const toggleSide = useCallback(() => {
    if (wide()) localStorage.setItem(SIDE, side ? 'closed' : 'open')
    setSide(!side)
  }, [side])
  const closeOnPhone = useCallback(() => {
    if (!wide()) setSide(false)
  }, [])
  const newChat = useCallback(() => {
    closeOnPhone()
    nav('/', { state: { fresh: Date.now() } })
  }, [nav, closeOnPhone])
  const toast = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current)
    setNote({ text, undo })
    timer.current = window.setTimeout(() => setNote(null), 6000)
  }, [])
  const ctx = useMemo(() => ({ sideOpen: side, toggleSide, newChat, toast }), [side, toggleSide, newChat, toast])

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 'k') setSearch(true)
      else if (k === 'o' && e.shiftKey) newChat()
      else return
      e.preventDefault()
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [newChat])

  /** Renames, pins, archives or deletes a chat. Archive and delete leave the list and can be undone. */
  async function change(c: Conversation, body: ChatChange) {
    const url = `/v1/conversations/${c.id}`
    try {
      const r = await patch<Conversation>(url, body)
      if (!body.archived && !body.deleted) return setConvos((o) => merge(o, [r]))
      setConvos((o) => o.filter((x) => x.id !== c.id))
      if (location.pathname === '/c/' + c.id) nav('/')
      toast(body.deleted ? 'Chat deleted' : 'Chat archived. You can restore it from Settings.', async () => {
        setNote(null)
        const x = await patch<Conversation>(url, body.deleted ? { deleted: false } : { archived: false }).catch(() => null)
        if (x) setConvos((o) => merge(o, [x]))
        else toast("Couldn't undo that.")
      })
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Network error. Try again.')
    }
  }

  return (
    <Shell.Provider value={ctx}>
      <div className={'shell' + (side ? ' side-open' : '')}>
        {side && <div className="scrim" onClick={toggleSide} />}
        <Sidebar hidden={!side} convos={convos} more={cursor ? more : undefined} onSearch={() => { closeOnPhone(); setSearch(true) }} onChange={change} onGo={closeOnPhone} />
        <main className="main">
          <Routes>
            <Route path="/" element={<Chat onChanged={load} />} />
            <Route path="/c/:id" element={<Chat onChanged={load} />} />
            <Route path="/wallet" element={<><TopBar /><Wallet /></>} />
            <Route path="/plans" element={<><TopBar /><Plans /></>} />
            <Route path="/usage" element={<><TopBar /><Usage /></>} />
            <Route path="/settings" element={<Navigate to="/#settings" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      {search && <Search recent={convos} onClose={() => setSearch(false)} />}
      {loc.hash === '#settings' && <Settings onClose={() => nav(loc.pathname + loc.search, { replace: true, state: loc.state })} onRestored={load} />}
      <div className="toast-wrap" role="status">
        {note && <div className="toast">{note.text}{note.undo && <button onClick={note.undo}>Undo</button>}</div>}
      </div>
    </Shell.Provider>
  )
}
