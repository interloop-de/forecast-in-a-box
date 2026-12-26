/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** One run row in the Forecast Journal — shared by the dashboard and /execute. */

import { memo, useState } from 'react'
import { Bookmark, Pencil, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { ForecastRunViewModel } from '@/features/journal/types'
import type { FacetToken } from '@/features/journal/facets/facet-types'
import { useFableRetrieve } from '@/api/hooks/useFable'
import { useServerTime } from '@/api/hooks/useSchedules'
import { useRunsWithBaseTime } from '@/features/executions/hooks/useRunsWithBaseTime'
import { RunAttemptChips } from '@/features/executions/components/RunAttemptChips'
import { RunStatusIcon } from '@/features/executions/components/RunStatusIcon'
import { getStatusBarColor } from '@/features/executions/utils/job-status'
import { parseProgress } from '@/features/journal/adapters'
import { FableMiniFlow } from '@/features/journal/components/FableMiniFlow'
import { JournalChip } from '@/features/journal/components/JournalChip'
import { RunMetadataDialog } from '@/features/journal/components/RunMetadataDialog'
import { RunRowMenu } from '@/features/journal/components/RunRowMenu'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { cronToHumanReadable } from '@/features/schedules/utils/cron'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { Checkbox } from '@/components/ui/checkbox'
import { formatInZone, formatInZoneWithOffset } from '@/lib/datetime'
import { useUiStore } from '@/stores/uiStore'
import { cn } from '@/lib/utils'

interface ForecastRunRowProps {
  run: ForecastRunViewModel
  onToggleBookmark: (runId: string) => void
  /** Clicking a model/output/tag chip adds it to the journal search. */
  onAddFacet?: (token: FacetToken) => void
  /** Present when the list is in multi-select mode. */
  selected?: boolean
  /** Unselectable while a selection cap is reached elsewhere. */
  selectDisabled?: boolean
  onToggleSelect?: (runId: string) => void
  /** Listed under its schedule: leaves out what all runs of it share. */
  inSchedule?: boolean
}

/**
 * Memoised so a keystroke in the journal search (which rebuilds the filtered
 * list) only re-renders rows whose `run`/callbacks actually changed.
 */
export const ForecastRunRow = memo(function ({
  run,
  onToggleBookmark,
  onAddFacet,
  selected,
  selectDisabled,
  onToggleSelect,
  inSchedule = false,
}: ForecastRunRowProps) {
  const { t } = useTranslation('journal')
  const { serverTimeToLocal, timeZone } = useServerTime()
  const showFlow = useUiStore((state) => state.journalShowFlow)
  // Cache-shared with useForecastRuns — a hit, not a new request.
  const { data: blueprint } = useFableRetrieve(run.blueprintId)
  const [metadataOpen, setMetadataOpen] = useState(false)

  // created_at is UTC with explicit offset — convert via the measured server-clock offset.
  const startedInstant = serverTimeToLocal(run.createdAt)
  const startedAt = formatInZoneWithOffset(
    startedInstant,
    timeZone,
    'yyyy-MM-dd HH:mm',
  )
  const startedDate = formatInZone(startedInstant, timeZone, 'yyyy-MM-dd')
  const modelLabel = run.modelLabel
  // Schedule runs come without it; asked for by the rows on screen.
  const asked = useRunsWithBaseTime(
    run.baseTime === undefined ? [run.runId] : [],
  )
  const answer = asked.runs.at(0)
  const baseTime = run.baseTime ?? answer?.baseTime ?? null
  // Schedule runs come without progress as well.
  const progress = answer?.detail
    ? parseProgress(answer.detail.progress)
    : run.progress
  const baseTimeLabel =
    baseTime === null
      ? null
      : t('item.baseTime', {
          time: formatInZoneWithOffset(
            new Date(baseTime),
            timeZone,
            'yyyy-MM-dd HH:mm',
          ),
        })
  const title = inSchedule
    ? (baseTimeLabel ?? `${t('item.startedLabel')} ${startedAt}`)
    : run.displayName || t('item.untitled')
  const outputCount =
    Object.keys(answer?.detail?.outputs ?? {}).length || run.outputCount

  return (
    <div
      className={cn(
        'group/row px-6 transition-colors hover:bg-muted/50',
        inSchedule ? 'py-3' : 'py-6',
      )}
      data-testid={`run-row-${run.runId}`}
    >
      <div
        className={cn(
          'flex gap-4 max-sm:flex-wrap sm:items-center',
          inSchedule ? 'items-center gap-y-0' : 'items-start gap-y-2',
        )}
      >
        {onToggleSelect && (
          <Checkbox
            checked={selected === true}
            disabled={selectDisabled}
            onCheckedChange={() => onToggleSelect(run.runId)}
            aria-label={t('item.select', { name: title })}
            title={
              run.hasComparableOutput === false && run.hasPlotOutput === false
                ? t('item.notComparable')
                : undefined
            }
            className="mt-1 sm:mt-0"
          />
        )}
        {/* Status */}
        <div className="mt-1 shrink-0 sm:mt-0">
          <RunStatusIcon status={run.status} />
        </div>

        {/* Details */}
        <div className="min-w-0 grow max-sm:basis-3/5">
          <div
            className={cn(
              'flex min-w-0 items-center gap-1.5',
              !inSchedule && 'mb-1',
            )}
          >
            {!inSchedule && run.trigger && (
              <TriggerSign trigger={run.trigger} />
            )}
            <Link
              to="/execute/$jobId"
              params={{ jobId: run.runId }}
              className="min-w-0 truncate text-sm font-medium tabular-nums hover:underline"
            >
              {title}
            </Link>
            {/* Reveal on row hover; always shown where hover is unavailable. */}
            {!inSchedule && (
              <button
                type="button"
                onClick={() => setMetadataOpen(true)}
                aria-label={t('item.editMetadata')}
                className="hit-target-y flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[color,opacity] group-focus-within/row:opacity-100 group-hover/row:opacity-100 hover:text-primary [@media(hover:none)]:opacity-100"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
          </div>
          {!inSchedule && run.displayDescription && (
            <p className="mb-1 truncate text-sm text-muted-foreground">
              {run.displayDescription}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
            {!inSchedule && run.trigger && (
              <>
                <RunOrigin run={run} onAddFacet={onAddFacet} />
                <span aria-hidden>·</span>
              </>
            )}
            {!inSchedule && baseTimeLabel !== null && (
              <>
                <span className="text-foreground tabular-nums">
                  {baseTimeLabel}
                </span>
                <span aria-hidden>·</span>
              </>
            )}
            {/* Without a base time, the title of a listed run says it. */}
            {(!inSchedule || baseTimeLabel !== null) && (
              <>
                <span>{t('item.startedLabel')}</span>
                {onAddFacet && !inSchedule ? (
                  <button
                    type="button"
                    onClick={() =>
                      onAddFacet({ key: 'date', value: startedDate })
                    }
                    aria-label={t('item.filterByDate')}
                    className="hit-target-y rounded-md transition-colors hover:text-foreground"
                  >
                    {startedAt}
                  </button>
                ) : (
                  <span>{startedAt}</span>
                )}
                <span aria-hidden>·</span>
              </>
            )}
            <span>{t('item.outputs', { count: outputCount })}</span>
            {run.lostOutputCount > 0 && (
              <>
                <span aria-hidden>·</span>
                <span className="text-muted-foreground/80 italic">
                  {t('item.lost', { count: run.lostOutputCount })}
                </span>
              </>
            )}
            {run.attemptCount > 1 && (
              <>
                <span aria-hidden>·</span>
                {/* As high as the text, so the row keeps its height. */}
                <span className="-my-0.5">
                  <RunAttemptChips
                    jobId={run.runId}
                    attemptCount={run.attemptCount}
                  />
                </span>
              </>
            )}
          </div>
          {run.errorMessage && (
            // First line only; the detail page has the full text.
            <p
              className="mt-1 truncate text-sm text-red-600 dark:text-red-400"
              title={run.errorMessage}
            >
              {run.errorMessage.split('\n')[0]}
            </p>
          )}
          {!inSchedule && (
            <div className="mt-2 flex flex-wrap items-start gap-2">
              {run.fromPreset && (
                <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-sm font-medium text-primary">
                  <Bookmark className="h-3 w-3" />
                  {t('item.preset')}
                </span>
              )}
              {/* Derived (system) facets, then user tags. */}
              {modelLabel && (
                <JournalChip
                  label={modelLabel}
                  variant="facet"
                  onClick={
                    onAddFacet &&
                    (() => onAddFacet({ key: 'model', value: modelLabel }))
                  }
                />
              )}
              {run.outputKinds.map((kind) => (
                <JournalChip
                  key={kind}
                  label={kind}
                  variant="facet"
                  onClick={
                    onAddFacet &&
                    (() => onAddFacet({ key: 'output', value: kind }))
                  }
                />
              ))}
              {run.tags.map((tag) => (
                <JournalChip
                  key={tag}
                  label={tag}
                  variant="tag"
                  onClick={
                    onAddFacet && (() => onAddFacet({ key: 'tag', value: tag }))
                  }
                />
              ))}
            </div>
          )}
        </div>

        {/* Flow preview — vertically aligned with the row actions. */}
        {showFlow && !inSchedule && blueprint && (
          <FableMiniFlow
            builder={blueprint.builder}
            className="max-w-[18rem] shrink-0"
            monochrome
          />
        )}

        {/* Actions */}
        <div className="mt-2 flex w-full items-center justify-between gap-6 sm:mt-0 sm:w-auto sm:shrink-0 sm:justify-end">
          <RunAction
            status={run.status}
            runId={run.runId}
            progress={progress}
          />

          <div className="flex items-center gap-2 text-muted-foreground">
            <button
              type="button"
              onClick={() => onToggleBookmark(run.runId)}
              className={cn(
                'hit-target-y flex size-6 items-center justify-center rounded-md transition-colors hover:text-yellow-500',
                run.isBookmarked && 'text-yellow-500',
              )}
              aria-label={
                run.isBookmarked ? t('item.removeBookmark') : t('item.bookmark')
              }
            >
              <Star
                className={cn('h-5 w-5', run.isBookmarked && 'fill-yellow-500')}
              />
            </button>
            <RunRowMenu run={run} blueprint={blueprint} />
          </div>
        </div>
      </div>

      <RunMetadataDialog
        blueprint={blueprint}
        open={metadataOpen}
        onOpenChange={setMetadataOpen}
      />
    </div>
  )
})

/** Progress bar while running, otherwise a status link. */
function RunAction({
  runId,
  status,
  progress,
}: Pick<ForecastRunViewModel, 'runId' | 'status' | 'progress'>) {
  const { t } = useTranslation('journal')

  if (status === 'running') {
    return (
      <div className="flex w-32 items-center gap-3">
        <span className="w-8 text-sm font-bold">{Math.round(progress)}%</span>
        <div className="h-2 grow overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              'h-full rounded-full transition-all',
              getStatusBarColor(status),
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    )
  }

  const variant =
    status === 'completed'
      ? {
          label: t('item.viewResults'),
          className: 'text-success',
        }
      : status === 'failed'
        ? {
            label: t('item.viewError'),
            className: 'text-red-600 dark:text-red-400',
          }
        : { label: t('item.inspect'), className: 'text-muted-foreground' }

  return (
    <Link
      to="/execute/$jobId"
      params={{ jobId: runId }}
      className={cn(
        'hit-target-y text-sm font-semibold whitespace-nowrap hover:underline',
        variant.className,
      )}
    >
      {variant.label}
    </Link>
  )
}

/** The timing of the run's schedule, or that it is a single run. */
function RunOrigin({
  run: { scheduleName, scheduleCron, trigger },
  onAddFacet,
}: Pick<ForecastRunRowProps, 'run' | 'onAddFacet'>) {
  const { t } = useTranslation(['journal', 'schedules'])
  const { timeZone } = useServerTime()
  if (trigger === 'single') return <span>{t('schedules:sign.single')}</span>
  if (scheduleName === null || scheduleCron === null) {
    return <span>{t('schedules:sign.scheduled')}</span>
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          onAddFacet ? (
            <button
              type="button"
              onClick={() =>
                onAddFacet({ key: 'schedule', value: scheduleName })
              }
              className="hit-target-y rounded-md transition-colors hover:text-foreground"
            />
          ) : (
            <span />
          )
        }
      >
        {cronToHumanReadable(scheduleCron, timeZone)}
      </TooltipTrigger>
      <TooltipContent>
        {onAddFacet
          ? t('item.filterBySchedule', { name: scheduleName })
          : scheduleName}
      </TooltipContent>
    </Tooltip>
  )
}
