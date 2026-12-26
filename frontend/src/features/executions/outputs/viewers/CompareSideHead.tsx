/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Names one side of a comparison: its run, its plot and the moment that shows. */

import { ChevronDown, Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { inBlock } from '../plot-pair'
import { downloadAction } from '../actions/download'
import { resolveAdapter } from '../registry'
import { CompareRunPicker } from './CompareRunPicker'
import { viewerHeaderBtn } from './viewerHeaderBtn'
import type { ComponentProps, ReactNode } from 'react'
import type { OutputItem } from '../types'
import type { DimFormat } from '../useDimFormat'
import type { PlotSteps } from './usePlotPair'
import { CompareSideBadge } from '@/features/executions/components/CompareSideBadge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

const MENU_BUTTON = cn(
  viewerHeaderBtn,
  '-ml-2 h-6 w-auto min-w-0 gap-1 px-2 font-medium',
)

interface CompareSideHeadProps {
  side: 'a' | 'b'
  /** What tells the run apart: its base time, start or attempt. */
  run: string
  /** Puts another run on this side; absent when it cannot change. */
  picker?: Omit<
    ComponentProps<typeof CompareRunPicker>,
    'align' | 'trigger' | 'children'
  >
  /** When the run started, or its name. */
  about?: string
  /** Undefined while this side has no plot. */
  plot: OutputItem | null
  steps: PlotSteps
  format: DimFormat
  step?: string
  valid?: string
  /** How far the plot is from the one on side A. */
  offset?: string
  notice?: ReactNode
}

export function CompareSideHead({
  side,
  run,
  picker,
  about,
  plot,
  steps,
  format,
  step,
  valid,
  offset,
  notice,
}: CompareSideHeadProps) {
  const { t } = useTranslation('executions')
  return (
    <div
      role="group"
      aria-label={t('storedOutputs.compare.side', { slot: side.toUpperCase() })}
      className="flex min-w-0 items-center gap-3 px-4 py-1.5 text-sm text-white/70 tabular-nums"
    >
      <CompareSideBadge side={side} />
      <div className="min-w-0 flex-1">
        <div className="flex h-6 min-w-0 items-center gap-2">
          {picker ? (
            <CompareRunPicker
              {...picker}
              align="start"
              trigger={
                <button
                  type="button"
                  aria-label={`${t('outputs.compare.runOn', { side: side.toUpperCase() })}: ${run}`}
                  className={MENU_BUTTON}
                />
              }
            >
              <span className="truncate">{run}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-white/50" />
            </CompareRunPicker>
          ) : (
            <span className="truncate font-medium text-white/90">{run}</span>
          )}
          {about && <span className="truncate max-lg:hidden">{about}</span>}
          {notice}
        </div>
        <div className="flex min-h-6 min-w-0 items-center gap-x-2 max-lg:flex-wrap">
          {plot && <PlotPicker plot={plot} steps={steps} format={format} />}
          {step && <span className="shrink-0">{step}</span>}
          {valid && <span className="truncate text-white/90">{valid}</span>}
          {offset && (
            <span className="dark shrink-0 font-medium text-warning">
              {offset}
            </span>
          )}
        </div>
      </div>
      <button
        type="button"
        aria-label={t('outputs.compare.download', { side: side.toUpperCase() })}
        className={cn(viewerHeaderBtn, 'shrink-0')}
        disabled={!plot}
        onClick={() =>
          plot &&
          void downloadAction.run(plot, {
            resolvedAdapter: resolveAdapter(plot.mimeType),
          })
        }
      >
        <Download className="h-4 w-4" />
      </button>
    </div>
  )
}

/** The plot of a side; a menu where the workflow makes several. */
function PlotPicker({
  plot,
  steps,
  format,
}: {
  plot: OutputItem
  steps: PlotSteps
  format: DimFormat
}) {
  const { t } = useTranslation('executions')
  const blocks = new Map(
    steps.items.map((item) => [item.originalBlock, item] as const),
  )
  const names = new Set([...blocks.values()].map((item) => item.blockName))
  const label = (item: OutputItem, variant: 'compact' | 'full') => {
    const settings = item.settings?.length
      ? format.dims(item.settings, variant)
      : undefined
    // The name of the block only where it tells plots apart.
    return names.size > 1 || !settings
      ? [item.blockName, settings].filter(Boolean).join(' · ')
      : settings
  }
  if (blocks.size < 2) {
    return <span className="truncate">{label(plot, 'compact')}</span>
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`${t('outputs.compare.plot')}: ${label(plot, 'full')}`}
            className={cn(MENU_BUTTON, 'font-normal')}
          />
        }
      >
        <span className="truncate">{label(plot, 'compact')}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-white/50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="dark w-auto max-w-96">
        <DropdownMenuRadioGroup
          value={plot.originalBlock}
          onValueChange={(blockId: string) => {
            const next = inBlock(steps.items, plot, blockId)
            if (next) steps.select(next)
          }}
        >
          {[...blocks].map(([blockId, item]) => (
            <DropdownMenuRadioItem key={blockId} value={blockId} closeOnClick>
              {label(item, 'full')}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
