import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { Dialog, DialogBackdrop, DialogClose, DialogContent } from '@ui-sdk/react/dialog'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import './image-viewer.css'

export interface LightboxImage {
  src: string
  fullSrc?: string
  alt: string
}

interface ImageLightboxProps {
  images: LightboxImage[]
  activeIndex: number | null
  onClose: () => void
  onChangeIndex: (index: number) => void
  triggerRef?: RefObject<HTMLElement | null>
}

const MIN_SCALE = 1
const MAX_SCALE = 3.5
const PAN_STEP = 80

function clampScale(value: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value * 100) / 100))
}

export function ImageLightbox({ images, activeIndex, onClose, onChangeIndex, triggerRef }: ImageLightboxProps) {
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const setStageRef = useCallback((node: HTMLDivElement | null) => {
    stageRef.current = node
    setStageEl(node)
  }, [])
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map())
  const dragOrigin = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null)
  const pinchStart = useRef<{ distance: number; scale: number } | null>(null)
  const scaleRef = useRef(1)
  const offsetRef = useRef({ x: 0, y: 0 })

  const isOpen = activeIndex !== null && activeIndex >= 0 && activeIndex < images.length
  const current = isOpen ? images[activeIndex] : null
  const hasMultiple = images.length > 1

  const getFinalFocus = useCallback(() => triggerRef?.current ?? null, [triggerRef])

  const handleOpenChange = useCallback((open: boolean) => {
    if (!open) onClose()
  }, [onClose])

  const resetTransform = useCallback(() => {
    scaleRef.current = 1
    offsetRef.current = { x: 0, y: 0 }
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setDragging(false)
    dragOrigin.current = null
    pinchStart.current = null
    pointers.current.clear()
  }, [])

  const getPanBounds = useCallback((targetScale: number) => {
    const stage = stageRef.current
    const img = imageRef.current
    if (!stage || !img || targetScale <= MIN_SCALE) {
      return { maxX: 0, maxY: 0 }
    }
    const maxX = Math.max(0, (img.offsetWidth * targetScale - stage.clientWidth) / 2)
    const maxY = Math.max(0, (img.offsetHeight * targetScale - stage.clientHeight) / 2)
    return { maxX, maxY }
  }, [])

  const clampOffset = useCallback((next: { x: number; y: number }, targetScale: number) => {
    if (targetScale <= 1.01) return { x: 0, y: 0 }
    const { maxX, maxY } = getPanBounds(targetScale)
    return {
      x: Math.min(maxX, Math.max(-maxX, Math.round(next.x))),
      y: Math.min(maxY, Math.max(-maxY, Math.round(next.y))),
    }
  }, [getPanBounds])

  const applyScale = useCallback((next: number) => {
    const clamped = clampScale(next)
    scaleRef.current = clamped
    setScale(clamped)
    const nextOffset = clampOffset(offsetRef.current, clamped)
    offsetRef.current = nextOffset
    setOffset(nextOffset)
  }, [clampOffset])

  const panBy = useCallback((dx: number, dy: number) => {
    if (scaleRef.current <= MIN_SCALE) return
    const next = clampOffset(
      { x: offsetRef.current.x + dx, y: offsetRef.current.y + dy },
      scaleRef.current,
    )
    offsetRef.current = next
    setOffset(next)
  }, [clampOffset])

  const goPrev = useCallback(() => {
    if (activeIndex === null || images.length < 2) return
    onChangeIndex((activeIndex - 1 + images.length) % images.length)
  }, [activeIndex, images.length, onChangeIndex])

  const goNext = useCallback(() => {
    if (activeIndex === null || images.length < 2) return
    onChangeIndex((activeIndex + 1) % images.length)
  }, [activeIndex, images.length, onChangeIndex])

  useEffect(() => {
    resetTransform()
  }, [activeIndex, resetTransform])

  useEffect(() => {
    if (!isOpen) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (event.key === 'ArrowLeft' && hasMultiple) {
          event.preventDefault()
          goPrev()
        } else if (event.key === 'ArrowRight' && hasMultiple) {
          event.preventDefault()
          goNext()
        } else if (event.code === 'Equal' || event.code === 'NumpadAdd') {
          event.preventDefault()
          applyScale(scaleRef.current + 0.5)
        } else if (event.code === 'Minus' || event.code === 'NumpadSubtract') {
          event.preventDefault()
          applyScale(scaleRef.current - 0.5)
        } else if (event.code === 'Digit0' || event.code === 'Numpad0') {
          event.preventDefault()
          resetTransform()
        }
        return
      }

      if (event.ctrlKey || event.metaKey) return

      if (scaleRef.current > 1) {
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          panBy(0, PAN_STEP)
        } else if (event.key === 'ArrowDown') {
          event.preventDefault()
          panBy(0, -PAN_STEP)
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault()
          panBy(PAN_STEP, 0)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          panBy(-PAN_STEP, 0)
        }
      } else if (hasMultiple) {
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          goPrev()
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          goNext()
        }
      }
    }

    function handleResize() {
      const clamped = clampOffset(offsetRef.current, scaleRef.current)
      if (clamped.x !== offsetRef.current.x || clamped.y !== offsetRef.current.y) {
        offsetRef.current = clamped
        setOffset(clamped)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleResize)
    }
  }, [isOpen, hasMultiple, goPrev, goNext, applyScale, resetTransform, panBy, clampOffset])

  useEffect(() => {
    if (!isOpen || !stageEl) return
    function handleWheel(event: WheelEvent) {
      event.preventDefault()
      const factor = event.deltaY < 0 ? 0.25 : -0.25
      applyScale(scaleRef.current + factor)
    }
    stageEl.addEventListener('wheel', handleWheel, { passive: false })
    return () => stageEl.removeEventListener('wheel', handleWheel)
  }, [isOpen, stageEl, applyScale])

  function handlePointerDown(event: React.PointerEvent<HTMLImageElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (pointers.current.size === 2) {
      const pts = Array.from(pointers.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      pinchStart.current = { distance: Math.max(dist, 1), scale: scaleRef.current }
      dragOrigin.current = null
      setDragging(false)
    } else if (scaleRef.current > 1) {
      dragOrigin.current = {
        x: event.clientX,
        y: event.clientY,
        ox: offsetRef.current.x,
        oy: offsetRef.current.y,
        moved: false,
      }
      setDragging(true)
    }
  }

  function handlePointerMove(event: React.PointerEvent<HTMLImageElement>) {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (pointers.current.size === 2 && pinchStart.current) {
      const pts = Array.from(pointers.current.values())
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      const ratio = dist / pinchStart.current.distance
      applyScale(pinchStart.current.scale * ratio)
      return
    }

    if (dragOrigin.current && scaleRef.current > 1) {
      const dx = event.clientX - dragOrigin.current.x
      const dy = event.clientY - dragOrigin.current.y
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragOrigin.current.moved = true
      const next = clampOffset(
        { x: dragOrigin.current.ox + dx, y: dragOrigin.current.oy + dy },
        scaleRef.current,
      )
      offsetRef.current = next
      setOffset(next)
    }
  }

  function handlePointerUp(event: React.PointerEvent<HTMLImageElement>) {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinchStart.current = null
    if (pointers.current.size === 0) {
      setDragging(false)
      setTimeout(() => { dragOrigin.current = null }, 0)
    }
  }

  function handleDoubleClick(event: React.MouseEvent<HTMLImageElement>) {
    event.stopPropagation()
    if (scaleRef.current > 1.05) resetTransform()
    else applyScale(2)
  }

  function handleStageClick(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) onClose()
  }

  const zoomPercent = `${Math.round(scale * 100)}%`

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange} modal={true}>
      <DialogBackdrop className="lightbox-backdrop" />
      <DialogContent
        className="lightbox-overlay"
        initialFocus="content"
        finalFocus={getFinalFocus}
        aria-label={current?.alt ? `图片查看器：${current.alt}` : '图片查看器'}
      >
        {current && (
          <>
            <div className="lightbox-topbar">
              <div className="lightbox-counter">
                {hasMultiple && activeIndex !== null ? `${activeIndex + 1} / ${images.length}` : '图片查看'}
              </div>
              <div className="lightbox-actions">
                <button
                  type="button"
                  className="lightbox-btn"
                  onClick={() => applyScale(scale - 0.5)}
                  disabled={scale <= MIN_SCALE}
                  aria-label="缩小"
                  title="缩小 (Alt + -)"
                >
                  <ZoomOut size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="lightbox-btn lightbox-zoom-label"
                  onClick={resetTransform}
                  disabled={scale === 1 && offset.x === 0 && offset.y === 0}
                  aria-label={`${zoomPercent}，重置缩放`}
                  title="重置视图 (Alt + 0)"
                >
                  <span>{zoomPercent}</span>
                  {scale > 1 && <RotateCcw size={13} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  className="lightbox-btn"
                  onClick={() => applyScale(scale + 0.5)}
                  disabled={scale >= MAX_SCALE}
                  aria-label="放大"
                  title="放大 (Alt + +)"
                >
                  <ZoomIn size={17} aria-hidden="true" />
                </button>
                <a
                  className="lightbox-btn"
                  href={current.src}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="在新标签页打开原图"
                  title="新标签页打开原图"
                >
                  <ExternalLink size={16} aria-hidden="true" />
                </a>
                <DialogClose
                  className="lightbox-btn lightbox-close"
                  aria-label="关闭图片查看器"
                  title="关闭 (ESC)"
                >
                  <X size={19} aria-hidden="true" />
                </DialogClose>
              </div>
            </div>

            <div ref={setStageRef} className="lightbox-stage" onClick={handleStageClick}>
              {hasMultiple && (
                <button
                  type="button"
                  className="lightbox-nav lightbox-prev"
                  onClick={goPrev}
                  aria-label="上一张图片"
                  title={scale > 1 ? '上一张 (Alt + ←)' : '上一张 (←)'}
                >
                  <ChevronLeft size={22} aria-hidden="true" />
                </button>
              )}

              <img
                ref={imageRef}
                src={current.fullSrc ?? current.src}
                alt={current.alt}
                className={`lightbox-image${scale > 1 ? ' is-zoomed' : ''}${dragging ? ' is-dragging' : ''}`}
                style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})` }}
                draggable={false}
                onDoubleClick={handleDoubleClick}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              />

              {hasMultiple && (
                <button
                  type="button"
                  className="lightbox-nav lightbox-next"
                  onClick={goNext}
                  aria-label="下一张图片"
                  title={scale > 1 ? '下一张 (Alt + →)' : '下一张 (→)'}
                >
                  <ChevronRight size={22} aria-hidden="true" />
                </button>
              )}

              {scale > 1 && (
                <div className="lightbox-pan-controls" role="group" aria-label="平移图片">
                  <button
                    type="button"
                    className="lightbox-btn lightbox-pan-up"
                    onClick={() => panBy(0, PAN_STEP)}
                    aria-label="向上平移"
                    title="向上平移 (↑)"
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="lightbox-btn lightbox-pan-left"
                    onClick={() => panBy(PAN_STEP, 0)}
                    aria-label="向左平移"
                    title="向左平移 (←)"
                  >
                    <ArrowLeft size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="lightbox-btn lightbox-pan-right"
                    onClick={() => panBy(-PAN_STEP, 0)}
                    aria-label="向右平移"
                    title="向右平移 (→)"
                  >
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="lightbox-btn lightbox-pan-down"
                    onClick={() => panBy(0, -PAN_STEP)}
                    aria-label="向下平移"
                    title="向下平移 (↓)"
                  >
                    <ArrowDown size={16} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div className="lightbox-bottombar">
              {current.alt && <p className="lightbox-caption">{current.alt}</p>}
              <p className="lightbox-shortcuts" aria-hidden="true">
                滚轮/双击或 Alt + +/-/0 缩放 · 放大后方向键/按钮/拖拽平移{hasMultiple ? ' · ← / →（放大时 Alt + ← / →）切换' : ''} · ESC 关闭
              </p>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
