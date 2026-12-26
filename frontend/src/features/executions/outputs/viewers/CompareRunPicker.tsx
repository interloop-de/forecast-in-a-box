/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Opens the attempts and the timeline of runs that one side of a comparison can show. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { P } from '@/components/base/typography'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { CompareTimeline } from '@/features/executions/components/CompareTimeline'

interface CompareRunPickerProps extends Omit<
  ComponentProps<typeof CompareTimeline>,
  'series' | 'actions'
> {
  /** Undefined while it is not known whether a schedule started the run. */
  series: ComponentProps<typeof CompareTimeline>['series'] | undefined
  /** Attempts on offer, newest first. */
  attempts?: ReadonlyArray<number>
  latestAttempt?: number
  /** Attempt on this side. */
  attempt?: number | null
  onPickAttempt?: (attempt: number) => void
  align: 'start' | 'end'
  trigger: ReactElement
  children: ReactNode
}

export function CompareRunPicker({
  attempts = [],
  latestAttempt,
  attempt,
  onPickAttempt,
  align,
  trigger,
  children,
  series,
  onPick,
  ...timeline
}: CompareRunPickerProps) {
  const { t } = useTranslation('executions')
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent
        align={align}
        className="dark w-[min(64rem,calc(100vw-2rem))]"
        // The keys of the viewer behind stay out of it.
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false)
          event.stopPropagation()
        }}
      >
        {attempts.length > 0 && (
          <div
            role="group"
            aria-label={t('outputs.compare.attempts')}
            className="flex flex-wrap items-center gap-2"
          >
            <span className="mr-2 text-sm font-semibold">
              {t('outputs.compare.attempts')}
            </span>
            {attempts.map((number) => (
              <Button
                key={number}
                size="sm"
                variant="outline"
                aria-pressed={number === attempt}
                className="aria-pressed:bg-muted"
                onClick={() => {
                  setOpen(false)
                  onPickAttempt?.(number)
                }}
              >
                {t('attempts.attempt', { number })}
                {number === latestAttempt && (
                  <span className="text-muted-foreground">
                    · {t('attempts.latest')}
                  </span>
                )}
              </Button>
            ))}
          </div>
        )}
        {series === undefined ? (
          <P className="text-sm text-muted-foreground">
            {t('compareRuns.loading')}
          </P>
        ) : (
          <CompareTimeline
            {...timeline}
            series={series}
            onPick={(runId) => {
              setOpen(false)
              onPick(runId)
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}
