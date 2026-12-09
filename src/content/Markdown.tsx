import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import type { Element, ElementContent } from 'hast'
import { Check, Copy, WrapText, ZoomIn } from 'lucide-react'
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { imageManifest, type ResponsiveImageVariant } from 'virtual:blog-content'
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
  text: 'TEXT', txt: 'TEXT',
}

const languageDots: Record<string, string> = {
  ts: '#2563eb', typescript: '#2563eb', tsx: '#2563eb',
  js: '#d97706', javascript: '#d97706', jsx: '#d97706',
  json: '#0d9488', yaml: '#0d9488', yml: '#0d9488',
  rust: '#c2410c',
  bash: '#16a34a', shell: '#16a34a', sh: '#16a34a', shellscript: '#16a34a',
  html: '#7c3aed', xml: '#7c3aed', css: '#7c3aed',
  py: '#2563eb', python: '#2563eb',
}

function codeText(node: Element | ElementContent): string {
  if (node.type === 'text') return node.value
  return node.type === 'element' ? node.children.map(codeText).join('') : ''
}

function CodeBlock({ node, children }: { node?: Element; children?: ReactNode }) {
  const [wrapped, setWrapped] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')
  const [overflow, setOverflow] = useState({ left: false, right: false })
  const preRef = useRef<HTMLPreElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const code = node?.children.find(
    (child): child is Element => child.type === 'element' && child.tagName === 'code',
  )
  const classes = code?.properties.className
  const languageClass = Array.isArray(classes)
    ? classes.find((name) => String(name).startsWith('language-'))
    : undefined
  const language = String(languageClass ?? '').replace(/^language-/, '').toLowerCase()
  const label = languageNames[language] || (language ? language.toUpperCase() : 'TEXT')
  const dotColor = languageDots[language]

  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    const pre = preRef.current
    if (!pre) return
    function syncOverflow() {
      if (!pre || wrapped) {
        setOverflow((prev) => (prev.left || prev.right ? { left: false, right: false } : prev))
        return
      }
      const left = pre.scrollLeft > 4
      const right = pre.scrollWidth - pre.clientWidth - pre.scrollLeft > 4
      setOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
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

  const isCopied = copyState === 'copied'

  return (
    <div className="code-block" data-wrapped={wrapped}>
      <div className="code-toolbar">
        <span className="code-language">
          <i
            className="code-lang-dot"
            style={dotColor ? { background: dotColor } : undefined}
            aria-hidden="true"
          />
          <span>{label}</span>
        </span>
        <div className="code-actions">
          <button
            type="button"
            className="code-action-btn"
            aria-pressed={wrapped}
            onClick={() => setWrapped((prev) => !prev)}
          >
            <WrapText size={13.5} aria-hidden="true" />
            <span>换行</span>
          </button>
          <button
            type="button"
            className="code-action-btn"
            data-copied={isCopied || undefined}
            aria-label={`复制 ${label} 代码`}
            onClick={copy}
          >
            {isCopied ? <Check size={13.5} aria-hidden="true" /> : <Copy size={13.5} aria-hidden="true" />}
            <span>{isCopied ? '已复制' : '复制'}</span>
          </button>
        </div>
      </div>
      <div
        className="code-pre-wrap"
        data-overflow-left={overflow.left}
        data-overflow-right={overflow.right}
      >
        <pre ref={preRef} tabIndex={0} role="region" aria-label={`${label} 代码`}>{children}</pre>
      </div>
      <span role="status" className={copyState === 'error' ? 'code-feedback' : 'prose-visually-hidden'}>
        {isCopied ? '代码已复制' : copyState === 'error' ? '复制失败，请选择代码后手动复制。' : ''}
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

const IMAGE_SIZES = '(max-width: 860px) 100vw, 720px'

function assetUrl(input: string) {
  const url = defaultUrlTransform(input)
  return url.startsWith('/') && !url.startsWith('//')
    ? `${import.meta.env.BASE_URL.replace(/\/$/, '')}${url}`
    : url
}

function stripBaseUrl(input: string) {
  const base = import.meta.env.BASE_URL
  if (base !== '/' && input.startsWith(base)) {
    return '/' + input.slice(base.length)
  }
  return input
}

function formatSrcSet(variants: ResponsiveImageVariant[]) {
  return variants.map((variant) => `${assetUrl(variant.src)} ${variant.width}w`).join(', ')
}

function ResponsiveImage({
  rawSrc,
  src,
  alt,
  imgProps,
}: {
  rawSrc: string
  src: string
  alt: string
  imgProps?: ComponentPropsWithoutRef<'img'>
}) {
  const manifest = imageManifest[rawSrc]
  const fallbackSrc = manifest ? assetUrl(manifest.src) : src
  const hasVariants = Boolean(manifest && (manifest.avif.length > 0 || manifest.webp.length > 0))
  const img = (
    <img
      src={fallbackSrc}
      alt={alt}
      width={manifest?.width}
      height={manifest?.height}
      loading="lazy"
      decoding="async"
      {...imgProps}
    />
  )

  if (!hasVariants || !manifest) return img

  return (
    <picture>
      {manifest.avif.length > 0 && (
        <source type="image/avif" srcSet={formatSrcSet(manifest.avif)} sizes={IMAGE_SIZES} />
      )}
      {manifest.webp.length > 0 && (
        <source type="image/webp" srcSet={formatSrcSet(manifest.webp)} sizes={IMAGE_SIZES} />
      )}
      {img}
    </picture>
  )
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
    () => extractMarkdownImages(body).map((img) => {
      const manifest = imageManifest[img.rawSrc]
      const src = assetUrl(img.rawSrc)
      return {
        src,
        fullSrc: manifest ? assetUrl(manifest.fullSrc) : src,
        alt: img.alt,
      }
    }),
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
      const propSrc = String(imgNode.properties?.src ?? '')
      const rawSrc = stripBaseUrl(propSrc)
      const alt = String(imgNode.properties?.alt ?? '')
      const src = assetUrl(rawSrc)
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
            <ResponsiveImage rawSrc={rawSrc} src={src} alt={alt} />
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
      const rawKey = stripBaseUrl(src)
      return <ResponsiveImage rawSrc={rawKey} src={src} alt={alt} imgProps={props} />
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
