/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Lock, LockOpen, Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { outputTitle } from '../dims'
import { useJobResultBlob } from '../useJobResult'
import { viewerHeaderBtn } from './viewerHeaderBtn'
import { ViewerHeader, ViewerHeaderDivider } from './ViewerHeader'
import { useDialogFocus } from './useDialogFocus'
import type { OutputItem, ViewerProps } from '../types'
import { CompareSideBadge } from '@/features/executions/components/CompareSideBadge'
import { useHoldPan } from '@/hooks/useHoldPan'
import { cn } from '@/lib/utils'

const MIN_SCALE = 0.05
const MAX_SCALE = 32
const ZOOM_STEP = 1.2
const MIN_MARQUEE_PX = 12
// Zoom per wheel px; pinch sends much smaller deltas.
const WHEEL_ZOOM_RATE = 0.002
const PINCH_ZOOM_RATE = 0.01
// Caps zoom per wheel event.
const MAX_WHEEL_DELTA = 100
// Screen px per source px before rendering turns pixelated.
const PIXELATED_FROM = 2
// Gap kept around a fitted image.
const FIT_MARGIN_PX = 24
// Pointer travel that turns a press into a pan.
const CLICK_SLOP_PX = 3
// Share of the stage one arrow key moves the swipe divider.
const SWIPE_KEY_STEP = 0.02

const LAYER_CLASS = 'pointer-events-none absolute inset-0 overflow-hidden'

interface Point {
  x: number
  y: number
}

interface Size {
  width: number
  height: number
}

/** Area one image is centred in; `left` and `top` in client coordinates. */
interface Pane extends Size {
  left: number
  top: number
}

interface Marquee {
  start: Point
  end: Point
  /** Pane the drag started in; `left` relative to the stage. */
  pane: Size & { left: number }
}

/** `scale` is screen px per image px; `offset` moves the image center. */
interface View {
  scale: number
  offset: Point
}

interface Shown {
  url: string
  size: Size
  /** Output and type the image belongs to. */
  frame: string
}

interface Drag {
  /** Pointer position minus the offset at the press. */
  x: number
  y: number
  from: Point
  onImage: boolean
  moved: boolean
}

export default function ImageViewer({
  item,
  adapter,
  onClose,
  onPrev,
  onNext,
  navIndex,
  footer,
  compare,
}: ViewerProps) {
  const { t } = useTranslation('executions')
  const [view, setView] = useState<View>({ scale: 1, offset: { x: 0, y: 0 } })
  const [marquee, setMarquee] = useState<Marquee | null>(null)
  const [dragging, setDragging] = useState(false)
  // Keep the zoomed region when stepping, like a flip-book.
  const [keepView, setKeepView] = useState(true)
  // Swipe divider as a share of the stage width.
  const [swipe, setSwipe] = useState(0.5)
  // Flicker shows side B.
  const [flipped, setFlipped] = useState(false)
  const dragRef = useRef<Drag | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const sizeRef = useRef<Size | null>(null)
  const keepViewRef = useRef(keepView)
  keepViewRef.current = keepView
  const { scale, offset } = view

  const active = compare?.active
  const mode = active?.mode ?? null
  const other = active?.item ?? null
  const split = mode === 'side'
  const splitRef = useRef(split)
  const modeRef = useRef(mode)
  modeRef.current = mode

  /** Pane under `clientX`: half the stage per side when side by side. */
  const paneAt = useCallback((clientX?: number): Pane | null => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) return null
    const { left, top, width, height } = rect
    if (!splitRef.current) return { left, top, width, height }
    const half = width / 2
    const right = clientX !== undefined && clientX >= left + half
    return { left: left + (right ? half : 0), top, width: half, height }
  }, [])

  // SVG needs an explicit mime tag — `<img>` strict-checks it where it
  // sniffs raster. For raster, trust item.mimeType when the adapter
  // advertises it, else fall back to the adapter's primary mime.
  const renderMime =
    adapter.id === 'image-vector'
      ? 'image/svg+xml'
      : adapter.mimeTypes.includes(item.mimeType)
        ? item.mimeType
        : (adapter.mimeTypes[0] ?? 'image/png')

  // Shared cache — the grid thumbnail for this same output reuses this blob.
  const ownQuery = useJobResultBlob(item.jobId, item.taskId, true, item.attempt)

  const otherQuery = useJobResultBlob(
    (other ?? item).jobId,
    (other ?? item).taskId,
    other !== null,
    (other ?? item).attempt,
  )
  // Both sides step together: each keeps its image until the other one is here.
  const sideA = useDecodedImage({
    item,
    query: ownQuery,
    mime: renderMime,
    isHeld: other !== null && otherQuery.isPending,
    resetKey: '',
    onSwap: (prev, size) => {
      sizeRef.current = size
      setView((v) =>
        keepViewRef.current && prev
          ? carryView(v, paneAt(), prev, size)
          : fitView(paneAt(), size),
      )
      setMarquee(null)
    },
  })
  // Another run or attempt starts empty.
  const sideB = useDecodedImage({
    item: other,
    query: otherQuery,
    mime: other?.mimeType.startsWith('image/') ? other.mimeType : renderMime,
    isHeld: ownQuery.isPending,
    resetKey: other ? `${other.jobId}:${other.attempt}` : '',
  })
  const a = sideA.shown
  const b = sideB.shown

  // A fitted image follows its pane as the stage splits or joins.
  useLayoutEffect(() => {
    if (splitRef.current === split) return
    const before = fitView(paneAt(), sizeRef.current)
    splitRef.current = split
    setView((v) =>
      isSameView(v, before) ? fitView(paneAt(), sizeRef.current) : v,
    )
  }, [split, paneAt])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') return onClose()
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const center = { x: 0, y: 0 }
      switch (e.key) {
        case '+':
        case '=':
          return setView((v) => zoomAt(v, ZOOM_STEP, center))
        case '-':
          return setView((v) => zoomAt(v, 1 / ZOOM_STEP, center))
        case '0':
          return setView(fitView(paneAt(), sizeRef.current))
        case '1':
          return setView((v) => zoomAt(v, 1 / v.scale, center))
        case 'l':
        case 'L':
          return setKeepView((k) => !k)
        case 'f':
        case 'F':
          if (modeRef.current === 'flicker') setFlipped((f) => !f)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose, paneAt])

  const pan = useCallback(
    (dx: number, dy: number) =>
      setView((v) => ({
        ...v,
        offset: { x: v.offset.x - dx, y: v.offset.y - dy },
      })),
    [],
  )
  useHoldPan(pan, { arrows: false })

  /** Pointer position relative to the centre of the pane under it. */
  const anchorAt = useCallback(
    (e: { clientX: number; clientY: number }): Point => {
      const pane = paneAt(e.clientX)
      if (!pane) return { x: 0, y: 0 }
      return {
        x: e.clientX - pane.left - pane.width / 2,
        y: e.clientY - pane.top - pane.height / 2,
      }
    },
    [paneAt],
  )

  // Native listener: React's onWheel is passive.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    function onWheel(e: WheelEvent) {
      e.preventDefault()
      const rate = e.ctrlKey ? PINCH_ZOOM_RATE : WHEEL_ZOOM_RATE
      const delta = clamp(wheelPixels(e), -MAX_WHEEL_DELTA, MAX_WHEEL_DELTA)
      const anchor = anchorAt(e)
      setView((v) => zoomAt(v, Math.exp(-delta * rate), anchor))
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [anchorAt])

  const stageLocal = (e: { clientX: number; clientY: number }): Point => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      // Shift starts a marquee zoom; otherwise begin pan.
      if (e.shiftKey) {
        const pane = paneAt(e.clientX)
        if (!pane) return
        const p = stageLocal(e)
        setMarquee({
          start: p,
          end: p,
          pane: { ...pane, left: pane.left - (e.clientX - p.x) },
        })
        return
      }
      dragRef.current = {
        x: e.clientX - offset.x,
        y: e.clientY - offset.y,
        from: offset,
        onImage: e.target instanceof HTMLImageElement,
        moved: false,
      }
      setDragging(true)
    },
    [offset, paneAt],
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (marquee) {
        setMarquee({ ...marquee, end: stageLocal(e) })
        return
      }
      const drag = dragRef.current
      if (!drag) return
      const next = { x: e.clientX - drag.x, y: e.clientY - drag.y }
      drag.moved ||=
        Math.abs(next.x - drag.from.x) + Math.abs(next.y - drag.from.y) >
        CLICK_SLOP_PX
      setView((v) => ({ ...v, offset: next }))
    },
    [marquee],
  )

  const finalizeMarquee = useCallback(() => {
    if (!marquee) return
    const { pane } = marquee
    const x1 = Math.min(marquee.start.x, marquee.end.x)
    const y1 = Math.min(marquee.start.y, marquee.end.y)
    const x2 = Math.max(marquee.start.x, marquee.end.x)
    const y2 = Math.max(marquee.start.y, marquee.end.y)
    const rw = x2 - x1
    const rh = y2 - y1

    // Treat tiny rects as a click — discard.
    if (rw < MIN_MARQUEE_PX || rh < MIN_MARQUEE_PX) {
      setMarquee(null)
      return
    }

    // Pane center in stage coords.
    const vcx = pane.left + pane.width / 2
    const vcy = pane.height / 2
    // Marquee center in stage coords.
    const mcx = (x1 + x2) / 2
    const mcy = (y1 + y2) / 2

    // Pick the limiting axis so the whole rect fits.
    const factor = Math.min(pane.width / rw, pane.height / rh)
    const nextScale = clamp(scale * factor, MIN_SCALE, MAX_SCALE)
    const ratio = nextScale / scale

    // The image is positioned at the pane center plus `offset`, scaled.
    // Solve for the new offset that puts the marquee center at pane center.
    setView({
      scale: nextScale,
      offset: {
        x: ratio * (offset.x + (vcx - mcx)),
        y: ratio * (offset.y + (vcy - mcy)),
      },
    })
    setMarquee(null)
  }, [marquee, offset, scale])

  /** Ends a marquee or a pan; `released` is a real button release. */
  const endPress = useCallback(
    (released: boolean) => {
      if (marquee) {
        finalizeMarquee()
        return
      }
      const drag = dragRef.current
      // A click on the plot flips the flicker.
      if (
        released &&
        drag?.onImage &&
        !drag.moved &&
        modeRef.current === 'flicker'
      ) {
        setFlipped((f) => !f)
      }
      dragRef.current = null
      setDragging(false)
    },
    [marquee, finalizeMarquee],
  )

  const reset = useCallback(
    () => setView(fitView(paneAt(), sizeRef.current)),
    [paneAt],
  )
  // Double-click: 2x at the cursor when fitted, else fit.
  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      const fitted = fitView(paneAt(), sizeRef.current)
      const anchor = anchorAt(e)
      setView((v) =>
        Math.abs(v.scale - fitted.scale) < 1e-3 ? zoomAt(v, 2, anchor) : fitted,
      )
    },
    [paneAt, anchorAt],
  )
  // Buttons zoom about the pane center.
  const zoomIn = useCallback(
    () => setView((v) => zoomAt(v, ZOOM_STEP, { x: 0, y: 0 })),
    [],
  )
  const zoomOut = useCallback(
    () => setView((v) => zoomAt(v, 1 / ZOOM_STEP, { x: 0, y: 0 })),
    [],
  )

  const moveSwipe = (e: React.PointerEvent) => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    setSwipe(clamp((e.clientX - rect.left) / rect.width, 0, 1))
  }

  const marqueeRect = marquee
    ? {
        left: Math.min(marquee.start.x, marquee.end.x),
        top: Math.min(marquee.start.y, marquee.end.y),
        width: Math.abs(marquee.end.x - marquee.start.x),
        height: Math.abs(marquee.end.y - marquee.start.y),
      }
    : null

  const showB = mode === 'flicker' && flipped
  const title = outputTitle(item)
  const plot = (
    { shown, isStale }: { shown: Shown; isStale: boolean },
    alt: string,
    width: number,
  ) => (
    <img
      src={shown.url}
      alt={alt}
      aria-busy={isStale}
      draggable={false}
      onClick={(e) => e.stopPropagation()}
      width={width}
      height={(width * shown.size.height) / shown.size.width}
      className={cn(
        'pointer-events-auto absolute top-1/2 left-1/2 max-w-none origin-center select-none',
        // Quick steps pass without a flash.
        isStale && 'opacity-30 transition-opacity delay-300',
      )}
      style={{
        transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
        imageRendering: scale >= PIXELATED_FROM ? 'pixelated' : 'auto',
        cursor: marquee ? 'crosshair' : dragging ? 'grabbing' : 'grab',
      }}
    />
  )

  const dialogRef = useDialogFocus<HTMLDivElement>()
  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-output-viewer
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-black/85 outline-none"
      onClick={(e) => {
        // Close on direct backdrop clicks; children stop propagation.
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <ViewerHeader
        title={active ? item.blockName : title}
        comparison={active && { keysMove: active.keysMove }}
        item={item}
        adapter={adapter}
        onClose={onClose}
        onPrev={onPrev}
        onNext={onNext}
        navIndex={navIndex}
      >
        {compare?.control && (
          <>
            {compare.control}
            <ViewerHeaderDivider />
          </>
        )}
        <button
          type="button"
          aria-label={t('outputs.viewer.zoomOut')}
          className={viewerHeaderBtn}
          onClick={zoomOut}
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="min-w-12 text-center font-mono text-sm tabular-nums max-sm:hidden">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          aria-label={t('outputs.viewer.zoomIn')}
          className={viewerHeaderBtn}
          onClick={zoomIn}
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t('outputs.viewer.resetZoom')}
          className={viewerHeaderBtn}
          onClick={reset}
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t('outputs.viewer.keepView')}
          aria-pressed={keepView}
          title={t('outputs.viewer.keepView')}
          className={cn(viewerHeaderBtn, keepView && 'bg-white/15')}
          onClick={() => setKeepView((k) => !k)}
        >
          {keepView ? (
            <Lock className="h-4 w-4" />
          ) : (
            <LockOpen className="h-4 w-4" />
          )}
        </button>
      </ViewerHeader>
      {active?.bar && (
        <div onClick={(e) => e.stopPropagation()}>{active.bar}</div>
      )}

      <div
        ref={stageRef}
        className="relative flex-1 overflow-hidden"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={() => endPress(true)}
        onMouseLeave={() => endPress(false)}
        onDoubleClick={handleDoubleClick}
      >
        <div
          className={cn(
            LAYER_CLASS,
            split && 'right-1/2',
            showB && 'invisible',
          )}
          style={
            mode === 'swipe'
              ? { clipPath: `inset(0 ${(1 - swipe) * 100}% 0 0)` }
              : undefined
          }
        >
          {a &&
            !sideA.hasFailed &&
            plot(
              { shown: a, isStale: sideA.isLoading },
              active ? `${active.names.a} · ${title}` : title,
              a.size.width,
            )}
          <PaneMessage
            isLoading={sideA.isLoading}
            text={sideA.hasFailed ? t('outputs.viewer.imageFailed') : undefined}
            action={{
              label: t('outputs.viewer.retry'),
              run: () => void ownQuery.refetch(),
            }}
            style={
              mode === 'swipe'
                ? { paddingRight: `${(1 - swipe) * 100}%` }
                : undefined
            }
          />
        </div>

        {active && (
          <div
            className={cn(
              LAYER_CLASS,
              split && 'left-1/2 border-l border-white/15',
              mode === 'flicker' && !flipped && 'invisible',
            )}
            style={
              mode === 'swipe'
                ? { clipPath: `inset(0 0 0 ${swipe * 100}%)` }
                : undefined
            }
          >
            {b &&
              !sideB.hasFailed &&
              plot(
                { shown: b, isStale: sideB.isLoading },
                `${active.names.b} · ${outputTitle(other ?? item)}`,
                // Drawn as wide as A, so both sides line up.
                (a ?? b).size.width,
              )}
            <PaneMessage
              isLoading={sideB.isLoading}
              text={
                sideB.hasFailed ? t('outputs.viewer.imageFailed') : active.note
              }
              action={
                sideB.hasFailed
                  ? {
                      label: t('outputs.viewer.retry'),
                      run: () => void otherQuery.refetch(),
                    }
                  : undefined
              }
              style={
                mode === 'swipe'
                  ? { paddingLeft: `${swipe * 100}%` }
                  : undefined
              }
            />
          </div>
        )}

        {mode === 'flicker' && (
          <CompareSideBadge
            side={flipped ? 'b' : 'a'}
            className="pointer-events-none absolute top-3 left-3"
          />
        )}

        {mode === 'swipe' && (
          <div
            role="slider"
            tabIndex={0}
            aria-label={t('outputs.compare.divider')}
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(swipe * 100)}
            className="group absolute inset-y-0 flex w-5 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center outline-none"
            style={{ left: `${swipe * 100}%` }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              moveSwipe(e)
            }}
            onPointerMove={moveSwipe}
            // Keeps the press from panning, closing or zooming.
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.metaKey || e.ctrlKey || e.altKey) return
              const next = swipeAfterKey(e.key, swipe)
              if (next === null) return
              // These keys step outputs elsewhere in the viewer.
              e.stopPropagation()
              e.preventDefault()
              setSwipe(next)
            }}
          >
            <span className="h-full w-0.5 bg-white/80" />
            <span className="absolute h-10 w-1.5 rounded-full bg-white group-focus-visible:ring-2 group-focus-visible:ring-white/60 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-black" />
          </div>
        )}

        {marqueeRect && (
          <div
            className="pointer-events-none absolute border-2 border-dashed border-white/90 bg-white/10"
            style={{
              left: marqueeRect.left,
              top: marqueeRect.top,
              width: marqueeRect.width,
              height: marqueeRect.height,
            }}
          />
        )}

        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-black/40 px-2 py-1 text-sm text-white/70">
          {mode === 'flicker'
            ? t('outputs.compare.flickerHint')
            : t('outputs.viewer.zoomHint')}
        </div>
      </div>

      {footer}
    </div>
  )
}

/** Place of the swipe divider after a key press; null for other keys. */
function swipeAfterKey(key: string, swipe: number): number | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clamp(swipe - SWIPE_KEY_STEP, 0, 1)
    case 'ArrowRight':
    case 'ArrowUp':
      return clamp(swipe + SWIPE_KEY_STEP, 0, 1)
    case 'Home':
      return 0
    case 'End':
      return 1
    default:
      return null
  }
}

/** What a side says while its image is not there. */
function PaneMessage({
  isLoading,
  text,
  action,
  style,
}: {
  isLoading: boolean
  text: string | undefined
  action: { label: string; run: () => void } | undefined
  style: React.CSSProperties | undefined
}) {
  const { t } = useTranslation('executions')
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-sm text-white/60"
      style={style}
    >
      {text !== undefined ? (
        <>
          <p role="status">{text}</p>
          {action && (
            <button
              type="button"
              className={cn(
                viewerHeaderBtn,
                'pointer-events-auto w-auto border border-white/25 px-3 text-sm',
              )}
              onClick={(e) => {
                e.stopPropagation()
                action.run()
              }}
            >
              {action.label}
            </button>
          )}
        </>
      ) : (
        <p
          aria-hidden={!isLoading}
          className={cn(
            'rounded-md bg-black/70 px-3 py-1.5 text-white/80 transition-opacity',
            isLoading ? 'delay-300' : 'opacity-0 duration-0',
          )}
        >
          {t('outputs.viewer.imageLoading')}
        </p>
      )}
    </div>
  )
}

interface DecodedImage {
  /** The last decoded image; of the output before while `isLoading`. */
  shown: Shown | null
  isLoading: boolean
  hasFailed: boolean
}

/** Object URL of an output, swapped in once decoded; a new `resetKey` drops the shown image. */
function useDecodedImage({
  item,
  query,
  mime,
  isHeld,
  resetKey,
  onSwap,
}: {
  item: OutputItem | null
  query: { data: { blob: Blob } | undefined; isError: boolean }
  mime: string
  /** The shown image stays for now. */
  isHeld: boolean
  resetKey: string
  onSwap?: (prev: Size | null, next: Size) => void
}): DecodedImage {
  const [shown, setShown] = useState<Shown | null>(null)
  const [brokenFrame, setBrokenFrame] = useState<string | null>(null)
  const [key, setKey] = useState(resetKey)
  const shownRef = useRef<Shown | null>(null)
  const onSwapRef = useRef(onSwap)
  onSwapRef.current = onSwap
  if (key !== resetKey) {
    setKey(resetKey)
    setShown(null)
  }

  const blob = item ? query.data?.blob : undefined
  const frame = item && [item.jobId, item.attempt, item.taskId, mime].join('\n')

  useEffect(() => {
    if (!blob || !frame) return
    if (shownRef.current && (isHeld || shownRef.current.frame === frame)) return
    const url = URL.createObjectURL(new Blob([blob], { type: mime }))
    const probe = new Image()
    probe.src = url
    let cancelled = false
    void probe
      .decode()
      .catch(() => undefined)
      .then(() => {
        const size = { width: probe.naturalWidth, height: probe.naturalHeight }
        const isBroken = size.width === 0
        // Revoke after decode; earlier logs a failed load.
        if (cancelled || isBroken) {
          URL.revokeObjectURL(url)
          if (!cancelled) setBrokenFrame(frame)
          return
        }
        const prev = shownRef.current
        if (prev) URL.revokeObjectURL(prev.url)
        shownRef.current = { url, size, frame }
        setShown(shownRef.current)
        setBrokenFrame(null)
        onSwapRef.current?.(prev?.size ?? null, size)
      })
    return () => {
      cancelled = true
    }
  }, [blob, mime, frame, isHeld])

  useEffect(
    () => () => {
      if (shownRef.current) URL.revokeObjectURL(shownRef.current.url)
      shownRef.current = null
    },
    [resetKey],
  )

  const hasFailed = frame !== null && (query.isError || brokenFrame === frame)
  return {
    shown: frame === null ? null : shown,
    isLoading: frame !== null && !hasFailed && shown?.frame !== frame,
    hasFailed,
  }
}

/** Largest scale showing the whole image, centered. */
function fitView(pane: Size | null, size: Size | null): View {
  const offset = { x: 0, y: 0 }
  if (!pane || !size || !size.width || !size.height) return { scale: 1, offset }
  const scale = Math.min(
    (pane.width - 2 * FIT_MARGIN_PX) / size.width,
    (pane.height - 2 * FIT_MARGIN_PX) / size.height,
  )
  return { scale: clamp(scale, MIN_SCALE, MAX_SCALE), offset }
}

/** Carries zoom (relative to fit) and position over to a new image. */
function carryView(view: View, pane: Size | null, from: Size, to: Size): View {
  const zoom = view.scale / fitView(pane, from).scale
  const scale = clamp(fitView(pane, to).scale * zoom, MIN_SCALE, MAX_SCALE)
  return {
    scale,
    offset: {
      x: (view.offset.x / (from.width * view.scale)) * to.width * scale,
      y: (view.offset.y / (from.height * view.scale)) * to.height * scale,
    },
  }
}

function isSameView(a: View, b: View): boolean {
  return (
    Math.abs(a.scale - b.scale) < 1e-3 &&
    a.offset.x === b.offset.x &&
    a.offset.y === b.offset.y
  )
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

/** Zooms by `factor` around `anchor` (relative to the stage center). */
function zoomAt(view: View, factor: number, anchor: Point): View {
  const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE)
  const ratio = scale / view.scale
  return {
    scale,
    offset: {
      x: anchor.x - (anchor.x - view.offset.x) * ratio,
      y: anchor.y - (anchor.y - view.offset.y) * ratio,
    },
  }
}

/** Wheel delta in pixels, for any delta mode. */
function wheelPixels(e: WheelEvent): number {
  if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) return e.deltaY * 16
  if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) return e.deltaY * 800
  return e.deltaY
}
