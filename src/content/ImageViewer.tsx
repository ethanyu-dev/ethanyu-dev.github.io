import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, ExternalLink, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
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
}

const MIN_SCALE = 1
const MAX_SCALE = 3.5

function clampScale(value: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value * 100) / 100))
}

export function ImageLightbox({ images, activeIndex, onClose, onChangeIndex }: ImageLightboxProps) {
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map())
  const dragOrigin = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null)
  const pinchStart = useRef<{ distance: number; scale: number } | null>(null)
  const scaleRef = useRef(1)
  const offsetRef = useRef({ x: 0, y: 0 })

  const isOpen = activeIndex !== null && activeIndex >= 0 && activeIndex < images.length
  const current = isOpen ? images[activeIndex] : null
  const hasMultiple = images.length > 1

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

  const applyScale = useCallback((next: number) => {
    const clamped = clampScale(next)
    scaleRef.current = clamped
    setScale(clamped)
    if (clamped <= 1.01) {
      offsetRef.current = { x: 0, y: 0 }
      setOffset({ x: 0, y: 0 })
    }
  }, [])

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
    const prevOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    dialogRef.current?.focus({ preventScroll: true })

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'ArrowLeft' && hasMultiple) {
        event.preventDefault()
        goPrev()
      } else if (event.key === 'ArrowRight' && hasMultiple) {
        event.preventDefault()
        goNext()
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        applyScale(scaleRef.current + 0.5)
      } else if (event.key === '-') {
        event.preventDefault()
        applyScale(scaleRef.current - 0.5)
      } else if (event.key === '0') {
        event.preventDefault()
        resetTransform()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.documentElement.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, hasMultiple, onClose, goPrev, goNext, applyScale, resetTransform])

  useEffect(() => {
    const stage = stageRef.current
    if (!isOpen || !stage) return
    function handleWheel(event: WheelEvent) {
      event.preventDefault()
      const factor = event.deltaY < 0 ? 0.25 : -0.25
      applyScale(scaleRef.current + factor)
    }
    stage.addEventListener('wheel', handleWheel, { passive: false })
    return () => stage.removeEventListener('wheel', handleWheel)
  }, [isOpen, applyScale])

  if (!isOpen || !current || typeof document === 'undefined') return null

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
      const next = { x: dragOrigin.current.ox + dx, y: dragOrigin.current.oy + dy }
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

  return createPortal(
    <div
      ref={dialogRef}
      className="lightbox-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={current.alt ? `图片查看器：${current.alt}` : '图片查看器'}
      tabIndex={-1}
    >
      <div className="lightbox-topbar">
        <div className="lightbox-counter">
          {hasMultiple ? `${activeIndex + 1} / ${images.length}` : '图片查看'}
        </div>
        <div className="lightbox-actions">
          <button
            type="button"
            className="lightbox-btn"
            onClick={() => applyScale(scale - 0.5)}
            disabled={scale <= MIN_SCALE}
            aria-label="缩小"
            title="缩小 (-)"
          >
            <ZoomOut size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lightbox-btn lightbox-zoom-label"
            onClick={resetTransform}
            disabled={scale === 1 && offset.x === 0 && offset.y === 0}
            aria-label="重置缩放"
            title="重置视图 (0)"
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
            title="放大 (+)"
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
          <button
            type="button"
            className="lightbox-btn lightbox-close"
            onClick={onClose}
            aria-label="关闭图片查看器"
            title="关闭 (ESC)"
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div ref={stageRef} className="lightbox-stage" onClick={handleStageClick}>
        {hasMultiple && (
          <button
            type="button"
            className="lightbox-nav lightbox-prev"
            onClick={goPrev}
            aria-label="上一张图片"
            title="上一张 (←)"
          >
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
        )}

        <img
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
            title="下一张 (→)"
          >
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="lightbox-bottombar">
        {current.alt && <p className="lightbox-caption">{current.alt}</p>}
        <p className="lightbox-shortcuts" aria-hidden="true">
          滚轮或双击缩放 · 放大后拖拽平移{hasMultiple ? ' · ← / → 切换' : ''} · ESC 关闭
        </p>
      </div>
    </div>,
    document.body,
  )
}
