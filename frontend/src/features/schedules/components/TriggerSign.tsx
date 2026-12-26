/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The round sign for how runs start: a clock for a schedule, crossed out when disabled, a play mark for a single run. */

import { CirclePlay, Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import type { Trigger } from '@/features/schedules/utils/trigger'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { ClockOff } from '@/features/schedules/components/ClockOff'
import { cn } from '@/lib/utils'

const LABEL_KEY = {
  schedule: 'sign.schedule',
  scheduleOff: 'sign.scheduleOff',
  single: 'sign.single',
} as const satisfies Record<Trigger, string>

const ICON = {
  schedule: Clock,
  scheduleOff: ClockOff,
  single: CirclePlay,
} as const satisfies Record<Trigger, LucideIcon>

export function TriggerSign({
  trigger,
  className,
}: {
  trigger: Trigger
  className?: string
}) {
  const { t } = useTranslation('schedules')
  const label = t(LABEL_KEY[trigger])
  const Icon = ICON[trigger]
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={label}
            className="inline-flex shrink-0"
          />
        }
      >
        <Icon className={cn('size-4.5 text-muted-foreground', className)} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
