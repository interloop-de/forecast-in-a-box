/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Header of the full-screen output viewers: title, output stepper, controls, download and close. */

import { Download, SkipBack, SkipForward, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { downloadAction } from '../actions/download'
import { kbdBadge, viewerHeaderBtn } from './viewerHeaderBtn'
import type { ReactNode } from 'react'
import type { ViewerProps } from '../types'
import { CompareSideBadge } from '@/features/executions/components/CompareSideBadge'
import { cn } from '@/lib/utils'

interface ViewerHeaderProps extends Pick<
  ViewerProps,
  'item' | 'adapter' | 'onClose' | 'onPrev' | 'onNext' | 'navIndex'
> {
  title: string
  /** Set while two plots are compared, which have downloads of their own. */
  comparison?: { keysMove: 'a' | 'b' | undefined }
  /** Controls of the viewer itself. */
  children: ReactNode
}

export function ViewerHeader({
  title,
  comparison,
  item,
  adapter,
  onClose,
  onPrev,
  onNext,
  navIndex,
  children,
}: ViewerHeaderProps) {
  const { t } = useTranslation('executions')
  const stepClass = cn(
    viewerHeaderBtn,
    'pointer-events-auto w-auto gap-1 px-1.5',
  )
  return (
    <header
      className="relative flex items-center gap-x-4 gap-y-1 border-b border-white/10 bg-neutral-950 px-4 py-2 text-white max-lg:flex-wrap max-sm:gap-x-2 max-sm:px-3"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Ends before the stepper in the middle. */}
      <span className="min-w-0 truncate font-mono text-sm text-white/80 max-lg:flex-1 lg:max-w-[calc(50%-6rem)]">
        {title}
      </span>
      {/* Below lg the stepper and the controls get a line of their own. */}
      <span aria-hidden className="order-1 basis-full lg:hidden" />
      {navIndex && (
        <div className="pointer-events-none flex items-center gap-1 max-lg:order-1 lg:absolute lg:left-1/2 lg:-translate-x-1/2">
          <button
            type="button"
            aria-label={t('outputs.viewer.previousOutput')}
            className={stepClass}
            onClick={onPrev}
            disabled={!onPrev}
          >
            <SkipBack className="h-4 w-4" />
            <kbd className={cn(kbdBadge, 'max-sm:hidden')}>←</kbd>
          </button>
          {comparison && (
            <span className="h-5 w-5">
              {comparison.keysMove && (
                <CompareSideBadge
                  side={comparison.keysMove}
                  className="h-5 w-5"
                />
              )}
            </span>
          )}
          <span className="min-w-10 text-center font-mono text-sm tabular-nums">
            {navIndex.current} / {navIndex.total}
          </span>
          <button
            type="button"
            aria-label={t('outputs.viewer.nextOutput')}
            className={stepClass}
            onClick={onNext}
            disabled={!onNext}
          >
            <kbd className={cn(kbdBadge, 'max-sm:hidden')}>→</kbd>
            <SkipForward className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="ml-auto flex items-center gap-1 max-lg:order-1">
        {children}
      </div>
      <div className="h-5 w-px bg-white/15 max-lg:hidden" />
      <button
        type="button"
        aria-label={downloadAction.label(t)}
        // Keeps its place, so the controls beside it do not move.
        className={cn(viewerHeaderBtn, comparison && 'invisible')}
        onClick={() =>
          void downloadAction.run(item, { resolvedAdapter: adapter })
        }
      >
        <Download className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label={t('outputs.viewer.close')}
        className={viewerHeaderBtn}
        onClick={onClose}
      >
        <X className="h-4 w-4" />
      </button>
    </header>
  )
}

/** Line between groups of controls. */
export function ViewerHeaderDivider() {
  return <div className="mx-2 h-5 w-px bg-white/15 max-sm:mx-1" />
}
