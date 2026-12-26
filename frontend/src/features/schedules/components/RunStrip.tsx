/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The runs of a schedule around one of them; a click opens another. */

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { ReactElement, ReactNode } from 'react'
import type { RunSeries } from '@/features/schedules/hooks/useRunSeries'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { MoreRuns } from '@/features/schedules/components/MoreRuns'
import { RunMarks } from '@/features/schedules/components/RunMarks'
import { keepView } from '@/features/schedules/utils/keep-view'
import { STRIP_SIZE } from '@/features/schedules/utils/strip'
import { cn } from '@/lib/utils'

interface RunStripProps {
  series: RunSeries
  /** Position of the first run shown. */
  start: number
  /** Run that is being opened; marked right away. */
  openingRunId?: string
}

export function RunStrip({
  series: { runs, total, index },
  start,
  openingRunId,
}: RunStripProps) {
  const { t } = useTranslation('executions')
  const hasMore = total > STRIP_SIZE

  return (
    <span className="inline-flex max-w-full items-center gap-px sm:gap-0.5">
      {hasMore && (
        <MoreRuns side="earlier" count={total - runs.length + start} />
      )}
      <Step
        runId={index > 0 ? runs[index - 1].run_id : undefined}
        label={t('series.previous')}
      >
        <ChevronLeft className="h-4 w-4" />
      </Step>
      <RunMarks
        runs={runs}
        start={start}
        count={STRIP_SIZE}
        currentRunId={openingRunId ?? runs[index].run_id}
      />
      <Step runId={runs.at(index + 1)?.run_id} label={t('series.next')}>
        <ChevronRight className="h-4 w-4" />
      </Step>
      {hasMore && (
        <MoreRuns side="later" count={runs.length - start - STRIP_SIZE} />
      )}
    </span>
  )
}

function Step({
  runId,
  label,
  children,
}: {
  runId: string | undefined
  label: string
  children: ReactNode
}) {
  const className = cn(
    'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none aria-disabled:opacity-30 aria-disabled:hover:bg-transparent',
  )
  const target: ReactElement =
    runId === undefined ? (
      <span
        role="link"
        aria-disabled="true"
        aria-label={label}
        className={className}
      />
    ) : (
      <Link
        to="/execute/$jobId"
        params={{ jobId: runId }}
        search={keepView}
        resetScroll={false}
        aria-label={label}
        className={className}
      />
    )
  return (
    <Tooltip>
      <TooltipTrigger render={target}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
