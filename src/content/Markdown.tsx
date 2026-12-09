import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { ImageLightbox, type LightboxImage } from './ImageViewer'
import './prose.css'

export type { TocHeading } from './types'

const COPY_SVG_INNER =
  '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect>' +
  '<path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>'

const CHECK_SVG_INNER = '<path d="M20 6 9 17l-5-5"></path>'

function setCopyButtonState(
  button: HTMLButtonElement,
  status: HTMLElement | null,
  state: 'idle' | 'copied' | 'error',
  langLabel: string,
) {
  const icon = button.querySelector('svg')
  const label = button.querySelector('span')
  if (state === 'copied') {
    button.setAttribute('data-copied', 'true')
    button.setAttribute('aria-label', `已复制 ${langLabel} 代码`)
    if (icon) {
      icon.setAttribute('class', 'lucide lucide-check')
      icon.innerHTML = CHECK_SVG_INNER
    }
    if (label) label.textContent = '已复制'
    if (status) {
      status.className = 'prose-visually-hidden'
      status.textContent = '代码已复制'
    }
  } else {
    button.removeAttribute('data-copied')
    button.setAttribute('aria-label', `复制 ${langLabel} 代码`)
    if (icon) {
      icon.setAttribute('class', 'lucide lucide-copy')
      icon.innerHTML = COPY_SVG_INNER
    }
    if (label) label.textContent = '复制'
    if (status) {
      status.className = state === 'error' ? 'code-feedback' : 'prose-visually-hidden'
      status.textContent = state === 'error' ? '复制失败，请选择代码后手动复制。' : ''
    }
  }
}

export const Markdown = memo(function Markdown({
  html,
  images,
}: {
  html: string
  images: LightboxImage[]
}) {
  const proseRef = useRef<HTMLDivElement>(null)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const lastTrigger = useRef<HTMLButtonElement | null>(null)

  const closeLightbox = useCallback(() => {
    setLightboxIndex(null)
    requestAnimationFrame(() => {
      lastTrigger.current?.focus({ preventScroll: true })
    })
  }, [])

  useEffect(() => {
    const prose = proseRef.current
    if (!prose) return

    const cleanups: Array<() => void> = []
    const timers = new Set<ReturnType<typeof setTimeout>>()

    const codeBlocks = prose.querySelectorAll<HTMLElement>('.code-block')
    for (const block of codeBlocks) {
      const preWrap = block.querySelector<HTMLElement>('.code-pre-wrap')
      const pre = block.querySelector<HTMLPreElement>('pre')
      const code = pre?.querySelector<HTMLElement>('code')
      const wrapBtn = block.querySelector<HTMLButtonElement>('[data-code-action="wrap"]')
      const copyBtn = block.querySelector<HTMLButtonElement>('[data-code-action="copy"]')
      const status = block.querySelector<HTMLElement>('[role="status"]')
      const langLabel = block.querySelector<HTMLElement>('.code-language > span')?.textContent?.trim() || 'TEXT'

      const syncOverflow = () => {
        if (!pre || !preWrap) return
        if (block.getAttribute('data-wrapped') === 'true') {
          preWrap.setAttribute('data-overflow-left', 'false')
          preWrap.setAttribute('data-overflow-right', 'false')
          return
        }
        const left = pre.scrollLeft > 4
        const right = pre.scrollWidth - pre.clientWidth - pre.scrollLeft > 4
        preWrap.setAttribute('data-overflow-left', String(left))
        preWrap.setAttribute('data-overflow-right', String(right))
      }

      if (pre && preWrap) {
        syncOverflow()
        pre.addEventListener('scroll', syncOverflow, { passive: true })
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncOverflow) : null
        ro?.observe(pre)
        cleanups.push(() => {
          pre.removeEventListener('scroll', syncOverflow)
          ro?.disconnect()
        })
      }

      if (wrapBtn) {
        const onWrapClick = () => {
          const nextWrapped = block.getAttribute('data-wrapped') !== 'true'
          block.setAttribute('data-wrapped', String(nextWrapped))
          wrapBtn.setAttribute('aria-pressed', String(nextWrapped))
          syncOverflow()
        }
        wrapBtn.addEventListener('click', onWrapClick)
        cleanups.push(() => wrapBtn.removeEventListener('click', onWrapClick))
      }

      if (copyBtn) {
        let timer: ReturnType<typeof setTimeout> | undefined
        const onCopyClick = async () => {
          if (!code) return
          if (timer !== undefined) {
            clearTimeout(timer)
            timers.delete(timer)
          }
          try {
            await navigator.clipboard.writeText(code.textContent ?? '')
            setCopyButtonState(copyBtn, status, 'copied', langLabel)
            timer = setTimeout(() => {
              if (timer !== undefined) timers.delete(timer)
              setCopyButtonState(copyBtn, status, 'idle', langLabel)
            }, 2000)
            timers.add(timer)
          } catch {
            setCopyButtonState(copyBtn, status, 'error', langLabel)
          }
        }
        copyBtn.addEventListener('click', onCopyClick)
        cleanups.push(() => copyBtn.removeEventListener('click', onCopyClick))
      }
    }

    const tableWraps = prose.querySelectorAll<HTMLElement>('.table-wrap')
    for (const wrap of tableWraps) {
      const scrollEl = wrap.querySelector<HTMLElement>('.table-scroll')
      if (!scrollEl) continue
      const syncTable = () => {
        const left = scrollEl.scrollLeft > 4
        const right = scrollEl.scrollWidth - scrollEl.clientWidth - scrollEl.scrollLeft > 4
        wrap.setAttribute('data-overflow-left', String(left))
        wrap.setAttribute('data-overflow-right', String(right))
        if (left || right) {
          scrollEl.setAttribute('tabindex', '0')
          scrollEl.setAttribute('role', 'region')
          scrollEl.setAttribute('aria-label', '可横向滚动的数据表格')
        } else {
          scrollEl.removeAttribute('tabindex')
          scrollEl.removeAttribute('role')
          scrollEl.removeAttribute('aria-label')
        }
      }
      syncTable()
      scrollEl.addEventListener('scroll', syncTable, { passive: true })
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncTable) : null
      ro?.observe(scrollEl)
      if (scrollEl.firstElementChild) ro?.observe(scrollEl.firstElementChild)
      cleanups.push(() => {
        scrollEl.removeEventListener('scroll', syncTable)
        ro?.disconnect()
      })
    }

    const onProseClick = (event: MouseEvent) => {
      const target = event.target as Element | null
      const trigger = target?.closest<HTMLButtonElement>('.prose-figure-trigger')
      if (!trigger || !prose.contains(trigger)) return
      const index = Number(trigger.dataset.lightboxIndex)
      if (!Number.isInteger(index) || index < 0 || index >= images.length) return
      lastTrigger.current = trigger
      setLightboxIndex(index)
    }
    prose.addEventListener('click', onProseClick)
    cleanups.push(() => prose.removeEventListener('click', onProseClick))

    return () => {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
      for (const cleanup of cleanups) cleanup()
    }
  }, [html, images.length])

  return (
    <>
      <div
        ref={proseRef}
        className="prose"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <ImageLightbox
        images={images}
        activeIndex={lightboxIndex}
        onClose={closeLightbox}
        onChangeIndex={setLightboxIndex}
      />
    </>
  )
})
