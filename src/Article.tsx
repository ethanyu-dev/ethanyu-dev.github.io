import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import { ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, Link2, List } from 'lucide-react'
import { entries, entryUrl, type Entry } from './content'
import { getTableOfContents, Markdown } from './content/Markdown'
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
        {result === 'copied' ? <Check size={15} /> : <Link2 size={15} />}
        <span>{result === 'copied' ? '已复制链接' : '复制链接'}</span>
      </Button>
      <span role="status" className={result === 'failed' ? 'reader-share-error' : 'reader-sr-only'}>
        {result === 'copied' ? '文章链接已复制' : result === 'failed' ? '请从地址栏复制链接' : ''}
      </span>
    </div>
  )
}

function TableOfContents({ sections }: { sections: ReturnType<typeof getTableOfContents> }) {
  const [current, setCurrent] = useState('')
  const [mobileOpen, setMobileOpen] = useState<boolean | null>(null)
  const staticDetails = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    // Preserve any native interaction while the static page was waiting for JavaScript.
    setMobileOpen(staticDetails.current?.open ?? false)
  }, [])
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

  if (!sections.length) return null

  function links(mobile = false) {
    return (
      <nav className="reader-toc-links" aria-label="文章目录">
        {sections.map(({ id, title }) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={current === id ? 'location' : undefined}
            onClick={mobile ? () => setMobileOpen(false) : undefined}
          >
            {title}
          </a>
        ))}
      </nav>
    )
  }

  const triggerLabel = (
    <>
      <span className="reader-toc-label"><List size={16} aria-hidden="true" />文章目录</span>
      <ChevronDown size={16} aria-hidden="true" />
    </>
  )

  return (
    <aside className="reader-sidebar">
      <div className="reader-desktop-toc">
        <h2 className="reader-toc-label">文章目录</h2>
        {links()}
      </div>
      {mobileOpen === null ? (
        <details className="reader-mobile-toc" ref={staticDetails}>
          <summary className="reader-toc-trigger">{triggerLabel}</summary>
          {links()}
        </details>
      ) : (
        <Collapsible className="reader-mobile-toc" open={mobileOpen} onOpenChange={setMobileOpen}>
          <CollapsibleTrigger className="reader-toc-trigger">{triggerLabel}</CollapsibleTrigger>
          <CollapsiblePanel keepMounted>{links(true)}</CollapsiblePanel>
        </Collapsible>
      )}
    </aside>
  )
}

export default function Article({ entry }: { entry: Entry }) {
  const sections = useMemo(() => getTableOfContents(entry.body), [entry.body])
  const indexPath = entry.kind === 'posts' ? '/#writing' : '/notes/'
  const indexLabel = entry.kind === 'posts' ? '文章' : '短笔记'
  const related = entries.filter((item) => item.kind === entry.kind && item.slug !== entry.slug).slice(0, 2)

  return (
    <article className="shell reader" id="article-top">
      <a className="reader-back" href={href(indexPath)}><ArrowLeft size={15} />返回{indexLabel}</a>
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
        <TableOfContents sections={sections} />
        <div className="reader-content">
          {entry.demo && <p className="reader-demo">这是一篇用于展示排版与写作结构的示例内容。</p>}
          <Markdown body={entry.body} />
          {entry.tags.length > 0 && (
            <nav className="reader-tags chips" aria-label="本文标签">
              {entry.tags.map((tag) => <a href={href(tagPath(tag))} key={tag}>#{tag}</a>)}
            </nav>
          )}
          {related.length > 0 && (
            <section className="reader-related">
              <h2>相关阅读</h2>
              {related.map((item) => (
                <a key={item.slug} href={href(entryUrl(item))}>{item.title}<ArrowRight size={18} /></a>
              ))}
            </section>
          )}
          <nav className="reader-end" aria-label="阅读导航">
            <a href={href('/archive/')}><ArrowLeft size={15} />浏览归档</a>
            <a href="#article-top">回到顶部<ArrowUp size={15} /></a>
          </nav>
        </div>
      </div>
    </article>
  )
}
