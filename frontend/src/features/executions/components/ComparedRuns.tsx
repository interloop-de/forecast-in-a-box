/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Names the runs picked for a comparison by what sets them apart. */

import { useTranslation } from 'react-i18next'
import { COMPARED_RUNS, baseTimesOf } from '../utils/run-comparison'
import { BaseTimes } from './BaseTimes'
import { CompareSideBadge } from './CompareSideBadge'
import type { RunWithBaseTime } from '../hooks/useRunsWithBaseTime'
import { useServerTime } from '@/api/hooks/useSchedules'
import { formatInZone } from '@/lib/datetime'

export function ComparedRuns({
  runs,
}: {
  /** Side A, then side B once it is picked. */
  runs: ReadonlyArray<RunWithBaseTime>
}) {
  const { t } = useTranslation('executions')
  const { serverTimeToLocal, timeZone } = useServerTime()
  if (runs.length === 0 || !runs.every((run) => run.detail)) return null
  const bases = runs.map((run) => baseTimesOf(run).join())
  // Two runs of one forecast are told apart by their start.
  const byBase = !bases.includes('') && new Set(bases).size === bases.length
  const isPair = runs.length === COMPARED_RUNS

  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
      <span>
        {byBase ? t('compareRuns.baseTime') : t('compareRuns.started')}
      </span>
      {runs.map(({ runId, detail }, i) => (
        <span
          key={runId}
          className="flex items-center gap-x-1.5 text-foreground"
        >
          {isPair && (
            <CompareSideBadge side={i === 0 ? 'a' : 'b'} className="h-5 w-5" />
          )}
          <span>
            {byBase ? (
              <BaseTimes run={runs[i]} />
            ) : (
              formatInZone(
                serverTimeToLocal(detail?.created_at ?? ''),
                timeZone,
                'yyyy-MM-dd HH:mm',
              )
            )}
          </span>
        </span>
      ))}
    </span>
  )
}
