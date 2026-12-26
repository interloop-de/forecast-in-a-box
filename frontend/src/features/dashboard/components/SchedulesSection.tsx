/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Active schedules on the Overview: when they run, how it went, and the newest result. */

import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { LaneWindow } from '@/features/schedules/utils/lane'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import { useScheduleNextRun, useServerTime } from '@/api/hooks/useSchedules'
import { H2, P } from '@/components/base/typography'
import { Card } from '@/components/ui/card'
import { NewestResult } from '@/features/dashboard/components/NewestResult'
import {
  LANE_RUNS,
  lastFinished,
} from '@/features/dashboard/hooks/useSchedulesSummary'
import {
  LaneRangeSwitch,
  useLaneRange,
} from '@/features/schedules/components/LaneRangeSwitch'
import { LaneAxis, RunLane } from '@/features/schedules/components/RunLane'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { triggerOfSchedule } from '@/features/schedules/utils/trigger'
import {
  useGroupRuns,
  useScheduleGroups,
} from '@/features/schedules/hooks/useScheduleGroups'
import { cronToHumanReadable } from '@/features/schedules/utils/cron'
import { scheduleName } from '@/features/schedules/utils/schedule-groups'
import { upcomingSlots } from '@/features/schedules/utils/upcoming-slots'
import { formatInZone } from '@/lib/datetime'

const MAX_LANES = 6
const LANE_DAYS = 7
const ROW =
  'grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-x-6 gap-y-2 lg:grid-cols-[20rem_minmax(0,1fr)_8rem]'

export function SchedulesSection() {
  const { t } = useTranslation('dashboard')
  const { groups } = useScheduleGroups()
  const active = groups.filter(({ current }) => current.enabled)
  const { range, setRange, window } = useLaneRange(
    active.map(({ current }) => current.cron_expr),
    LANE_DAYS,
  )
  if (active.length === 0) return null

  return (
    <Card className="p-8">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <H2 className="text-xl font-semibold">{t('schedules.title')}</H2>
          <P className="mt-1 text-muted-foreground">
            {t('schedules.subtitle')}
          </P>
        </div>
        <div className="flex shrink-0 items-center gap-6">
          <LaneRangeSwitch range={range} days={LANE_DAYS} onChange={setRange} />
          <Link
            to="/schedules"
            className="inline-flex shrink-0 items-center text-sm font-medium text-primary hover:underline"
          >
            {active.length > MAX_LANES
              ? t('schedules.viewAllCount', { count: groups.length })
              : t('schedules.viewAll')}
            <ChevronRight className="ml-0.5 h-3 w-3" />
          </Link>
        </div>
      </div>
      <div className={ROW}>
        <span className="hidden lg:block" />
        <div className="max-lg:col-span-2">
          <LaneAxis window={window} />
        </div>
        <span className="text-xs text-muted-foreground max-lg:hidden">
          {t('schedules.newest')}
        </span>
      </div>
      <ul className="divide-y divide-border">
        {active.slice(0, MAX_LANES).map((group) => (
          <ScheduleLane
            key={group.current.experiment_id}
            group={group}
            window={window}
          />
        ))}
      </ul>
    </Card>
  )
}

function ScheduleLane({
  group,
  window,
}: {
  group: ScheduleGroup
  window: LaneWindow
}) {
  const { t } = useTranslation('dashboard')
  const { serverTimeToLocal, timeZone } = useServerTime()
  const { current } = group
  const id = current.experiment_id
  const history = useGroupRuns(group, LANE_RUNS)
  const { data: nextRun } = useScheduleNextRun(id)
  const name = scheduleName(current)
  const last = lastFinished(history.runs)

  return (
    <li className={`${ROW} py-3`}>
      <div className="min-w-0 text-sm">
        <div className="flex min-w-0 items-center gap-1.5">
          <TriggerSign trigger={triggerOfSchedule(current)} />
          <Link
            to="/schedules/$scheduleId"
            params={{ scheduleId: id }}
            className="truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {name}
          </Link>
        </div>
        <p className="truncate text-muted-foreground tabular-nums">
          {cronToHumanReadable(current.cron_expr, timeZone)}
        </p>
        <p className="truncate text-muted-foreground tabular-nums">
          {last?.status === 'failed' ? (
            <span className="text-danger">{t('schedules.lastFailed')}</span>
          ) : (
            nextRun &&
            t('schedules.next', {
              time: formatInZone(
                serverTimeToLocal(nextRun, { roundMinute: true }),
                timeZone,
                'd MMM HH:mm',
              ),
            })
          )}
        </p>
      </div>
      {/* Narrow: the lane goes below the name and the result. */}
      <div className="min-w-0 max-lg:order-last max-lg:col-span-2">
        <RunLane
          schedule={current}
          history={history}
          window={window}
          upcoming={upcomingSlots(current.cron_expr, nextRun)}
        />
      </div>
      <NewestResult name={name} history={history} />
    </li>
  )
}
