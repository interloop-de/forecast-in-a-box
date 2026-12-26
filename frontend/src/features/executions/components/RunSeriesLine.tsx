/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** A run's place in its schedule, and the panel that compares it with other runs. */

import { useState } from 'react'
import { ChevronDown, Columns2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import { CompareRunsPanel } from './CompareRunsPanel'
import type { ScheduleRunResponse } from '@/api/types/schedule.types'
import { useScheduleNextRun, useServerTime } from '@/api/hooks/useSchedules'
import { Reveal } from '@/components/common/Reveal'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { RunStrip } from '@/features/schedules/components/RunStrip'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { triggerOfSchedule } from '@/features/schedules/utils/trigger'
import { useScheduleOfRun } from '@/features/journal/data/useScheduleOfRun'
import {
  scheduleName,
  scheduleTiming,
} from '@/features/schedules/utils/schedule-groups'
import { useRunSeries } from '@/features/schedules/hooks/useRunSeries'
import { useStripStart } from '@/features/schedules/hooks/useStripStart'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { formatInZone, formatInZoneWithOffset } from '@/lib/datetime'
import { cn } from '@/lib/utils'

const TIME_PATTERN = 'yyyy-MM-dd HH:mm'

export const COMPARE_PANEL_ID = 'compare-runs'

interface RunSeriesLineProps {
  runId: string
  /** Earlier attempt on the page; undefined for the latest. */
  attempt: number | undefined
  /** Run that is being opened; the page still shows `runId`. */
  openingRunId?: string
  blueprintId: string
  /** Title of the page; a schedule of the same name is not named again. */
  runName: string
  isCompleted: boolean
  /** Epoch ms; null when unknown. */
  baseTime: number | null
  isCompareOpen: boolean
  onCompareOpenChange: (open: boolean) => void
  /** Run to compare with; undefined before one is picked. */
  pickedRunId: string | undefined
  onPickRun: (runId: string) => void
  /** Opens a plot of this run next to that of the given one. */
  onComparePair: (otherRunId: string, plot: string) => void
}

export function RunSeriesLine({
  runId,
  attempt,
  openingRunId,
  blueprintId,
  runName,
  isCompleted,
  baseTime,
  isCompareOpen,
  onCompareOpenChange,
  pickedRunId,
  onPickRun,
  onComparePair,
}: RunSeriesLineProps) {
  const { t } = useTranslation(['executions', 'schedules'])
  const { serverTimeToLocal, timeZone } = useServerTime()
  const series = useRunSeries(runId, blueprintId)
  const { data: nextRun } = useScheduleNextRun(
    series?.schedule.enabled ? series.schedule.experiment_id : undefined,
  )
  const [last, setLast] = useState({ runId, hasMoved: false })
  if (last.runId !== runId) setLast({ runId, hasMoved: true })
  const start = useStripStart(series)
  const { triggerOf } = useScheduleOfRun()
  const isSingle = series === null && triggerOf(blueprintId) === 'single'
  if (series === undefined || (series === null && !isCompleted && !isSingle)) {
    return null
  }

  const run = series?.runs[series.index]
  const slotOf = (r: ScheduleRunResponse) =>
    serverTimeToLocal(slotTime(r), { roundMinute: true })
  const lateBy = run
    ? Math.round(
        (serverTimeToLocal(run.created_at).getTime() - slotOf(run).getTime()) /
          60_000,
      )
    : 0
  const nextAt = nextRun
    ? serverTimeToLocal(nextRun, { roundMinute: true })
    : null

  return (
    <div>
      <div
        role={series ? 'group' : undefined}
        aria-label={series ? t('series.title') : undefined}
        className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 text-sm"
      >
        {isSingle && (
          <span className="inline-flex items-center gap-1.5 font-medium">
            <TriggerSign trigger="single" />
            {t('schedules:sign.single')}
          </span>
        )}
        {series && (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <TriggerSign trigger={triggerOfSchedule(series.schedule)} />
            <Tooltip>
              <TooltipTrigger
                render={
                  <Link
                    to="/schedules/$scheduleId"
                    params={{ scheduleId: series.schedule.experiment_id }}
                    className="min-w-0 truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                  />
                }
              >
                {[
                  scheduleName(series.schedule) === runName
                    ? null
                    : scheduleName(series.schedule),
                  scheduleTiming(series.schedule, timeZone),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </TooltipTrigger>
              <TooltipContent>
                {nextAt
                  ? t('series.nextAt', {
                      time: formatInZone(nextAt, timeZone, TIME_PATTERN),
                    })
                  : t(
                      series.schedule.enabled
                        ? 'schedules:sign.schedule'
                        : 'schedules:sign.scheduleOff',
                    )}
              </TooltipContent>
            </Tooltip>
          </span>
        )}
        {/* Lights up for a moment when another run takes the page. */}
        <span
          key={runId}
          className={cn(
            '-mx-1.5 flex flex-wrap gap-x-3 rounded-sm px-1.5 py-0.5 tabular-nums',
            last.hasMoved && 'animate-[value-changed_1.2s_ease-out]',
          )}
        >
          {baseTime !== null && (
            <span>
              {t('series.baseTime', {
                time: formatInZoneWithOffset(
                  new Date(baseTime),
                  timeZone,
                  TIME_PATTERN,
                ),
              })}
            </span>
          )}
          {run && (
            <span className="text-muted-foreground">
              {t('series.scheduledFor', {
                time: formatInZoneWithOffset(
                  slotOf(run),
                  timeZone,
                  TIME_PATTERN,
                ),
              })}
            </span>
          )}
        </span>
        {(series || isCompleted) && (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={isCompareOpen}
            aria-controls={COMPARE_PANEL_ID}
            onClick={() => onCompareOpenChange(!isCompareOpen)}
          >
            <Columns2 className="mr-1.5 h-4 w-4" />
            {t('compareRuns.open')}
            <ChevronDown
              className={cn(
                'ml-1 h-4 w-4 transition-transform duration-200',
                isCompareOpen && 'rotate-180',
              )}
            />
          </Button>
        )}
        {/* The panel has a timeline of its own. */}
        <span
          inert={isCompareOpen}
          className={cn(
            'inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 transition-opacity duration-200',
            isCompareOpen && 'opacity-0 max-lg:hidden',
          )}
        >
          {series && (
            <RunStrip
              series={series}
              start={start}
              openingRunId={openingRunId}
            />
          )}
          {/* A restart renews the start time, so only a first attempt tells. */}
          {run?.attempt_count === 1 && lateBy > 0 && (
            <span className="text-muted-foreground tabular-nums">
              {t('series.startedLate', { count: lateBy })}
            </span>
          )}
        </span>
      </div>
      <div id={COMPARE_PANEL_ID}>
        <Reveal open={isCompareOpen}>
          <div className="pt-3">
            <CompareRunsPanel
              runId={runId}
              attempt={attempt}
              series={series}
              picked={pickedRunId}
              onPick={onPickRun}
              onComparePair={onComparePair}
            />
          </div>
        </Reveal>
      </div>
    </div>
  )
}
