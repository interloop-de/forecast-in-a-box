/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Counts the runs left out on one side of a row of marks; keeps its place at zero. */

import { useTranslation } from 'react-i18next'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export function MoreRuns({
  count,
  side,
}: {
  count: number
  side: 'earlier' | 'later'
}) {
  const { t } = useTranslation('schedules')
  const className = cn(
    'hidden w-7 shrink-0 text-xs text-muted-foreground tabular-nums sm:inline-block',
    side === 'earlier' && 'text-right',
  )
  if (count <= 0) return <span aria-hidden className={className} />
  return (
    <Tooltip>
      <TooltipTrigger render={<span className={className} />}>
        +{count}
      </TooltipTrigger>
      <TooltipContent>
        {side === 'earlier'
          ? t('more.earlier', { count })
          : t('more.later', { count })}
      </TooltipContent>
    </Tooltip>
  )
}
