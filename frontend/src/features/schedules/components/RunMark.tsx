/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** One run as a coloured mark that opens it or picks it; the same on every page. */

import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import type { SourceSlot } from '@/features/viewer/geo/layer-pairing'
import type { WorkflowChange } from '@/features/schedules/hooks/useWorkflowDifferences'
import type { TimelineRun } from '@/features/schedules/hooks/useScheduleGroups'
import { useServerTime } from '@/api/hooks/useSchedules'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { getStatusMarkClass } from '@/features/executions/utils/job-status'
import { RunHint } from '@/features/schedules/components/RunHint'
import { keepView } from '@/features/schedules/utils/keep-view'
import { markCorners } from '@/features/schedules/utils/lane'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { formatInZone } from '@/lib/datetime'
import { cn } from '@/lib/utils'

interface RunMarkProps {
  run: TimelineRun
  isCurrent?: boolean
  /** What changed in the workflow right before this run. */
  changes?: ReadonlyArray<WorkflowChange>
  /** Side of the comparison this run is on. */
  side?: SourceSlot
  /** Picks the run for a comparison; absent opens it. */
  onPick?: (runId: string) => void
  /** The mark leads to another run on the same page. */
  keepScroll?: boolean
  /** Pixels of the mark on a lane, which it fills from top to bottom. */
  laneWidth?: number
  /** Pixels beside the mark that react as well. */
  reach?: { before: number; after: number }
}

export function RunMark({
  run,
  isCurrent = false,
  changes,
  side,
  onPick,
  keepScroll = false,
  laneWidth,
  reach,
}: RunMarkProps) {
  const { t } = useTranslation(['executions', 'schedules'])
  const { serverTimeToLocal, timeZone } = useServerTime()
  const slot = formatInZone(
    serverTimeToLocal(slotTime(run), { roundMinute: true }),
    timeZone,
    'yyyy-MM-dd HH:mm',
  )
  const label = [
    slot,
    t(`executions:status.${run.status}`),
    ...(changes ? [t('schedules:changes.title')] : []),
    ...(changes ?? []).map(({ text }) => text),
  ].join(' · ')
  const canPick = !side && run.status === 'completed'
  const action = side
    ? t('storedOutputs.compare.side', { slot: side.toUpperCase() })
    : isCurrent
      ? t('runHint.current')
      : !onPick
        ? t('runHint.open')
        : canPick
          ? t('runHint.compare')
          : t('runHint.notCompleted')
  const markClass = cn(
    'relative inline-flex rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
    laneWidth === undefined
      ? 'h-6 w-4 items-center justify-center hover:bg-muted'
      : 'h-full pt-2 pb-0.5 hover:brightness-90',
  )
  const target: ReactElement = onPick ? (
    <button
      type="button"
      aria-label={label}
      aria-pressed={side !== undefined}
      aria-disabled={!canPick}
      onClick={() => {
        if (canPick) onPick(run.run_id)
      }}
      className={cn(markClass, 'aria-disabled:cursor-default')}
    />
  ) : (
    <Link
      to="/execute/$jobId"
      params={{ jobId: run.run_id }}
      search={keepView}
      resetScroll={!keepScroll}
      aria-label={label}
      aria-current={isCurrent ? 'page' : undefined}
      className={markClass}
    />
  )
  return (
    <Tooltip>
      <TooltipTrigger render={target}>
        {reach && (
          <span
            aria-hidden
            className="absolute inset-y-0"
            style={{ left: -reach.before, right: -reach.after }}
          />
        )}
        {changes && (
          <ChangeMarker
            className={cn(
              'absolute left-1/2 -translate-x-1/2',
              laneWidth === undefined ? '-top-0.5' : 'top-0',
            )}
          />
        )}
        {isCurrent && (
          <span
            aria-hidden
            className="pointer-events-none absolute top-full left-1/2 mt-0.5 h-1.5 w-2.5 -translate-x-1/2 bg-primary [clip-path:polygon(50%_0,100%_100%,0_100%)]"
          />
        )}
        <span
          className={cn(
            laneWidth === undefined ? 'h-3.5 w-1.5' : 'h-full',
            markCorners(laneWidth ?? 6),
            getStatusMarkClass(run.status),
          )}
          style={{ width: laneWidth }}
        />
      </TooltipTrigger>
      <TooltipContent>
        <RunHint run={run} changes={changes} action={action} />
      </TooltipContent>
    </Tooltip>
  )
}

/** Sits above the first run with a new workflow. */
export function ChangeMarker({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none h-[7px] w-[7px] shrink-0 bg-foreground [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]',
        className,
      )}
    />
  )
}
