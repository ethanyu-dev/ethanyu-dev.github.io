import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@ui-sdk/react/button'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import { ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, Link2, List, X } from 'lucide-react'
import { entries, entryUrl, type Entry } from './content'
import { Markdown, type TocHeading } from './content/Markdown'
import { href, tagPath } from './paths'
import './article.css'

const publicationDate = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
})

function CopyArticleLink() {
  const [result, setResult] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timeout.current), [])

  async function copy() {
    clearTimeout(timeout.current)
    try {
      const url = new URL(window.location.href)
      url.hash = ''
      await navigator.clipboard.writeText(url.href)
      setResult('copied')
    } catch {
      setResult('failed')
    }
    timeout.current = setTimeout(() => setResult('idle'), 3500)
  }

  return (
    <div className="reader-share">
      <Button className="reader-share-button" onClick={copy} pendingAnnouncement="正在复制">
        {result === 'copied' ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
        <span>{result === 'copied' ? '已复制链接' : '复制链接'}</span>
      </Button>
      <span role="status" className={result === 'failed' ? 'reader-share-error' : 'reader-sr-only'}>
        {result === 'copied' ? '文章链接已复制' : result === 'failed' ? '请从地址栏复制链接' : ''}
      </span>
    </div>
  )
}

function ReadingProgress() {
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    let frame = 0
    function update() {
      frame = 0
      const article = document.getElementById('article-top')
      if (!article) return
      const rect = article.getBoundingClientRect()
      const total = article.offsetHeight - window.innerHeight
      if (total <= 0) {
        setProgress(0)
        return
      }
      const ratio = Math.min(1, Math.max(0, -rect.top / total))
      setProgress(ratio)
    }
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  return (
    <div className="reading-progress" aria-hidden="true">
      <div className="reading-progress-bar" style={{ transform: `scaleX(${progress})` }} />
    </div>
  )
}

function useActiveHeading(sections: TocHeading[]) {
  const [current, setCurrent] = useState('')

  useEffect(() => {
    const headings = sections.map(({ id }) => document.getElementById(id))
    let frame = 0
    function update() {
      frame = 0
      let visible = ''
      for (const heading of headings) {
        if (!heading || heading.getBoundingClientRect().top > 125) break
        visible = heading.id
      }
      setCurrent(visible)
    }
    function scheduleUpdate() {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', scheduleUpdate, { passive: true })
    window.addEventListener('resize', scheduleUpdate)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', scheduleUpdate)
      window.removeEventListener('resize', scheduleUpdate)
    }
  }, [sections])

  return current
}

function TocLinkList({
  sections,
  current,
  onNavigate,
  label = '目录',
  asLandmark = true,
}: {
  sections: TocHeading[]
  current: string
  onNavigate?: () => void
  label?: string
  asLandmark?: boolean
}) {
  const links = sections.map(({ id, title, depth }) => (
    <a
      key={id}
      href={`#${id}`}
      data-depth={depth}
      aria-current={current === id ? 'location' : undefined}
      onClick={onNavigate}
    >
      {title}
    </a>
  ))

  if (!asLandmark) {
    return <div className="reader-toc-links">{links}</div>
  }

  return (
    <nav className="reader-toc-links" aria-label={label}>
      {links}
    </nav>
  )
}

function TableOfContents({ sections, current }: { sections: TocHeading[]; current: string }) {
  const [mobileOpen, setMobileOpen] = useState<boolean | null>(null)
  const staticDetails = useRef<HTMLDetailsElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)

  useEffect(() => {
    // Preserve any native interaction while the static page was waiting for JavaScript.
    setMobileOpen(staticDetails.current?.open ?? false)
  }, [])

  useEffect(() => {
    const sidebar = sidebarRef.current
    if (!sidebar || !current) return
    const active = sidebar.querySelector<HTMLAnchorElement>(`.reader-desktop-toc a[href="#${CSS.escape(current)}"]`)
    if (!active) return
    const sRect = sidebar.getBoundingClientRect()
    const aRect = active.getBoundingClientRect()
    if (aRect.top < sRect.top + 36) {
      sidebar.scrollTop -= sRect.top + 36 - aRect.top
    } else if (aRect.bottom > sRect.bottom - 24) {
      sidebar.scrollTop += aRect.bottom - (sRect.bottom - 24)
    }
  }, [current])

  if (!sections.length) return null

  const triggerLabel = (
    <>
      <span className="reader-toc-label"><List size={16} aria-hidden="true" />目录</span>
      <ChevronDown size={16} aria-hidden="true" />
    </>
  )

  return (
    <aside className="reader-sidebar" ref={sidebarRef}>
      <div className="reader-desktop-toc">
        <h2 className="reader-toc-label">目录</h2>
        <TocLinkList sections={sections} current={current} label="目录" />
      </div>
      {mobileOpen === null ? (
        <details className="reader-mobile-toc" ref={staticDetails}>
          <summary className="reader-toc-trigger">{triggerLabel}</summary>
          <TocLinkList sections={sections} current={current} label="移动端目录" />
        </details>
      ) : (
        <Collapsible className="reader-mobile-toc" open={mobileOpen} onOpenChange={setMobileOpen}>
          <CollapsibleTrigger className="reader-toc-trigger">{triggerLabel}</CollapsibleTrigger>
          <CollapsiblePanel>
            <TocLinkList sections={sections} current={current} label="移动端目录" onNavigate={() => setMobileOpen(false)} />
          </CollapsiblePanel>
        </Collapsible>
      )}
    </aside>
  )
}

function FloatingReaderControls({ sections, current }: { sections: TocHeading[]; current: string }) {
  const [visible, setVisible] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const fabRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let frame = 0
    function update() {
      frame = 0
      setVisible(window.scrollY > 420)
    }
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
    }
  }, [])

  useEffect(() => {
    if (visible) return
    const active = document.activeElement
    if (active instanceof HTMLElement && fabRef.current?.contains(active)) {
      active.blur()
    }
  }, [visible])

  useEffect(() => {
    if (!drawerOpen) return
    const prevOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.documentElement.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [drawerOpen])

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <>
      <div
        ref={fabRef}
        className="reader-fab"
        data-visible={visible}
        inert={!visible}
        aria-hidden={!visible}
      >
        {sections.length > 0 && (
          <button
            type="button"
            className="reader-fab-btn reader-fab-toc"
            onClick={() => setDrawerOpen(true)}
            aria-label="打开目录"
            title="目录"
          >
            <List size={16} aria-hidden="true" />
            <span>目录</span>
          </button>
        )}
        <button
          type="button"
          className="reader-fab-btn reader-fab-top"
          onClick={scrollToTop}
          aria-label="回到顶部"
          title="回到顶部"
        >
          <ArrowUp size={16} aria-hidden="true" />
        </button>
      </div>

      {drawerOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="toc-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="目录"
          onClick={(event) => { if (event.target === event.currentTarget) setDrawerOpen(false) }}
        >
          <div className="toc-drawer-panel">
            <div className="toc-drawer-head">
              <span className="reader-toc-label"><List size={16} aria-hidden="true" />目录</span>
              <button
                type="button"
                className="icon-button"
                onClick={() => setDrawerOpen(false)}
                aria-label="关闭目录"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="toc-drawer-body">
              <TocLinkList sections={sections} current={current} asLandmark={false} onNavigate={() => setDrawerOpen(false)} />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

export default function Article({ entry }: { entry: Entry }) {
  const sections = entry.toc
  const current = useActiveHeading(sections)
  const indexPath = entry.kind === 'posts' ? '/#writing' : '/notes/'
  const indexLabel = entry.kind === 'posts' ? '文章' : '短笔记'
  const related = entries.filter((item) => item.kind === entry.kind && item.slug !== entry.slug).slice(0, 2)

  return (
    <>
      <ReadingProgress />
      <article className="shell reader" id="article-top">
        <a className="reader-back" href={href(indexPath)}><ArrowLeft size={15} aria-hidden="true" />返回{indexLabel}</a>
        <header className="reader-heading">
          <p className="reader-category">{entry.category || indexLabel}</p>
          <h1>{entry.title}</h1>
          <p className="reader-deck">{entry.description}</p>
          <div className="reader-byline">
            <div className="reader-author">Ethan</div>
            <div className="reader-metadata">
              <time dateTime={entry.date}>{publicationDate.format(new Date(entry.date))}</time>
              <span className="reader-time">{entry.minutes} 分钟阅读</span>
            </div>
            <CopyArticleLink />
          </div>
        </header>
        <div className={`reader-grid${sections.length ? '' : ' reader-no-toc'}`}>
          <TableOfContents sections={sections} current={current} />
          <div className="reader-content">
            {entry.demo && <p className="reader-demo">这是一篇用于展示排版与写作结构的示例内容。</p>}
            <Markdown html={entry.html} images={entry.images} />
            {entry.tags.length > 0 && (
              <nav className="reader-tags chips" aria-label="本文标签">
                {entry.tags.map((tag) => <a href={href(tagPath(tag))} key={tag}>#{tag}</a>)}
              </nav>
            )}
            {related.length > 0 && (
              <section className="reader-related">
                <h2>相关阅读</h2>
                {related.map((item) => (
                  <a key={item.slug} href={href(entryUrl(item))}>{item.title}<ArrowRight size={18} aria-hidden="true" /></a>
                ))}
              </section>
            )}
            <nav className="reader-end" aria-label="阅读导航">
              <a href={href('/archive/')}><ArrowLeft size={15} aria-hidden="true" />浏览归档</a>
              <a href="#article-top">回到顶部<ArrowUp size={15} aria-hidden="true" /></a>
            </nav>
          </div>
        </div>
      </article>
      <FloatingReaderControls sections={sections} current={current} />
    </>
  )
}
