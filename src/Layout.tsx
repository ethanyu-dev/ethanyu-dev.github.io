import { useEffect, useId, useState } from 'react'
import { Separator } from '@ui-sdk/react/separator'
import { Toggle } from '@ui-sdk/react/toggle'
import { Moon, Rss, Sun } from 'lucide-react'
import { href } from './paths'
import { notes } from './content'

function BrandMark({ size = 22 }: { size?: number }) {
  const gradId = useId()
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" className="brand-mark-stop-start" />
          <stop offset="100%" className="brand-mark-stop-end" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${gradId})`} />
      <rect x="8.5" y="7.8" width="15" height="3.6" rx="1.8" className="brand-mark-bar" />
      <rect x="8.5" y="14.2" width="10.5" height="3.6" rx="1.8" className="brand-mark-bar brand-mark-mid" />
      <rect x="8.5" y="20.6" width="15" height="3.6" rx="1.8" className="brand-mark-bar" />
    </svg>
  )
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <a href={href('/')} className="brand" aria-label="ethan.log 首页">
      <BrandMark size={compact ? 18 : 22} />
      <span className="brand-text">
        ethan<span className="brand-ext">.log</span>
      </span>
    </a>
  )
}

function ThemeSwitch() {
  const [dark, setDark] = useState(false)
  useEffect(() => { setDark(document.documentElement.dataset.theme === 'dark') }, [])
  function change(next: boolean) {
    setDark(next)
    document.documentElement.dataset.theme = next ? 'dark' : 'light'
    try { localStorage.setItem('ethan-log-theme', next ? 'dark' : 'light') } catch { /* Storage is optional. */ }
  }
  const label = dark ? '切换到浅色模式' : '切换到深色模式'
  return <Toggle pressed={dark} onPressedChange={change} className="icon-button theme-button" aria-label={label} title={label}>
    <Moon size={18} className="moon" aria-hidden="true" /><Sun size={18} className="sun" aria-hidden="true" />
  </Toggle>
}

export function Header({ currentRoute = '/' }: { currentRoute?: string }) {
  const isWriting = currentRoute === '/' || currentRoute.startsWith('/posts/')
  const isArchive = currentRoute === '/archive'
  const isNotes = currentRoute === '/notes' || currentRoute.startsWith('/notes/')

  return <header className="site-header">
    <div className="shell header-inner">
      <Brand />
      <nav className="site-nav" aria-label="主导航">
        <a href={href('/')} aria-current={isWriting ? 'page' : undefined}>文章</a>
        <a href={href('/archive/')} aria-current={isArchive ? 'page' : undefined}>归档</a>
        {notes.length > 0 && <a href={href('/notes/')} aria-current={isNotes ? 'page' : undefined}>短笔记</a>}
      </nav>
      <div className="header-tools">
        <a className="rss-link icon-button" href={href('/feed.xml')} aria-label="订阅 RSS" title="订阅 RSS"><Rss size={16} aria-hidden="true" /><span>RSS</span></a>
        <Separator className="tool-divider" orientation="vertical" decorative /><ThemeSwitch />
      </div>
    </div>
  </header>
}

export function Footer() {
  return <footer className="shell site-footer">
    <Brand compact />
    <span className="copyright">© {new Date().getFullYear()} Ethan</span>
    <div className="footer-links">
      <a href={href('/archive/')}>归档</a>
      {notes.length > 0 && <a href={href('/notes/')}>短笔记</a>}
      <a href={href('/feed.xml')}><Rss size={14} aria-hidden="true" /> 订阅 RSS</a>
    </div>
  </footer>
}
