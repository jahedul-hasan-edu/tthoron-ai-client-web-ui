// The app's own line icons, on a 24 grid.
const P = {
  sidebar: 'M4 5h16v14H4zM9.5 5v14',
  compose: 'M12 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6M10 14l.6-2.6L18 4l2 2-7.400 7.400z',
  search: 'M11 4.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M16 16l4 4',
  more: 'M5.500 12h.01M12 12h.01M18.500 12h.01',
  chevron: 'M7 10l5 5 5-5',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  stop: 'M8 8h8v8H8z',
  copy: 'M9 9h10v10H9zM15 9V5H5v10h4',
  retry: 'M19 12a7 7 0 1 1-2.200-5.100M19 4v4h-4',
  edit: 'M5 19l.8-3.800L16 5l3 3L8.800 18.200z',
  pin: 'M9 4h6l-.8 6 2.800 3H7l2.800-3zM12 13v7',
  archive: 'M4 5h16v4H4zM5.500 9v10h13V9M10 13h4',
  trash: 'M5 7h14M9 7V4.500h6V7M7 7l.8 12.500h8.400L17 7',
  wallet: 'M4 7h15v12H4zM4 7l11-3v3M15 13h.01',
  spark: 'M12 4c.4 5 2.600 7.600 8 8-5.400.4-7.600 3-8 8-.4-5-2.600-7.600-8-8 5.400-.4 7.600-3 8-8z',
  chart: 'M5 19V11M12 19V5M19 19v-6',
  settings: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4',
  logout: 'M14 5H6v14h8M11 12h9M17 9l3 3-3 3',
  close: 'M6 6l12 12M18 6L6 18',
  lock: 'M6 11h12v8H6zM9 11V8a3 3 0 0 1 6 0v3',
  topic: 'M4 6h16M7 12h10M10 18h4',
  chat: 'M5 5h14v11h-8l-4 3.500V16H5z',
} as const

export type IconName = keyof typeof P

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'stop' ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth={name === 'more' ? 2.6 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={P[name]} />
    </svg>
  )
}
