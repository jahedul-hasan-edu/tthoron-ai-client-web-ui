import { isValidElement, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api, ApiError, credits, idem, patch, post, stream, type Conversation, type Message, type Model, type SSEEvent } from '../api'
import { useSession } from '../session'
import { IconButton, Menu, TopBar, useShell } from '../ui'
import { Icon } from '../icons'

// Starter prompts drawn from the launch customer categories (00 §3). `id` is the prompt category
// (admin-managed system prompt) a chat started from the starter uses.
const STARTERS = [
  { id: 'students', cat: 'Explain a topic', text: 'Explain photosynthesis simply for a class 8 student, with a short quiz at the end.' },
  { id: 'job_seekers', cat: 'Practise for BCS', text: 'Give me 10 BCS preliminary practice questions on Bangladesh affairs with answers.' },
  { id: 'content_creators', cat: 'Write captions', text: 'Write 5 catchy Facebook captions in Bangla for a winter pitha festival post.' },
  { id: 'small_business', cat: 'Describe a product', text: 'Write a product description for handmade jamdani sarees for my online shop.' },
]

const tierLabel = { lite: 'Lite', standard: 'Standard', frontier: 'Frontier' } as const
const needs = (m: Model) => (m.tier === 'frontier' ? 'Gold' : 'Silver')

type Live = { genId: string | null; text: string; error?: string }
type Messages = { items: Message[] }
/** A branch replaces the message at index `at`, and everything after it. */
type Branch = { at: number; parent: string | null }

export default function Chat({ onChanged }: { onChanged: () => void }) {
  const { id } = useParams()
  const nav = useNavigate()
  const loc = useLocation()
  const { toast } = useShell()
  const { me, wallet, models, defaults, categories, refresh } = useSession()
  const [convId, setConvId] = useState<string | undefined>(id)
  const [loading, setLoading] = useState(!!id)
  const [msgs, setMsgs] = useState<Message[]>([])
  const [live, setLive] = useState<Live | null>(null)
  const [pendingUser, setPendingUser] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [modelId, setModelId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [error, setError] = useState<ApiError | null>(null)
  const [atEnd, setAtEnd] = useState(true)
  const created = useRef<string | null>(null)
  const view = useRef(0) // bumped when another chat opens, so a reply still streaming can't write into it
  const follow = useRef(true)
  const scroller = useRef<HTMLDivElement>(null)
  const ta = useRef<HTMLTextAreaElement>(null)

  const ent = me?.entitlements
  const allowed = (m: Model) => !!ent && ent.tiers.includes(m.tier) && ent.upstreams.includes(m.provider_id)
  const model = models.find((m) => m.id === modelId)
  const fresh = (loc.state as { fresh?: number } | null)?.fresh

  /** Reads a reply to its end, then swaps in the saved messages. */
  async function read(events: AsyncGenerator<SSEEvent>, cid: string, v: number) {
    for await (const ev of events) {
      if (v !== view.current) return
      if (ev.event === 'meta') setLive((l) => l && { ...l, genId: ev.data.generation_id })
      else if (ev.event === 'delta') setLive((l) => l && { ...l, text: ev.data.replace ? ev.data.t : l.text + ev.data.t })
      else if (ev.event === 'error') setLive((l) => l && { ...l, error: ev.data.code })
    }
    await saved(cid, v)
  }
  async function saved(cid: string, v: number) {
    const r = await api<Messages>(`/v1/conversations/${cid}/messages`)
    if (v !== view.current) return
    setMsgs(r.items)
    setLive(null)
    setPendingUser(null)
  }

  // Route changes: load a chat, or reset for a new one (but not for the one we just created).
  useEffect(() => {
    if (id && id === created.current) return
    created.current = null
    const v = ++view.current
    follow.current = true
    setConvId(id)
    setLive(null)
    setPendingUser(null)
    setError(null)
    setMsgs([])
    setAtEnd(true)
    setLoading(!!id)
    if (!id) {
      setCategoryId('')
      ta.current?.focus()
      return
    }
    Promise.all([api<Conversation>(`/v1/conversations/${id}`), api<Messages>(`/v1/conversations/${id}/messages`)])
      .then(([c, r]) => {
        if (v !== view.current) return
        setLoading(false)
        if (c.model_id) setModelId(c.model_id)
        setCategoryId(c.category_id ?? '')
        const last = r.items[r.items.length - 1]
        if (last?.status !== 'streaming' || !last.generation_id) return setMsgs(r.items)
        // The reply is still being written: pick it up where it is.
        setMsgs(r.items.slice(0, -1))
        setLive({ genId: last.generation_id, text: '' })
        read(stream(`/v1/generations/${last.generation_id}/stream`), id, v)
          .catch(() => saved(id, v))
          .catch(() => {
            if (v !== view.current) return
            setMsgs(r.items)
            setLive(null)
          })
      })
      .catch((e) => {
        if (v !== view.current) return
        toast(e instanceof ApiError && e.status === 404 ? "That chat doesn't exist." : "Couldn't open the chat. Try again.")
        nav('/', { replace: true })
      })
  }, [id, fresh, nav, toast]) // eslint-disable-line react-hooks/exhaustive-deps -- read and saved only use setters and refs

  // Default model: the backend's default text model when the plan allows it, else the first allowed one.
  useEffect(() => {
    if (!modelId && ent && models.length) {
      const def = models.find((m) => m.id === defaults.text)
      const first = def && allowed(def) ? def : models.find(allowed)
      if (first) setModelId(first.id)
    }
  }, [ent, models, modelId, defaults]) // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && follow.current) el.scrollTop = el.scrollHeight
  }, [msgs, live?.text, pendingUser])
  useLayoutEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [input])

  // Cost range from the catalog rates (00 §6.7).
  const estimate = useMemo(() => {
    if (!model || !input.trim()) return null
    const inTok = input.length / 4 + 44 + msgs.reduce((n, m) => n + m.content.length / 4 + 4, 0)
    const cost = (out: number) => inTok * model.price.in_mc_per_1k + out * model.price.out_mc_per_1k
    const hi = cost(Math.min(model.max_output, 4096))
    return { text: `About ${credits(cost(150) / 1000)}–${credits(hi / 1000)} credits`, high: !!wallet && hi / 1000 > wallet.available_mc / 4 }
  }, [model, input, msgs, wallet])

  async function send(text: string, branch?: Branch) {
    const content = text.trim()
    if (!content || live || !model) return
    const v = view.current
    const before = msgs
    setError(null)
    follow.current = true
    if (branch) setMsgs(msgs.slice(0, branch.at))
    else setInput('')
    setPendingUser(content)
    setLive({ genId: null, text: '' })
    let cid = convId
    try {
      if (!cid) {
        cid = (await post<Conversation>('/v1/conversations', { model_id: model.id, category_id: categoryId || undefined })).id
        if (v === view.current) {
          created.current = cid
          setConvId(cid)
          nav(`/c/${cid}`, { replace: true })
        }
      }
      const from = !branch ? {} : branch.parent ? { parent_id: branch.parent } : { root: true }
      await read(stream(`/v1/conversations/${cid}/messages`, { content, model_id: model.id, ...from }, { 'Idempotency-Key': idem() }), cid, v)
    } catch (e) {
      if (v === view.current) {
        setLive(null)
        setPendingUser(null)
        setMsgs(before)
        if (!branch) setInput(content)
        setError(e instanceof ApiError ? e : new ApiError(0, { title: 'Connection lost. Try again.', code: 'network' }))
      }
    } finally {
      onChanged()
      refresh().catch(() => {})
      if (v === view.current) ta.current?.focus()
    }
  }

  const stop = () => live?.genId && post(`/v1/generations/${live.genId}/cancel`).catch(() => toast("Couldn't stop the reply."))

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send(input)
    }
  }

  function pickTopic(next: string) {
    const old = categoryId
    setCategoryId(next)
    if (!convId) return
    patch(`/v1/conversations/${convId}`, { category_id: next }).catch(() => {
      setCategoryId(old)
      toast("Couldn't change the topic.")
    })
  }

  function start(s: (typeof STARTERS)[number]) {
    setInput(s.text)
    if (categories.some((c) => c.id === s.id)) setCategoryId(s.id)
    ta.current?.focus()
  }

  const topic = categories.find((c) => c.id === categoryId)
  const composer = (
    <div className="dock">
      {error && <ErrorBanner e={error} />}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input) }}>
        <textarea ref={ta} rows={1} autoFocus placeholder="Ask anything" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} aria-label="Message" />
        <div className="row">
          {categories.length > 0 && (
            <Menu label="Topic" className={'pill' + (topic ? ' on' : '')} side="up" width={220}
              items={[{ id: '', name: 'General' }, ...categories].map((c) => ({ label: c.name, checked: c.id === categoryId, onClick: () => pickTopic(c.id) }))}>
              <Icon name="topic" size={18} />{topic?.name ?? 'Topic'}
            </Menu>
          )}
          <span className={'caption estimate' + (estimate?.high ? ' high' : '')}>{estimate?.text}</span>
          {live ? (
            <button type="button" className="send" onClick={stop} disabled={!live.genId} aria-label="Stop reply" title="Stop reply"><Icon name="stop" /></button>
          ) : (
            <button className="send" disabled={!input.trim() || !model} aria-label="Send" title="Send"><Icon name="up" /></button>
          )}
        </div>
      </form>
    </div>
  )

  return (
    <>
      <TopBar>
        <Menu label="Choose a model" className="model-btn" width={320} items={models.map((m) => ({
          label: m.display_name,
          checked: m.id === modelId,
          disabled: !!live,
          hint: allowed(m) ? m.description || `${tierLabel[m.tier]} model` : `Needs the ${needs(m)} plan`,
          icon: allowed(m) ? undefined : ('lock' as const),
          onClick: () => (allowed(m) ? setModelId(m.id) : nav('/plans')),
        }))}>
          <span className="ellipsis">{model?.display_name ?? 'Model'}</span><Icon name="chevron" size={18} />
        </Menu>
      </TopBar>

      {!loading && msgs.length === 0 && !live ? (
        <div className="welcome">
          <span className="mark big" aria-hidden />
          <h1>{me?.display_name ? `Hi ${me.display_name}, what's on your mind?` : "What's on your mind?"}</h1>
          {composer}
          <div className="starters">
            {STARTERS.map((s) => <button key={s.id} className="starter" onClick={() => start(s)}>{s.cat}</button>)}
          </div>
        </div>
      ) : (
        <>
          <div className="thread" ref={scroller} onScroll={(e) => {
            const el = e.currentTarget
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
            setAtEnd(follow.current)
          }}>
            <div className="thread-in">
              {msgs.map((m, i) => {
                if (m.role === 'user') return <UserMsg key={m.id} text={m.content} onEdit={live ? undefined : (t) => send(t, { at: i, parent: m.parent_id })} />
                const asked = msgs[i - 1]
                return (
                  <AiMsg key={m.id} m={m} models={models} last={i === msgs.length - 1}
                    onRetry={live || asked?.role !== 'user' ? undefined : () => send(asked.content, { at: i - 1, parent: asked.parent_id })} />
                )
              })}
              {pendingUser !== null && <UserMsg text={pendingUser} />}
              {live && (
                <div className="msg-ai" aria-busy={!live.error}>
                  {live.text ? <Md text={live.text} /> : !live.error && <span className="thinking" role="status" aria-label="Writing a reply" />}
                  {live.error && <p className="error">The reply was interrupted.</p>}
                </div>
              )}
            </div>
          </div>
          <div className="dock-wrap">
            {!atEnd && (
              <IconButton icon="down" label="Scroll to the latest message" className="to-end" onClick={() => {
                follow.current = true
                scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
              }} />
            )}
            {composer}
            <p className="caption fine">Tthoron AI can make mistakes. Check important information.</p>
          </div>
        </>
      )}
    </>
  )
}

function CopyButton({ text, label = 'Copy' }: { text: () => string; label?: string }) {
  const [done, setDone] = useState(false)
  const { toast } = useShell()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text())
      setDone(true)
      setTimeout(() => setDone(false), 1500)
    } catch {
      toast("Couldn't copy. Select the text instead.")
    }
  }
  return <IconButton icon={done ? 'check' : 'copy'} label={done ? 'Copied' : label} size={18} onClick={copy} />
}

function Pre({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null)
  const cls = isValidElement<{ className?: string }>(children) ? children.props.className : undefined
  return (
    <div className="code">
      <div className="code-head">
        <span>{/language-(\S+)/.exec(cls ?? '')?.[1] ?? 'text'}</span>
        <CopyButton label="Copy code" text={() => ref.current?.innerText ?? ''} />
      </div>
      <pre ref={ref} tabIndex={0}>{children}</pre>
    </div>
  )
}

const MD: Components = {
  pre: ({ children }) => <Pre>{children}</Pre>,
  table: ({ children }) => <div className="table-wrap"><table>{children}</table></div>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
}
const PLUGINS = [remarkGfm]
const Md = memo(function Md({ text }: { text: string }) {
  return <Markdown remarkPlugins={PLUGINS} components={MD}>{text}</Markdown>
})

function UserMsg({ text, onEdit }: { text: string; onEdit?: (t: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  if (draft !== null) {
    const save = () => {
      if (!draft.trim() || !onEdit) return
      setDraft(null)
      onEdit(draft)
    }
    return (
      <form className="msg-edit" onSubmit={(e) => { e.preventDefault(); save() }}>
        <textarea autoFocus aria-label="Edit message" rows={Math.min(10, draft.split('\n').length + 1)} value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDraft(null)
            else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              save()
            }
          }} />
        <div className="row end">
          <button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button>
          <button className="btn primary" disabled={!draft.trim() || !onEdit}>Send</button>
        </div>
      </form>
    )
  }
  return (
    <div className="msg-user">
      <div className="bubble">{text}</div>
      <div className="msg-acts">
        <CopyButton text={() => text} />
        {onEdit && <IconButton icon="edit" label="Edit message" size={18} onClick={() => setDraft(text)} />}
      </div>
    </div>
  )
}

const STATE: Record<string, string> = { streaming: 'Still writing', cancelled: 'Stopped', interrupted: 'Stopped early', failed: 'Failed', blocked: 'Blocked' }

function AiMsg({ m, models, last, onRetry }: { m: Message; models: Model[]; last: boolean; onRetry?: () => void }) {
  const name = models.find((x) => x.id === m.model_id)?.display_name ?? m.model_id
  return (
    <div className="msg-ai">
      {m.content ? <Md text={m.content} /> : <p className="muted">No reply.</p>}
      <div className={'msg-acts' + (last ? ' show' : '')}>
        {m.content && <CopyButton text={() => m.content} />}
        {onRetry && <IconButton icon="retry" label="Regenerate reply" size={18} onClick={onRetry} />}
        <span className="caption">{[name, m.credits_mc ? `${credits(m.credits_mc)} credits` : 'Free', STATE[m.status]].filter(Boolean).join(' · ')}</span>
      </div>
    </div>
  )
}

function ErrorBanner({ e }: { e: ApiError }) {
  return (
    <div className="banner err" role="alert">
      {e.message} {e.code === 'plan.model_not_allowed' || e.code === 'plan.feature_not_included' ? <Link to="/plans">See plans</Link>
        : e.code === 'credits.insufficient' ? <Link to="/wallet">Top up from ৳5</Link> : null}
    </div>
  )
}
