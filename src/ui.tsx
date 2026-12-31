import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './icons'

// ── Shell context: what pages need from the frame around them ──
type ShellCtx = { sideOpen: boolean; toggleSide: () => void; newChat: () => void; toast: (text: string, undo?: () => void) => void }
export const Shell = createContext<ShellCtx | null>(null)
export function useShell() {
  const s = useContext(Shell)
  if (!s) throw new Error('Shell missing')
  return s
}

export function IconButton({ icon, label, onClick, size, className = '' }: { icon: IconName; label: string; onClick?: () => void; size?: number; className?: string }) {
  return (
    <button type="button" className={'icon-btn ' + className} aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={size} />
    </button>
  )
}

/** The bar above every page. Shows the sidebar controls whenever the sidebar is hidden. */
export function TopBar({ children }: { children?: ReactNode }) {
  const { sideOpen, toggleSide, newChat } = useShell()
  return (
    <header className="topbar">
      {!sideOpen && (
        <>
          <IconButton icon="sidebar" label="Open sidebar" onClick={toggleSide} />
          <IconButton icon="compose" label="New chat" onClick={newChat} />
        </>
      )}
      {children}
    </header>
  )
}

// ── Menu ──
export type Item =
  | { kind?: 'item'; label: ReactNode; icon?: IconName; hint?: ReactNode; checked?: boolean; danger?: boolean; disabled?: boolean; onClick: () => void }
  | { kind: 'line' }
  | { kind: 'note'; label: ReactNode }

const ITEMS = '[role^=menuitem]:not(:disabled)'

/** A button that opens a menu. Arrow keys move, Escape closes, focus returns to the button. */
export function Menu({ items, label, className = '', children, side = 'down', width = 240 }: {
  items: Item[]; label: string; className?: string; children: ReactNode; side?: 'down' | 'up'; width?: number
}) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const id = useId()

  // Placed against the window, so a scrolling list never clips it.
  useLayoutEffect(() => {
    const p = pop.current
    if (!open || !btn.current || !p) return
    const b = btn.current.getBoundingClientRect()
    const h = p.offsetHeight
    const below = b.bottom + 6
    const above = b.top - h - 6
    const fits = side === 'up' ? above <= 8 : below + h < innerHeight - 8
    p.style.left = Math.max(8, Math.min(b.left, innerWidth - p.offsetWidth - 8)) + 'px'
    p.style.top = Math.max(8, Math.min(fits ? below : above, innerHeight - h - 8)) + 'px'
    p.querySelector<HTMLElement>(ITEMS)?.focus()
  }, [open, side])

  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false)
    }
    const close = () => setOpen(false)
    addEventListener('pointerdown', out)
    addEventListener('resize', close)
    return () => {
      removeEventListener('pointerdown', out)
      removeEventListener('resize', close)
    }
  }, [open])

  function keys(e: KeyboardEvent) {
    const all = [...(pop.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])]
    const i = all.indexOf(document.activeElement as HTMLElement)
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key]
    if (to !== undefined && all.length) {
      e.preventDefault()
      all[(to + all.length) % all.length].focus()
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      setOpen(false)
      btn.current?.focus()
    }
  }

  return (
    <>
      <button ref={btn} type="button" className={className + (open ? ' open' : '')} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {children}
      </button>
      {open && createPortal(
        <div ref={pop} id={id} className="menu" role="menu" aria-label={label} style={{ width }} onKeyDown={keys}>
          {items.map((it, i) =>
            it.kind === 'line' ? <hr key={i} /> : it.kind === 'note' ? <div key={i} className="menu-note">{it.label}</div> : (
              <button key={i} type="button" role={it.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={it.checked} disabled={it.disabled}
                className={it.danger ? 'danger' : ''} onClick={() => { setOpen(false); btn.current?.focus(); it.onClick() }}>
                {it.icon && <Icon name={it.icon} size={18} />}
                <span className="menu-text">{it.label}{it.hint && <small>{it.hint}</small>}</span>
                {it.checked && <Icon name="check" size={18} />}
              </button>
            ))}
        </div>, document.body)}
    </>
  )
}

/** A native modal dialog: the browser traps focus and closes it on Escape. */
export function Modal({ label, className = '', onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog ref={ref} className={'modal ' + className} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose() }}
      onPointerDown={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="modal-in">{children}</div>
    </dialog>
  )
}
