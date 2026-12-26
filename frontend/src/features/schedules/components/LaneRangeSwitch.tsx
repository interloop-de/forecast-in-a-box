/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Time range of run lanes, with the control that switches it. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LaneRange, LaneWindow } from '@/features/schedules/utils/lane'
import { useServerTime } from '@/api/hooks/useSchedules'
import {
  daysWindow,
  defaultRange,
  hoursWindow,
} from '@/features/schedules/utils/lane'
import { cn } from '@/lib/utils'

const MINUTE_MS = 60_000
const GLANCE_RANGES: ReadonlyArray<LaneRange> = ['day', 'days']

/** Starts with the range in which the runs are told apart. */
export function useLaneRange(cronExprs: ReadonlyArray<string>, days: number) {
  const { timeZone } = useServerTime()
  const [chosen, setRange] = useState<LaneRange | null>(null)
  const range = chosen ?? defaultRange(cronExprs, days)
  const now = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS
  const window = useMemo<LaneWindow>(
    () =>
      range === 'day'
        ? hoursWindow(now, timeZone)
        : daysWindow(now, days, timeZone),
    [range, now, days, timeZone],
  )
  return { range, setRange, window }
}

export function LaneRangeSwitch({
  range,
  ranges = GLANCE_RANGES,
  days,
  limit,
  onChange,
}: {
  /** Null while the lane shows a part of its own. */
  range: LaneRange | null
  ranges?: ReadonlyArray<LaneRange>
  days: number
  /** Runs that are loaded when it is not all of them. */
  limit?: number
  onChange: (range: LaneRange) => void
}) {
  const { t } = useTranslation('schedules')
  return (
    <div
      role="group"
      aria-label={t('lane.range')}
      className="flex items-center gap-1 text-sm font-medium text-muted-foreground"
    >
      {ranges.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={range === option}
          onClick={() => onChange(option)}
          className={cn(
            'rounded-md px-3 py-1 transition-colors',
            range === option ? 'bg-primary/10 text-primary' : 'hover:bg-muted',
          )}
        >
          {option === 'day'
            ? t('lane.hours', { count: 24 })
            : option === 'days'
              ? t('lane.days', { count: days })
              : limit === undefined
                ? t('lane.all')
                : t('lane.last', { shown: limit.toLocaleString() })}
        </button>
      ))}
    </div>
  )
}
