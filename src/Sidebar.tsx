import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { credits, type Conversation } from './api'
import { planName, signOut, useSession } from './session'
import { IconButton, Menu, useShell } from './ui'
import { Icon } from './icons'

export type ChatChange = { title?: string; pinned?: boolean; archived?: boolean; deleted?: boolean }
type OnChange = (c: Conversation, body: ChatChange) => void

function groups(convos: Conversation[]) {
  const today = new Date().setHours(0, 0, 0, 0)
  const day = 86400e3
  const out: { label: string; items: Conversation[] }[] = []
  for (const c of convos) {
    const t = Date.parse(c.last_message_at)
    const label = c.pinned ? 'Pinned' : t >= today ? 'Today' : t >= today - day ? 'Yesterday' : t >= today - 7 * day ? 'Previous 7 days' : 'Older'
    const g = out.find((x) => x.label === label)
    if (g) g.items.push(c)
    else out.push({ label, items: [c] })
  }
  return out
}

export default function Sidebar({ hidden, convos, more, onSearch, onChange, onGo }: {
  hidden: boolean; convos: Conversation[]; more?: () => void; onSearch: () => void; onChange: OnChange; onGo: () => void
}) {
  const { me, wallet } = useSession()
  const { toggleSide, newChat } = useShell()
  const nav = useNavigate()
  const loc = useLocation()
  const plan = me?.entitlements.plan_id
  const name = me?.display_name || me?.email || me?.phone || ''
  const go = (to: string) => {
    onGo()
    nav(to, { state: loc.state })
  }

  return (
    <aside className="side" aria-label="Chats and account" inert={hidden}>
      <div className="side-head">
        <Link to="/" className="brandmark" onClick={onGo}><span className="mark" aria-hidden />Tthoron AI</Link>
        <IconButton icon="sidebar" label="Close sidebar" onClick={toggleSide} />
      </div>
      <div className="side-top">
        <button className="side-row" onClick={newChat}><Icon name="compose" />New chat<kbd>Ctrl Shift O</kbd></button>
        <button className="side-row" onClick={onSearch}><Icon name="search" />Search chats<kbd>Ctrl K</kbd></button>
      </div>
      <nav className="convos" aria-label="Chats">
        {groups(convos).map((g) => (
          <section key={g.label}>
            <h2>{g.label}</h2>
            {g.items.map((c) => <Row key={c.id} c={c} onChange={onChange} onGo={onGo} />)}
          </section>
        ))}
        {convos.length === 0 && <p className="caption side-empty">Your chats will appear here.</p>}
        {more && <button className="side-row muted" onClick={more}>Show older chats</button>}
      </nav>
      <div className="side-foot">
        <Menu label="Account menu" className="account" side="up" width={244} items={[
          { kind: 'note', label: me?.email ?? me?.phone ?? '' },
          { label: plan === 'bronze' ? 'Upgrade plan' : 'Plans', icon: 'spark', onClick: () => go('/plans') },
          { label: 'Wallet', icon: 'wallet', hint: wallet ? `${credits(wallet.available_mc)} credits left` : undefined, onClick: () => go('/wallet') },
          { label: 'Usage', icon: 'chart', onClick: () => go('/usage') },
          { label: 'Settings', icon: 'settings', onClick: () => go(loc.pathname + loc.search + '#settings') },
          { kind: 'line' },
          { label: 'Sign out', icon: 'logout', onClick: () => void signOut().catch(() => {}) },
        ]}>
          <span className="avatar" aria-hidden>{[...name][0]?.toUpperCase()}</span>
          <span className="account-text"><b>{name || '…'}</b><small>{planName(plan)}{wallet && ` · ${credits(wallet.available_mc)} credits`}</small></span>
        </Menu>
      </div>
    </aside>
  )
}

function Row({ c, onChange, onGo }: { c: Conversation; onChange: OnChange; onGo: () => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const title = c.title || 'New chat'
  if (draft !== null) {
    const save = () => {
      const t = draft.trim()
      setDraft(null)
      if (t && t !== c.title) onChange(c, { title: t })
    }
    return (
      <input className="convo-edit" aria-label="Chat name" autoFocus maxLength={120} value={draft} onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)} onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) save()
          else if (e.key === 'Escape') setDraft(null)
        }} />
    )
  }
  return (
    <div className="convo">
      <NavLink to={`/c/${c.id}`} onClick={onGo} title={title}>{title}</NavLink>
      <Menu label={`Options for ${title}`} className="icon-btn" width={180} items={[
        { label: 'Rename', icon: 'edit', onClick: () => setDraft(title) },
        { label: c.pinned ? 'Unpin' : 'Pin', icon: 'pin', onClick: () => onChange(c, { pinned: !c.pinned }) },
        { label: 'Archive', icon: 'archive', onClick: () => onChange(c, { archived: true }) },
        { label: 'Delete', icon: 'trash', danger: true, onClick: () => onChange(c, { deleted: true }) },
      ]}>
        <Icon name="more" size={18} />
      </Menu>
    </div>
  )
}
