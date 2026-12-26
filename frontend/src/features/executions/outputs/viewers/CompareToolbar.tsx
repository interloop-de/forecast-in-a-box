/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Bar under the viewer header while two plots are compared: layout, link and ways out. */

import { Link2, Link2Off, Map as MapIcon, TriangleAlert, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { viewerHeaderBtn } from './viewerHeaderBtn'
import type { CompareMode } from '../types'
import type { WorkflowChange } from '@/features/schedules/hooks/useWorkflowDifferences'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { WorkflowChangeList } from '@/features/schedules/components/WorkflowChangeHint'
import { cn } from '@/lib/utils'

const MODE_KEY = {
  side: 'outputs.compare.modes.side',
  swipe: 'outputs.compare.modes.swipe',
  flicker: 'outputs.compare.modes.flicker',
} as const satisfies Record<CompareMode, string>

interface CompareToolbarProps {
  mode: CompareMode
  onModeChange: (mode: CompareMode) => void
  isLinked: boolean
  onLinkedChange: (isLinked: boolean) => void
  /** Undefined when the runs have nothing for the map. */
  onOpenMap: (() => void) | undefined
  onStop: () => void
}

export function CompareToolbar({
  mode,
  onModeChange,
  isLinked,
  onLinkedChange,
  onOpenMap,
  onStop,
}: CompareToolbarProps) {
  const { t } = useTranslation('executions')
  const LinkIcon = isLinked ? Link2 : Link2Off
  return (
    <div
      // Not a toolbar: those keep the arrow keys, which step through the plots here.
      role="group"
      aria-label={t('outputs.compare.toolbar')}
      className="flex min-h-12.25 flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/10 bg-neutral-950 px-4 py-2 text-sm text-white/70"
    >
      <div
        role="group"
        aria-label={t('outputs.compare.layoutLabel')}
        className="flex items-center rounded-md bg-white/5 p-0.5"
      >
        {(['side', 'swipe', 'flicker'] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === mode}
            className={cn(
              viewerHeaderBtn,
              'h-7 w-auto px-2',
              option === mode && 'bg-white/15',
            )}
            onClick={() => onModeChange(option)}
          >
            {t(MODE_KEY[option])}
          </button>
        ))}
      </div>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-pressed={isLinked}
              className={cn(
                viewerHeaderBtn,
                'w-auto gap-1.5 px-2',
                isLinked && 'bg-white/15',
              )}
              onClick={() => onLinkedChange(!isLinked)}
            />
          }
        >
          <LinkIcon className="h-4 w-4" />
          {t('outputs.compare.link')}
        </TooltipTrigger>
        <TooltipContent>
          {isLinked
            ? t('outputs.compare.linkedHint')
            : t('outputs.compare.unlinkedHint')}
        </TooltipContent>
      </Tooltip>
      <div className="ml-auto flex items-center gap-1">
        {onOpenMap && (
          <button
            type="button"
            className={cn(viewerHeaderBtn, 'w-auto gap-1.5 px-2')}
            onClick={onOpenMap}
          >
            <MapIcon className="h-4 w-4" />
            {t('outputs.compare.openOnMap')}
          </button>
        )}
        <button
          type="button"
          className={cn(viewerHeaderBtn, 'w-auto gap-1.5 px-2')}
          onClick={onStop}
        >
          <X className="h-4 w-4" />
          {t('outputs.compare.stop')}
        </button>
      </div>
    </div>
  )
}

/** Warning in the name of side B, with what its workflow has differently. */
export function WorkflowDiffers({
  differences,
}: {
  differences: ReadonlyArray<WorkflowChange>
}) {
  const { t } = useTranslation('executions')
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className="shrink-0 rounded-sm focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
          />
        }
      >
        <span className="inline-flex items-center gap-1.5 text-white">
          <TriangleAlert className="h-4 w-4 shrink-0 text-warning" />
          {t('outputs.compare.workflowDiffers')}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">
            {t('outputs.compare.workflowDiffersFrom')}
          </span>
          {differences.length > 0 ? (
            <WorkflowChangeList changes={differences} />
          ) : (
            t('outputs.compare.workflowGone')
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
