import { useEffect, useState } from 'react'
import { Separator } from '@ui-sdk/react/separator'
import { Toggle } from '@ui-sdk/react/toggle'
import { Moon, Rss, Sun } from 'lucide-react'
import { href } from './paths'
import { notes } from './content'

function Brand() {
  return <a href={href('/')} className="brand" aria-label="Ethan Log 首页">
    Ethan <span>Log</span>
  </a>
}

function ThemeSwitch() {
  const [dark, setDark] = useState(false)
  useEffect(() => { setDark(document.documentElement.dataset.theme === 'dark') }, [])
  function change(next: boolean) {
    setDark(next)
    document.documentElement.dataset.theme = next ? 'dark' : 'light'
    try { localStorage.setItem('ethan-log-theme', next ? 'dark' : 'light') } catch { /* Storage is optional. */ }
  }
  return <Toggle pressed={dark} onPressedChange={change} className="icon-button theme-button" aria-label="深色模式" title={dark ? '切换浅色模式' : '切换深色模式'}>
    <Moon size={18} className="moon" aria-hidden="true" /><Sun size={18} className="sun" aria-hidden="true" />
  </Toggle>
}

export function Header() {
  return <header className="site-header">
    <div className="shell header-inner">
      <Brand />
      <div className="header-tools">
        <a className="rss-link icon-button" href={href('/feed.xml')} aria-label="订阅 RSS" title="订阅 RSS"><Rss size={17} /><span>RSS</span></a>
        <Separator className="tool-divider" orientation="vertical" decorative /><ThemeSwitch />
      </div>
    </div>
  </header>
}

export function Footer() {
  return <footer className="shell site-footer">
    <Brand />
    <span className="copyright">© {new Date().getFullYear()} Ethan</span>
    <div className="footer-links">
      {notes.length > 0 && <a href={href('/notes/')}>短笔记</a>}
      <a href={href('/feed.xml')}><Rss size={14} /> 订阅 RSS</a>
    </div>
  </footer>
}
