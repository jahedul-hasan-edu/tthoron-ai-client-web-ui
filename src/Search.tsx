import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type Conversation } from './api'
import { IconButton, Modal } from './ui'
import { Icon } from './icons'

/** Finds chats by title; shows the recent ones until you type. */
export default function Search({ recent, onClose }: { recent: Conversation[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ q: string; items: Conversation[] | null } | null>(null)
  const nav = useNavigate()
  const term = q.trim()
  const ready = term.length >= 2

  useEffect(() => {
    if (!ready) return
    let live = true
    const t = setTimeout(() => {
      api<{ items: Conversation[] }>('/v1/conversations?q=' + encodeURIComponent(term))
        .then((r) => live && setFound({ q: term, items: r.items }))
        .catch(() => live && setFound({ q: term, items: null }))
    }, 200)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [term, ready])

  const current = found?.q === term
  const items = ready ? found?.items ?? [] : recent.slice(0, 12)
  const open = (c?: Conversation) => {
    if (!c) return
    onClose()
    nav('/c/' + c.id)
  }
  return (
    <Modal label="Search chats" className="search" onClose={onClose}>
      {/* The API allows 64 bytes; Bangla letters take three each. */}
      <form className="search-head" onSubmit={(e) => { e.preventDefault(); if (ready && current) open(items[0]) }}>
        <Icon name="search" />
        <input autoFocus value={q} maxLength={21} onChange={(e) => setQ(e.target.value)} placeholder="Search chats by title" aria-label="Search chats by title" />
        <IconButton icon="close" label="Close search" onClick={onClose} />
      </form>
      <div className="search-list">
        {!ready && items.length > 0 && <h2>Recent</h2>}
        {items.map((c) => <button key={c.id} className="side-row" onClick={() => open(c)}><Icon name="chat" /><span className="ellipsis">{c.title || 'New chat'}</span></button>)}
        {ready && current && found.items === null && <p className="muted">Search failed. Try again.</p>}
        {ready && current && found.items?.length === 0 && <p className="muted">No chats match “{term}”.</p>}
      </div>
    </Modal>
  )
}
