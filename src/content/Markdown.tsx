import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Element, ElementContent } from 'hast'
import { Button } from '@ui-sdk/react/button'
import { Toggle } from '@ui-sdk/react/toggle'
import { Check, Copy, WrapText } from 'lucide-react'
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { remarkHeadingIds } from './headings'
import './prose.css'

export { getTableOfContents } from './headings'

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
      <pre tabIndex={0} role="region" aria-label={`${label} 代码`}>{children}</pre>
      <span role="status" className={copyState === 'error' ? 'code-feedback' : 'prose-visually-hidden'}>
        {copyState === 'copied' ? '代码已复制' : copyState === 'error' ? '复制失败，请选择代码后手动复制。' : ''}
      </span>
    </div>
  )
}

const components: Components = {
  pre: CodeBlock,
  a: ({ node: _node, href, ...props }) => (
    <a href={href} {...(/^https?:\/\//i.test(href ?? '') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...props} />
  ),
  table: ({ node: _node, ...props }) => <div className="table-scroll"><table {...props} /></div>,
  img: ({ node: _node, alt = '', ...props }) => <img loading="lazy" decoding="async" alt={alt} {...props} />,
}

function assetUrl(input: string) {
  const url = defaultUrlTransform(input)
  return url.startsWith('/') && !url.startsWith('//')
    ? `${import.meta.env.BASE_URL.replace(/\/$/, '')}${url}`
    : url
}

export const Markdown = memo(function Markdown({ body }: { body: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkHeadingIds]}
        rehypePlugins={[[rehypeHighlight, { plainText: ['text', 'txt'] }]]}
        remarkRehypeOptions={{ footnoteLabel: '脚注', footnoteBackLabel: '返回正文' }}
        components={components}
        urlTransform={assetUrl}
      >{body}</ReactMarkdown>
    </div>
  )
})
