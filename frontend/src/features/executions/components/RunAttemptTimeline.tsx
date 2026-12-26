/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The attempt switcher of the run page. */

import { useTranslation } from 'react-i18next'
import { RunAttemptChips } from './RunAttemptChips'
import type { JobExecutionDetail } from '@/api/types/job.types'
import { cn } from '@/lib/utils'

interface RunAttemptTimelineProps {
  jobId: string
  /** The latest attempt, as the page already polls it. */
  latest: JobExecutionDetail
  /** Attempt on screen. */
  viewed: number
  onSelect: (attempt: number) => void
  /** Opens the plots of the attempt on screen next to those of `attempt`. */
  onCompare: (attempt: number) => void
}

export function RunAttemptTimeline({
  jobId,
  latest,
  viewed,
  onSelect,
  onCompare,
}: RunAttemptTimelineProps) {
  const { t } = useTranslation('executions')
  const attemptCount = latest.attempt_count
  if (attemptCount <= 1) return null
  const onLatest = viewed === attemptCount

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
      <RunAttemptChips
        jobId={jobId}
        attemptCount={attemptCount}
        latest={latest}
        viewed={viewed}
        onSelect={onSelect}
      />

      {/* Always laid out: nothing moves when they show. */}
      {(
        [
          ['attempts.backToLatest', onSelect],
          ['attempts.compareLatest', onCompare],
        ] as const
      ).map(([key, onClick]) => (
        <button
          key={key}
          type="button"
          onClick={() => onClick(attemptCount)}
          className={cn(
            'rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
            onLatest && 'invisible',
          )}
        >
          {t(key)}
        </button>
      ))}
    </span>
  )
}
