/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Says in the builder header whether the workflow runs on a schedule. */

import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import { useScheduleNextRun, useServerTime } from '@/api/hooks/useSchedules'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { triggerOfSchedule } from '@/features/schedules/utils/trigger'
import { cronToHumanReadable } from '@/features/schedules/utils/cron'
import {
  scheduleName,
  workflowUsedUntil,
} from '@/features/schedules/utils/schedule-groups'
import { formatInZone } from '@/lib/datetime'

const LINE =
  'min-w-0 truncate rounded-sm tabular-nums underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'

interface ScheduleContextLineProps {
  /** Blueprint in the builder. */
  fableId: string | null
  /** The workflow descends from the one of the related schedule. */
  isVariation: boolean
  editing: ScheduleGroup | undefined
  related: ReadonlyArray<ScheduleGroup>
  /** Without a schedule, the workflow is known to run once. */
  isSingle: boolean
}

export function ScheduleContextLine({
  fableId,
  isVariation,
  editing,
  related,
  isSingle,
}: ScheduleContextLineProps) {
  const { t } = useTranslation('configure')
  const { serverTimeToLocal, timeZone } = useServerTime()
  const schedule = editing?.current
  const { data: nextRun } = useScheduleNextRun(
    schedule?.enabled ? schedule.experiment_id : undefined,
  )
  if (!schedule && related.length === 0) {
    return isSingle ? (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <TriggerSign trigger="single" />
        <Tooltip>
          <TooltipTrigger render={<span className="truncate" />}>
            {t('schedule.single')}
          </TooltipTrigger>
          <TooltipContent>{t('schedule.singleHint')}</TooltipContent>
        </Tooltip>
      </span>
    ) : null
  }

  const usedUntil = editing && workflowUsedUntil(editing, fableId)
  const text = schedule
    ? [
        t('schedule.editing'),
        usedUntil &&
          t('schedule.startingFrom', {
            time: formatInZone(
              serverTimeToLocal(usedUntil),
              timeZone,
              'd MMM HH:mm',
            ),
          }),
        cronToHumanReadable(schedule.cron_expr, timeZone),
        schedule.enabled
          ? nextRun &&
            t('schedule.next', {
              time: formatInZone(
                serverTimeToLocal(nextRun, { roundMinute: true }),
                timeZone,
                'd MMM HH:mm',
              ),
            })
          : t('schedule.disabled'),
      ]
        .filter(Boolean)
        .join(' · ')
    : related.length === 1
      ? t(isVariation ? 'schedule.variationOf' : 'schedule.runsOn', {
          name: scheduleName(related[0].current),
        })
      : t('schedule.runsOnCount', { count: related.length })
  const only = schedule ?? (related.length === 1 ? related[0].current : null)

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <TriggerSign
        trigger={
          schedule
            ? triggerOfSchedule(schedule)
            : isVariation
              ? 'single'
              : 'schedule'
        }
      />
      <Tooltip>
        <TooltipTrigger
          render={
            only ? (
              <Link
                to="/schedules/$scheduleId"
                params={{ scheduleId: only.experiment_id }}
                className={LINE}
              />
            ) : (
              <Link to="/schedules" className={LINE} />
            )
          }
        >
          {text}
        </TooltipTrigger>
        <TooltipContent>
          {schedule
            ? t('schedule.editingHint')
            : isVariation
              ? t('schedule.variationHint')
              : t('schedule.runsOnHint')}
        </TooltipContent>
      </Tooltip>
    </span>
  )
}
