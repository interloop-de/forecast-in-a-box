/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Picks the run to compare the one on the page with, and says what sets the two apart. */

import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearch } from '@tanstack/react-router'
import { useRunsWithBaseTime } from '../hooks/useRunsWithBaseTime'
import {
  SETTING_PREFIX,
  matchesDimFilter,
  parseDimFilter,
} from '../outputs/dims'
import { BaseTimes } from './BaseTimes'
import { CompareActions } from './CompareActions'
import { CompareSideBadge } from './CompareSideBadge'
import { CompareTimeline } from './CompareTimeline'
import type { ReactNode } from 'react'
import type { RunWithBaseTime } from '../hooks/useRunsWithBaseTime'
import type { OutputItem } from '../outputs/types'
import type { RunSeries } from '@/features/schedules/hooks/useRunSeries'
import type { TimelineRun } from '@/features/schedules/hooks/useScheduleGroups'
import type { WorkflowChange } from '@/features/schedules/hooks/useWorkflowDifferences'
import { useServerTime } from '@/api/hooks/useSchedules'
import { LockedButton } from '@/components/common/LockedButton'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useScheduleOfRun } from '@/features/journal/data/useScheduleOfRun'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { WorkflowChangeList } from '@/features/schedules/components/WorkflowChangeHint'
import { useWorkflowDifferences } from '@/features/schedules/hooks/useWorkflowDifferences'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { stepToCompleted } from '@/features/schedules/utils/strip'
import { formatInZone } from '@/lib/datetime'

interface CompareRunsPanelProps {
  runId: string
  /** Earlier attempt on the page; undefined for the latest. */
  attempt: number | undefined
  /** Null for a run that no schedule started; the recent runs are shown then. */
  series: RunSeries | null
  /** Run that becomes side B; undefined before one is picked. */
  picked: string | undefined
  onPick: (runId: string) => void
  onComparePair: (otherRunId: string, plot: string) => void
}

export function CompareRunsPanel({
  runId,
  attempt,
  series,
  picked,
  onPick,
  onComparePair,
}: CompareRunsPanelProps) {
  const { t } = useTranslation('executions')
  // Outputs carry no block settings here, so only coordinates count.
  const { dims } = useSearch({ from: '/_authenticated/execute/$jobId' })
  const filter = Object.fromEntries(
    Object.entries(parseDimFilter(dims)).filter(
      ([key]) => !key.startsWith(SETTING_PREFIX),
    ),
  )
  const isPreferred = (plot: OutputItem) => matchesDimFilter(plot, filter)
  const { runs } = useRunsWithBaseTime(
    picked === undefined ? [runId] : [runId, picked],
    { [runId]: attempt },
  )
  const [self, other] = runs as [RunWithBaseTime, RunWithBaseTime | undefined]
  const differences = useWorkflowDifferences(
    self.detail && other?.detail
      ? [{ id: other.runId, before: self.detail, after: other.detail }]
      : [],
  )
  const inSeries = (id: string) => series?.runs.find((run) => run.run_id === id)

  return (
    <section
      aria-label={t('compareRuns.title')}
      className="@container flex flex-col gap-3 rounded-lg border border-border p-4 text-sm"
    >
      <CompareTimeline
        key={runId}
        runId={runId}
        other={picked}
        series={series}
        onPick={onPick}
        actions={(history) => (
          <span className="flex items-center gap-1">
            {([-1, 1] as const).map((direction) => (
              <StepButton
                key={direction}
                direction={direction}
                target={nextRun(history.runs, runId, picked, direction)}
                onPick={onPick}
              />
            ))}
          </span>
        )}
      />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-border pt-3">
        <div className="grid min-w-0 gap-x-4 gap-y-1.5 tabular-nums @4xl:grid-cols-[auto_auto_auto_minmax(0,1fr)]">
          <SideFacts
            side="a"
            run={self}
            scheduled={inSeries(runId)}
            showName={!series}
          >
            <span className="text-muted-foreground">
              {t('compareRuns.thisRun')}
            </span>
          </SideFacts>
          {other ? (
            <SideFacts
              side="b"
              run={other}
              scheduled={inSeries(other.runId)}
              showName={!inSeries(other.runId)}
            >
              <Difference changes={differences.get(other.runId)} />
            </SideFacts>
          ) : (
            <span className="flex h-6 items-center text-muted-foreground @4xl:col-span-full">
              {t('compareRuns.noneYet')}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <CompareActions
            runs={other ? [self, other] : [self]}
            isPreferred={isPreferred}
            emptyReason={t('compareRuns.pickOne')}
            isEarlierAttempt={attempt !== undefined}
            onComparePair={onComparePair}
          />
        </div>
      </div>
    </section>
  )
}

/** The completed run before or after the one picked. */
function nextRun(
  runs: ReadonlyArray<TimelineRun>,
  runId: string,
  picked: string | undefined,
  direction: -1 | 1,
): string | undefined {
  const own = runs.findIndex((run) => run.run_id === runId)
  const from = runs.findIndex((run) => run.run_id === picked)
  return stepToCompleted(runs, from === -1 ? own : from, own, direction)?.run_id
}

function StepButton({
  direction,
  target,
  onPick,
}: {
  direction: -1 | 1
  target: string | undefined
  onPick: (runId: string) => void
}) {
  const { t } = useTranslation('executions')
  const label = t(direction === -1 ? 'series.pickPrevious' : 'series.pickNext')
  const Icon = direction === -1 ? ChevronLeft : ChevronRight
  if (target === undefined) {
    return (
      <LockedButton
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        reason={t('compareRuns.noFurther')}
      >
        <Icon className="h-4 w-4" />
      </LockedButton>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            onClick={() => onPick(target)}
          />
        }
      >
        <Icon className="h-4 w-4" />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** One line per side, in columns where they fit. */
function SideFacts({
  side,
  run,
  scheduled,
  showName,
  children,
}: {
  side: 'a' | 'b'
  run: RunWithBaseTime
  /** The run on the timeline of its schedule. */
  scheduled: TimelineRun | undefined
  showName: boolean
  children: ReactNode
}) {
  const { t } = useTranslation('executions')
  const { serverTimeToLocal, timeZone } = useServerTime()
  const at = scheduled ? slotTime(scheduled) : run.detail?.created_at
  return (
    <div
      role="group"
      aria-label={t('compareRuns.factsOf', { side: side.toUpperCase() })}
      className="relative flex min-h-6 flex-wrap items-center gap-x-4 gap-y-0.5 @max-4xl:pl-8 @4xl:col-span-full @4xl:grid @4xl:grid-cols-subgrid"
    >
      <CompareSideBadge
        side={side}
        className="h-5 w-5 @max-4xl:absolute @max-4xl:top-0.5 @max-4xl:left-0"
      />
      <span>
        <span className="text-muted-foreground">
          {t('compareRuns.baseTime')}{' '}
        </span>
        <span className="font-medium">
          {run.isSettled ? <BaseTimes run={run} /> : '...'}
        </span>
      </span>
      <span>
        <span className="text-muted-foreground">
          {t(scheduled ? 'compareRuns.scheduled' : 'compareRuns.started')}{' '}
        </span>
        {at === undefined
          ? '...'
          : formatInZone(
              serverTimeToLocal(at, { roundMinute: scheduled !== undefined }),
              timeZone,
              'yyyy-MM-dd HH:mm',
            )}
      </span>
      <span className="flex min-w-0 items-center gap-x-3">
        {showName && <SignedName run={run} />}
        {children}
      </span>
    </div>
  )
}

/** The name of a run after the sign for how it was started. */
function SignedName({ run }: { run: RunWithBaseTime }) {
  const { triggerOf } = useScheduleOfRun()
  const trigger = triggerOf(run.detail?.blueprint_id)
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {trigger && <TriggerSign trigger={trigger} />}
      <span className="truncate">{run.name}</span>
    </span>
  )
}

/** What the workflow of a run has differently; nothing when it is the same. */
function Difference({
  changes,
}: {
  changes: ReadonlyArray<WorkflowChange> | undefined
}) {
  const { t } = useTranslation('executions')
  if (!changes) return null
  const text =
    changes.length > 0 ? changes[0].text : t('outputs.compare.workflowGone')
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="flex min-w-0 items-center gap-1.5" tabIndex={0} />
        }
      >
        <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-warning" />
        <span className="truncate">{text}</span>
        {changes.length > 1 && (
          <span className="shrink-0 text-muted-foreground">
            {t('compareRuns.moreChanges', { count: changes.length - 1 })}
          </span>
        )}
      </TooltipTrigger>
      <TooltipContent>
        <div className="flex flex-col gap-0.5">
          {changes.length > 0 ? <WorkflowChangeList changes={changes} /> : text}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
