/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** How often a schedule runs, and when it runs next or that it is disabled. */

import { formatDistanceToNow } from 'date-fns'
import { useTranslation } from 'react-i18next'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import { useScheduleNextRun, useServerTime } from '@/api/hooks/useSchedules'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { formatLocalDateTime } from '@/features/schedules/utils/cron'
import { scheduleTiming } from '@/features/schedules/utils/schedule-groups'

export function ScheduleCadence({
  schedule,
}: {
  schedule: ScheduleDefinitionResponse
}) {
  const { t } = useTranslation('schedules')
  const { serverTimeToLocal, timeZone } = useServerTime()
  const { data: nextRunRaw } = useScheduleNextRun(
    schedule.enabled ? schedule.experiment_id : undefined,
  )
  const nextRun = nextRunRaw
    ? serverTimeToLocal(nextRunRaw, { roundMinute: true })
    : null
  return (
    <>
      {scheduleTiming(schedule, timeZone)}
      {nextRun && (
        <Tooltip>
          <TooltipTrigger render={<span className="text-muted-foreground" />}>
            {' · '}
            {t('list.nextRun', {
              when: formatDistanceToNow(nextRun, { addSuffix: true }),
            })}
          </TooltipTrigger>
          <TooltipContent>
            {formatLocalDateTime(nextRun, timeZone)}
          </TooltipContent>
        </Tooltip>
      )}
    </>
  )
}
