/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Stat card about all schedules; opens a list of them. */

import { formatDistanceToNow } from 'date-fns'
import { ArrowRight, Clock, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { ScheduleSummary } from '@/features/dashboard/hooks/useSchedulesSummary'
import { SummaryPopover } from '@/components/common/SummaryPopover'
import { StatCard } from '@/features/dashboard/components/StatCard'
import { useSchedulesSummary } from '@/features/dashboard/hooks/useSchedulesSummary'
import { ScheduleCadence } from '@/features/schedules/components/ScheduleCadence'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { scheduleName } from '@/features/schedules/utils/schedule-groups'
import { triggerOfSchedule } from '@/features/schedules/utils/trigger'
import { cn } from '@/lib/utils'

/** Schedules the list names; the rest is a click away. */
const MAX_ROWS = 6

export function ScheduleStatCard() {
  const { t } = useTranslation(['dashboard', 'schedules'])
  const { active, disabled, isPending, isError } = useSchedulesSummary()
  const all = [...active, ...disabled]
  const failed = active.filter(({ hasFailed }) => hasFailed).length
  const nextRun = active.at(0)?.nextRun ?? null

  const text = isError
    ? {
        value: t('welcome.schedules.unknown'),
        subtext: t('welcome.schedules.loadFailed'),
      }
    : all.length === 0
      ? {
          value: t('welcome.schedules.none'),
          subtext: t('welcome.schedules.noneHint'),
        }
      : {
          value: t('welcome.schedules.enabled', { count: active.length }),
          subtext: [
            nextRun !== null &&
              t('schedules:list.nextRun', {
                when: formatDistanceToNow(nextRun, { addSuffix: true }),
              }),
            disabled.length > 0 &&
              t('welcome.schedules.disabled', { count: disabled.length }),
          ]
            .filter(Boolean)
            .join(' · '),
        }

  return (
    <SummaryPopover
      align="start"
      contentClassName="w-88"
      trigger={
        <StatCard
          label={t('schedules.title')}
          icon={<Clock className="h-4 w-4" />}
          value={
            isPending ? (
              <Loader2 className="my-1 h-5 w-5 animate-spin text-muted-foreground" />
            ) : (
              <>
                <span className="text-lg font-semibold">{text.value}</span>
                {failed > 0 && (
                  <span className="ml-auto text-sm text-danger">
                    {t('welcome.schedules.failed', { count: failed })}
                  </span>
                )}
              </>
            )
          }
          // Keeps its line while there is nothing to say.
          subtext={(!isPending && text.subtext) || '\u00a0'}
          className="cursor-pointer transition-colors hover:bg-muted/80"
        />
      }
      title={
        <Link
          to="/schedules"
          className="flex items-center gap-2 transition-colors hover:text-primary"
        >
          <Clock className="h-4 w-4 text-primary" />
          {t('schedules.title')}
        </Link>
      }
      footer={
        <div className="space-y-2 border-t pt-2">
          <div className="flex items-center justify-between px-2">
            <span className="text-sm font-medium">
              {t('welcome.schedules.total')}
            </span>
            <span className="text-sm font-medium tabular-nums">
              {isPending ? '...' : all.length}
            </span>
          </div>
          <Link
            to="/schedules"
            className="flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-primary transition-colors hover:bg-muted/80"
          >
            {t('welcome.actions.scheduledForecasts')}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      }
    >
      {all.length === 0 ? (
        <p className="px-2 text-sm text-muted-foreground">{text.subtext}</p>
      ) : (
        <ul className="space-y-1">
          {all.slice(0, MAX_ROWS).map((summary) => (
            <ScheduleRow
              key={summary.group.current.experiment_id}
              summary={summary}
            />
          ))}
        </ul>
      )}
    </SummaryPopover>
  )
}

function ScheduleRow({
  summary: {
    group: { current },
    hasFailed,
  },
}: {
  summary: ScheduleSummary
}) {
  const { t } = useTranslation('dashboard')
  return (
    <li>
      <Link
        to="/schedules/$scheduleId"
        params={{ scheduleId: current.experiment_id }}
        className="flex flex-col gap-0.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/50"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <TriggerSign trigger={triggerOfSchedule(current)} />
          <span
            className={cn(
              'truncate font-medium',
              !current.enabled && 'text-muted-foreground',
            )}
          >
            {scheduleName(current)}
          </span>
        </span>
        <span className="text-muted-foreground">
          <ScheduleCadence schedule={current} />
        </span>
        {hasFailed && (
          <span className="text-danger">{t('schedules.lastFailed')}</span>
        )}
      </Link>
    </li>
  )
}
