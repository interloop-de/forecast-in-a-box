/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Runs on a time axis with ranges to look closer; a click opens a run or picks it. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import type { LaneCompare } from '@/features/schedules/components/RunLane'
import type {
  GroupRuns,
  TimelineRun,
} from '@/features/schedules/hooks/useScheduleGroups'
import type { LaneRange } from '@/features/schedules/utils/lane'
import { useServerTime } from '@/api/hooks/useSchedules'
import { H2, P } from '@/components/base/typography'
import { parseUtc } from '@/features/executions/outputs/run-pairing'
import { LaneRangeSwitch } from '@/features/schedules/components/LaneRangeSwitch'
import { LaneAxis, RunLane } from '@/features/schedules/components/RunLane'
import { completeRuns } from '@/features/schedules/hooks/useScheduleGroups'
import {
  daysWindow,
  hoursWindow,
  partAround,
  spanWindow,
} from '@/features/schedules/utils/lane'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { cn } from '@/lib/utils'

const MINUTE_MS = 60_000
const DAYS = 14
const RANGES: ReadonlyArray<LaneRange> = ['day', 'days', 'all']
/** Keeps a single run from filling the axis. */
const MIN_SPAN_MS = 180 * MINUTE_MS
const NO_SLOTS: ReadonlyArray<number> = []

interface RunTimelineProps {
  title: string
  /** Absent when the runs are of several schedules, or of none. */
  schedule?: ScheduleDefinitionResponse
  history: GroupRuns<TimelineRun>
  /** Runs to come, in epoch ms. */
  upcoming?: ReadonlyArray<number>
  /** Set while runs are picked for a comparison. */
  compare?: LaneCompare
  actions?: ReactNode
}

export function RunTimeline({
  title,
  schedule,
  history,
  upcoming = NO_SLOTS,
  compare,
  actions,
}: RunTimelineProps) {
  const { t } = useTranslation('schedules')
  const { timeZone } = useServerTime()
  const [range, setRange] = useState<LaneRange>('all')
  // Undefined until a range or a part is chosen.
  const [zoom, setZoom] = useState<{ from: number; to: number } | null>()
  // The runs compared at first; later picks do not move the axis.
  const [compared] = useState(() => [...(compare?.sides.keys() ?? [])])

  const now = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS
  const runs = completeRuns(history)
  const part = zoom === undefined ? partAround(runs, compared) : zoom
  const partFrom = part?.from
  const partTo = part?.to
  const oldest = runs.at(0)
  const newest = runs.at(-1)
  const end = upcoming.at(-1) ?? (newest && parseUtc(slotTime(newest)))
  // A new schedule starts with its first run to come.
  const from = oldest ? parseUtc(slotTime(oldest)) : upcoming.at(0)
  const window = useMemo(() => {
    if (partFrom !== undefined && partTo !== undefined) {
      return spanWindow(partFrom, partTo, timeZone)
    }
    if (range === 'days') return daysWindow(now, DAYS, timeZone)
    if (range === 'day' || from === undefined || end === undefined) {
      return hoursWindow(now, timeZone)
    }
    return spanWindow(from, Math.max(end, from + MIN_SPAN_MS), timeZone)
  }, [partFrom, partTo, range, from, end, now, timeZone])
  const isAll = schedule !== undefined && history.completeFrom === null

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <H2
            className={cn('font-semibold', compare ? 'text-sm' : 'text-base')}
          >
            {title}
          </H2>
          {/* Its last label is only known with the runs. */}
          <div className={cn(history.isPending && 'invisible')}>
            <LaneRangeSwitch
              range={part ? null : range}
              ranges={RANGES}
              days={DAYS}
              limit={isAll ? undefined : runs.length}
              onChange={(next) => {
                setZoom(null)
                setRange(next)
              }}
            />
          </div>
        </div>
        {actions}
      </div>
      {/* The axis is only known with the runs. */}
      <div
        className={cn('flex flex-col gap-2', history.isPending && 'invisible')}
      >
        <LaneAxis window={window} />
        <RunLane
          schedule={schedule}
          history={history}
          window={window}
          upcoming={upcoming}
          onZoom={(zoomFrom, zoomTo) => setZoom({ from: zoomFrom, to: zoomTo })}
          compare={compare}
        />
        {history.isError && (
          <P className="text-sm text-danger">{t('errors.runsNotLoaded')}</P>
        )}
      </div>
    </div>
  )
}
