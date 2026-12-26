/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** A run that is still to come: a hollow mark that tells its time and base time. */

import { formatDistanceToNow } from 'date-fns'
import { useTranslation } from 'react-i18next'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import { useServerTime } from '@/api/hooks/useSchedules'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  HintRows,
  baseTimeLines,
} from '@/features/schedules/components/HintRows'
import { useSlotBaseTimes } from '@/features/schedules/hooks/useSlotBaseTimes'
import { formatInZoneWithOffset } from '@/lib/datetime'

interface PlannedRunProps {
  schedule: ScheduleDefinitionResponse
  /** Epoch ms. */
  slot: number
  isNext: boolean
}

export function PlannedRunMark({
  left,
  ...planned
}: PlannedRunProps & {
  /** Place on the lane in percent. */
  left: number
}) {
  const { t } = useTranslation('schedules')
  const { timeZone } = useServerTime()
  const time = formatInZoneWithOffset(
    new Date(planned.slot),
    timeZone,
    'yyyy-MM-dd HH:mm',
  )
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={`${t(planned.isNext ? 'lane.next' : 'lane.planned')} ${time}`}
            className="absolute inset-y-0 flex w-2.5 -translate-x-1/2 justify-center pt-2 pb-0.5"
            style={{ left: `${left}%` }}
          />
        }
      >
        <span className="w-1.5 rounded-[2px] border border-muted-foreground/50 bg-card" />
      </TooltipTrigger>
      <TooltipContent>
        <PlannedRunHint {...planned} time={time} />
      </TooltipContent>
    </Tooltip>
  )
}

function PlannedRunHint({
  schedule,
  slot,
  isNext,
  time,
}: PlannedRunProps & { time: string }) {
  const { t } = useTranslation(['schedules', 'executions'])
  const { timeZone } = useServerTime()
  const { baseTimes, isPending } = useSlotBaseTimes(
    { id: schedule.blueprint_id, version: schedule.blueprint_version },
    slot,
  )
  return (
    <div className="flex min-w-56 flex-col gap-1.5 py-0.5">
      <span className="flex items-center gap-1.5 font-medium">
        <span className="h-2 w-2 rounded-full border border-muted-foreground" />
        {t(isNext ? 'lane.next' : 'lane.planned')}
      </span>
      <HintRows
        rows={[
          [
            t('executions:runHint.baseTime'),
            isPending
              ? '...'
              : baseTimeLines(baseTimes, timeZone) ||
                t('executions:runHint.unknown'),
          ],
          [t('executions:runHint.scheduled'), time],
        ]}
      />
      <span className="text-muted-foreground">
        {formatDistanceToNow(slot, { addSuffix: true })}
      </span>
    </div>
  )
}
