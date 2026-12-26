/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The runs of a schedule over time; a dense stretch folds into a bar. */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type {
  GroupRuns,
  TimelineRun,
} from '@/features/schedules/hooks/useScheduleGroups'
import type {
  WorkflowChange,
  WorkflowChanges,
} from '@/features/schedules/hooks/useWorkflowDifferences'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import type { LaneCell, LaneWindow } from '@/features/schedules/utils/lane'
import type { SourceSlot } from '@/features/viewer/geo/layer-pairing'
import { useServerTime } from '@/api/hooks/useSchedules'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { parseUtc } from '@/features/executions/outputs/run-pairing'
import {
  CompareSideBadge,
  SLOT_FILL_CLASS,
} from '@/features/executions/components/CompareSideBadge'
import { getStatusMarkClass } from '@/features/executions/utils/job-status'
import { WorkflowChangeHint } from '@/features/schedules/components/WorkflowChangeHint'
import { PlannedRunMark } from '@/features/schedules/components/PlannedRunMark'
import { ChangeMarker, RunMark } from '@/features/schedules/components/RunMark'
import {
  countByStatus,
  laneLayout,
  lanePosition,
  laneSlices,
  markCorners,
  markReach,
  plannedMarks,
  tagShift,
} from '@/features/schedules/utils/lane'
import { completeRuns } from '@/features/schedules/hooks/useScheduleGroups'
import { useWorkflowChanges } from '@/features/schedules/hooks/useWorkflowChanges'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { useElementWidth } from '@/hooks/useElementWidth'
import { formatInZone } from '@/lib/datetime'
import { cn } from '@/lib/utils'

/** Below the row of workflow markers. */
const BAND = 'absolute top-2 bottom-0.5'
const MINUTE_MS = 60_000

export interface LaneCompare {
  /** Sides of the comparison by run. */
  sides: ReadonlyMap<string, SourceSlot>
  onPick: (runId: string) => void
}

interface RunLaneProps {
  /** Absent when the runs are of several schedules, or of none. */
  schedule?: ScheduleDefinitionResponse
  history: GroupRuns<TimelineRun>
  window: LaneWindow
  /** Runs to come, in epoch ms. */
  upcoming: ReadonlyArray<number>
  /** Shows the runs of a dense cell; absent leads to the schedule. */
  onZoom?: (from: number, to: number) => void
  /** Picks runs for a comparison and marks its sides; absent opens a run. */
  compare?: LaneCompare
}

export function RunLane({
  schedule,
  history,
  window,
  upcoming,
  onZoom,
  compare,
}: RunLaneProps) {
  const { t } = useTranslation('schedules')
  const { timeZone } = useServerTime()
  const runs = useMemo(() => completeRuns(history), [history])
  const { ref, width } = useElementWidth<HTMLDivElement>()
  const { cells, markWidth } = laneLayout(window, runs, width)
  const at = (value: string) => lanePosition(window, parseUtc(value))
  const changes = useWorkflowChanges(runs)
  const planned = plannedMarks(window, upcoming, width)
  const shown = runs.filter((run) => at(slotTime(run)) !== null)
  const reaches = markReach(
    shown.map((run) => ((at(slotTime(run)) ?? 0) / 100) * width),
    markWidth,
  )
  const reachOf = new Map(shown.map((run, i) => [run.run_id, reaches[i]]))
  const now = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS
  const nowAt = lanePosition(window, now)
  const pastWidth = nowAt ?? (now < window.bounds[0] ? 0 : 100)
  const { completeFrom } = history
  const loadedFrom =
    completeFrom === null
      ? 0
      : completeFrom >= window.bounds[window.bounds.length - 1]
        ? 100
        : (lanePosition(window, completeFrom) ?? 0)
  const tags = [...(compare?.sides ?? [])].flatMap(([runId, side]) => {
    const run = shown.find((other) => other.run_id === runId)
    if (!run) return []
    const left = markLeft(at(slotTime(run)) ?? 0, width, markWidth)
    return { side, middle: left + markWidth / 2 }
  })

  return (
    <div ref={ref} className={cn('relative h-8 min-w-0', compare && 'mb-6')}>
      <div
        className={cn(BAND, 'left-0 bg-muted/60')}
        style={{ width: `${pastWidth}%` }}
      />
      <div className={cn(BAND, 'inset-x-0 flex border-b border-border')}>
        {cells.map((cell) => (
          <div
            key={cell.start}
            className="min-w-0 flex-1 border-l border-border last:border-r"
          />
        ))}
      </div>
      {loadedFrom > 0 && (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                className={cn(
                  BAND,
                  'left-0 bg-[repeating-linear-gradient(135deg,var(--border)_0_1px,transparent_1px_5px)]',
                )}
                style={{ width: `${loadedFrom}%` }}
              />
            }
          />
          <TooltipContent>
            {onZoom
              ? t('lane.windowCapped', {
                  shown: runs.length.toLocaleString(),
                  total: history.total.toLocaleString(),
                })
              : t('lane.notLoaded')}
          </TooltipContent>
        </Tooltip>
      )}
      {nowAt !== null && (
        <span
          aria-hidden
          className="absolute inset-y-0 w-px bg-muted-foreground"
          style={{ left: `${nowAt}%` }}
        />
      )}
      {/* Before the runs: in a long window it would cover the latest ones. */}
      {schedule &&
        planned.map(({ slot, left }) => (
          <PlannedRunMark
            key={slot}
            schedule={schedule}
            slot={slot}
            isNext={slot === upcoming[0]}
            left={left}
          />
        ))}
      {cells.map((cell) =>
        cell.isDense ? (
          <DenseCell
            key={cell.start}
            cell={cell}
            window={window}
            width={width}
            scheduleId={schedule?.experiment_id}
            changes={changes}
            opensRuns={!compare}
            onZoom={onZoom}
            title={formatInZone(cell.start, timeZone, window.cellPattern)}
          />
        ) : (
          cell.runs.map((run) => (
            <span
              key={run.run_id}
              className="absolute inset-y-0"
              style={{
                left: markLeft(at(slotTime(run)) ?? 0, width, markWidth),
              }}
            >
              <RunMark
                run={run}
                changes={changes.get(run.run_id)}
                laneWidth={markWidth}
                reach={reachOf.get(run.run_id)}
                side={compare?.sides.get(run.run_id)}
                onPick={compare?.onPick}
              />
            </span>
          ))
        ),
      )}
      <SideTags tags={tags} />
    </div>
  )
}

/** Letters below the runs compared; two close ones move apart. */
function SideTags({
  tags,
}: {
  tags: ReadonlyArray<{ side: SourceSlot; middle: number }>
}) {
  const middles = tags.map((tag) => tag.middle)
  const shift = tagShift(middles)
  const first = Math.min(...middles)
  return tags.map(({ side, middle }, i) => {
    const isFirst = middle === first && middles.indexOf(first) === i
    return (
      <span
        key={side}
        className="pointer-events-none absolute top-full"
        style={{ left: middle }}
      >
        <span
          aria-hidden
          className={cn(
            'absolute top-0 h-1.5 w-2.5 -translate-x-1/2 [clip-path:polygon(50%_0,100%_100%,0_100%)]',
            SLOT_FILL_CLASS[side],
          )}
        />
        <span
          className="absolute top-1.5 -translate-x-1/2"
          style={{ left: isFirst ? -shift : shift }}
        >
          <CompareSideBadge side={side} className="h-4.5 w-4.5 rounded-sm" />
        </span>
      </span>
    )
  })
}

/** Whole pixels keep the gaps between the marks even; no mark leaves the lane. */
function markLeft(percent: number, width: number, markWidth: number): number {
  const left = Math.round((percent / 100) * width - markWidth / 2)
  return Math.max(0, Math.min(left, width - markWidth))
}

/** One bar for the cell, coloured by time, with a cut at each new workflow. */
function DenseCell({
  cell,
  window,
  width,
  scheduleId,
  changes,
  title,
  onZoom,
  opensRuns,
}: {
  cell: LaneCell<TimelineRun>
  window: LaneWindow
  /** Pixels of the lane. */
  width: number
  scheduleId: string | undefined
  changes: WorkflowChanges
  title: string
  onZoom: RunLaneProps['onZoom']
  /** A cut opens the first run with the new workflow. */
  opensRuns: boolean
}) {
  const { t } = useTranslation('executions')
  const { t: ts } = useTranslation('schedules')
  const counts = countByStatus(cell.runs)
  const label = `${title}: ${counts
    .map(([status, count]) => `${count} ${t(`status.${status}`)}`)
    .join(', ')}`
  const from = parseUtc(slotTime(cell.runs[0]))
  const to = parseUtc(slotTime(cell.runs[cell.runs.length - 1]))
  const slices = laneSlices(window, cell, width)
  const left = slices[0].left
  const last = slices[slices.length - 1]
  const bar = {
    'aria-label': label,
    className: cn(
      BAND,
      'rounded-[2px] before:absolute before:-inset-x-px before:inset-y-0 hover:brightness-90 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
    ),
    style: { left, width: last.left + last.width - left },
  }
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            onZoom || scheduleId === undefined ? (
              <button
                type="button"
                onClick={() => onZoom?.(from, to)}
                {...bar}
              />
            ) : (
              <Link
                to="/schedules/$scheduleId"
                params={{ scheduleId }}
                {...bar}
              />
            )
          }
        >
          {slices.map((slice) => (
            <span
              key={slice.left}
              className="absolute inset-y-0"
              style={{ left: slice.left - left, width: slice.width }}
            >
              <span
                className={cn(
                  'block h-full',
                  markCorners(slice.width),
                  getStatusMarkClass(slice.status),
                )}
              />
            </span>
          ))}
        </TooltipTrigger>
        <TooltipContent>
          {label}
          {onZoom && ` · ${ts('lane.zoom')}`}
        </TooltipContent>
      </Tooltip>
      {cell.runs
        .filter((run) => changes.has(run.run_id))
        .map((run) => (
          <ChangeLine
            key={run.run_id}
            run={run}
            changes={changes.get(run.run_id) ?? []}
            left={lanePosition(window, parseUtc(slotTime(run))) ?? 0}
            opensRun={opensRuns}
          />
        ))}
    </>
  )
}

/** Where a dense stretch moves on to a new workflow. */
function ChangeLine({
  run,
  changes,
  left,
  opensRun,
}: {
  run: TimelineRun
  changes: ReadonlyArray<WorkflowChange>
  left: number
  opensRun: boolean
}) {
  const { t } = useTranslation('schedules')
  const { timeZone } = useServerTime()
  const time = formatInZone(
    parseUtc(slotTime(run)),
    timeZone,
    'yyyy-MM-dd HH:mm',
  )
  const line = {
    'aria-label': [
      time,
      t('changes.title'),
      ...changes.map(({ text }) => text),
    ].join(' · '),
    className:
      'absolute top-0 bottom-0.5 flex w-2 -translate-x-1/2 flex-col items-center rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
    style: { left: `${left}%` },
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          opensRun ? (
            <Link
              to="/execute/$jobId"
              params={{ jobId: run.run_id }}
              {...line}
            />
          ) : (
            <span role="img" tabIndex={0} {...line} />
          )
        }
      >
        <ChangeMarker />
        <span className="mt-px w-px grow bg-card" />
      </TooltipTrigger>
      <TooltipContent>
        <WorkflowChangeHint title={time} changes={changes} />
      </TooltipContent>
    </Tooltip>
  )
}

/** Cell names above a stack of lanes. */
export function LaneAxis({ window }: { window: LaneWindow }) {
  const { timeZone } = useServerTime()
  return (
    <div className="flex text-xs text-muted-foreground tabular-nums">
      {window.bounds.slice(0, -1).map((start, i) => (
        <span
          key={start}
          className="min-w-0 flex-1 pl-1.5 whitespace-nowrap max-sm:even:invisible"
        >
          {formatInZone(start, timeZone, patternOf(window, i, timeZone))}
        </span>
      ))}
    </div>
  )
}

/** The day is named where it starts. */
function patternOf(window: LaneWindow, i: number, timeZone: string): string {
  const { bounds, cellPattern, sameDayPattern } = window
  if (sameDayPattern === undefined || i === 0) return cellPattern
  const day = (at: number) => formatInZone(at, timeZone, 'yyyy-MM-dd')
  return day(bounds[i]) === day(bounds[i - 1]) ? sameDayPattern : cellPattern
}
