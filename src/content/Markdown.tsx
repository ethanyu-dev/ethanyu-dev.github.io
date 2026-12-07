import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import type { Element, ElementContent } from 'hast'
import { Button } from '@ui-sdk/react/button'
import { Toggle } from '@ui-sdk/react/toggle'
import { Check, Copy, WrapText, ZoomIn } from 'lucide-react'
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { imageDimensions } from 'virtual:blog-content'
import { extractMarkdownImages, remarkHeadingIds } from './headings'
import { ImageLightbox } from './ImageViewer'
import './prose.css'

export { getTableOfContents, type TocHeading } from './headings'

const languageNames: Record<string, string> = {
  js: 'JavaScript', javascript: 'JavaScript', jsx: 'JSX',
  ts: 'TypeScript', typescript: 'TypeScript', tsx: 'TSX',
  rust: 'Rust', bash: 'Bash', shell: 'Shell', sh: 'Shell', shellscript: 'Shell',
  html: 'HTML', xml: 'XML', css: 'CSS', json: 'JSON', yaml: 'YAML', yml: 'YAML',
  md: 'Markdown', markdown: 'Markdown', py: 'Python', python: 'Python',
  text: '纯文本', txt: '纯文本',
}

function codeText(node: Element | ElementContent): string {
  if (node.type === 'text') return node.value
  return node.type === 'element' ? node.children.map(codeText).join('') : ''
}

function CodeBlock({ node, children }: { node?: Element; children?: ReactNode }) {
  const [wrapped, setWrapped] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')
  const [overflowRight, setOverflowRight] = useState(false)
  const preRef = useRef<HTMLPreElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const code = node?.children.find(
    (child): child is Element => child.type === 'element' && child.tagName === 'code',
  )
  const classes = code?.properties.className
  const languageClass = Array.isArray(classes)
    ? classes.find((name) => String(name).startsWith('language-'))
    : undefined
  const language = String(languageClass ?? '').replace(/^language-/, '')
  const label = languageNames[language] || language || '纯文本'

  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    const pre = preRef.current
    if (!pre) return
    function syncOverflow() {
      if (!pre || wrapped) {
        setOverflowRight(false)
        return
      }
      setOverflowRight(pre.scrollWidth - pre.clientWidth - pre.scrollLeft > 4)
    }
    syncOverflow()
    pre.addEventListener('scroll', syncOverflow, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncOverflow) : null
    ro?.observe(pre)
    return () => {
      pre.removeEventListener('scroll', syncOverflow)
      ro?.disconnect()
    }
  }, [wrapped])

  async function copy() {
    if (!code) return
    clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(codeText(code))
      setCopyState('copied')
      timer.current = setTimeout(() => setCopyState('idle'), 2000)
    } catch {
      setCopyState('error')
    }
  }

  return (
    <div className="code-block" data-wrapped={wrapped}>
      <div className="code-toolbar">
        <span className="code-language">{label}</span>
        <div className="code-actions">
          <Toggle pressed={wrapped} onPressedChange={setWrapped}>
            <WrapText size={14} aria-hidden="true" />换行
          </Toggle>
          <Button type="button" aria-label={`复制 ${label} 代码`} pendingAnnouncement="正在复制代码" onClick={copy}>
            {copyState === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copyState === 'copied' ? '已复制' : '复制'}
          </Button>
        </div>
      </div>
      <div className="code-pre-wrap" data-overflow-right={overflowRight}>
        <pre ref={preRef} tabIndex={0} role="region" aria-label={`${label} 代码`}>{children}</pre>
      </div>
      <span role="status" className={copyState === 'error' ? 'code-feedback' : 'prose-visually-hidden'}>
        {copyState === 'copied' ? '代码已复制' : copyState === 'error' ? '复制失败，请选择代码后手动复制。' : ''}
      </span>
    </div>
  )
}

function ScrollableTable({ children, ...props }: ComponentPropsWithoutRef<'table'>) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState({ left: false, right: false })

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    function sync() {
      if (!el) return
      const left = el.scrollLeft > 4
      const right = el.scrollWidth - el.clientWidth - el.scrollLeft > 4
      setOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
    }
    sync()
    el.addEventListener('scroll', sync, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null
    ro?.observe(el)
    if (el.firstElementChild) ro?.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', sync)
      ro?.disconnect()
    }
  }, [])

  return (
    <div className="table-wrap" data-overflow-left={overflow.left} data-overflow-right={overflow.right}>
      <div className="table-scroll" ref={scrollRef} tabIndex={overflow.left || overflow.right ? 0 : undefined}>
        <table {...props}>{children}</table>
      </div>
    </div>
  )
}

function assetUrl(input: string) {
  const url = defaultUrlTransform(input)
  return url.startsWith('/') && !url.startsWith('//')
    ? `${import.meta.env.BASE_URL.replace(/\/$/, '')}${url}`
    : url
}

function getStandaloneImage(node?: Element): Element | null {
  if (!node?.children?.length) return null
  const meaningful = node.children.filter(
    (child) => !(child.type === 'text' && child.value.trim() === ''),
  )
  if (meaningful.length === 1 && meaningful[0].type === 'element' && meaningful[0].tagName === 'img') {
    return meaningful[0]
  }
  return null
}

export const Markdown = memo(function Markdown({ body }: { body: string }) {
  const gallery = useMemo(
    () => extractMarkdownImages(body).map((img) => ({ src: assetUrl(img.rawSrc), alt: img.alt })),
    [body],
  )
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const lastTrigger = useRef<HTMLButtonElement | null>(null)

  const closeLightbox = useCallback(() => {
    setLightboxIndex(null)
    requestAnimationFrame(() => {
      lastTrigger.current?.focus({ preventScroll: true })
    })
  }, [])

  const components = useMemo<Components>(() => ({
    pre: CodeBlock,
    a: ({ node: _node, href, ...props }) => (
      <a href={href} {...(/^https?:\/\//i.test(href ?? '') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...props} />
    ),
    h2: ({ node: _node, id, children, ...props }) => (
      <h2 id={id} {...props}>
        {children}
        {id && <a className="heading-anchor" href={`#${id}`} aria-label="定位到此章节">#</a>}
      </h2>
    ),
    h3: ({ node: _node, id, children, ...props }) => (
      <h3 id={id} {...props}>
        {children}
        {id && <a className="heading-anchor" href={`#${id}`} aria-label="定位到此小节">#</a>}
      </h3>
    ),
    table: ({ node: _node, ...props }) => <ScrollableTable {...props} />,
    p: ({ node, children, ...props }) => {
      const imgNode = getStandaloneImage(node)
      if (!imgNode) return <p {...props}>{children}</p>
      const rawSrc = String(imgNode.properties?.src ?? '')
      const alt = String(imgNode.properties?.alt ?? '')
      const src = assetUrl(rawSrc)
      const dims = imageDimensions[rawSrc]
      const index = gallery.findIndex((item) => item.src === src && item.alt === alt)
      const resolvedIndex = index >= 0 ? index : gallery.findIndex((item) => item.src === src)

      return (
        <figure className="prose-figure">
          <button
            type="button"
            className="prose-figure-trigger"
            onClick={(event) => {
              if (resolvedIndex < 0) return
              lastTrigger.current = event.currentTarget
              setLightboxIndex(resolvedIndex)
            }}
            aria-label={alt ? `放大查看图片：${alt}` : '放大查看图片'}
          >
            <img
              src={src}
              alt={alt}
              width={dims?.width}
              height={dims?.height}
              loading="lazy"
              decoding="async"
            />
            <span className="prose-figure-hint" aria-hidden="true">
              <ZoomIn size={13} />
              <span>查看大图</span>
            </span>
          </button>
          {alt && <figcaption className="prose-figcaption">{alt}</figcaption>}
        </figure>
      )
    },
    img: ({ node: _node, src = '', alt = '', ...props }) => {
      const rawKey = src.startsWith(import.meta.env.BASE_URL)
        ? '/' + src.slice(import.meta.env.BASE_URL.length)
        : src
      const dims = imageDimensions[rawKey]
      return (
        <img
          src={src}
          alt={alt}
          width={dims?.width}
          height={dims?.height}
          loading="lazy"
          decoding="async"
          {...props}
        />
      )
    },
  }), [gallery])

  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkHeadingIds]}
        rehypePlugins={[[rehypeHighlight, { plainText: ['text', 'txt'] }]]}
        remarkRehypeOptions={{ footnoteLabel: '脚注', footnoteBackLabel: '返回正文' }}
        components={components}
        urlTransform={assetUrl}
      >{body}</ReactMarkdown>
      <ImageLightbox
        images={gallery}
        activeIndex={lightboxIndex}
        onClose={closeLightbox}
        onChangeIndex={setLightboxIndex}
      />
    </div>
  )
})
