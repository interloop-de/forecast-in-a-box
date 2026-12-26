/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Tooltip of a run: what it is, what it produced and what changed before it. */

import { useTranslation } from 'react-i18next'
import type { TimelineRun } from '@/features/schedules/hooks/useScheduleGroups'
import type { WorkflowChange } from '@/features/schedules/hooks/useWorkflowDifferences'
import { useServerTime } from '@/api/hooks/useSchedules'
import { useRunsWithBaseTime } from '@/features/executions/hooks/useRunsWithBaseTime'
import {
  parseUtc,
  readablePlots,
  runBaseTimes,
} from '@/features/executions/outputs/run-pairing'
import { getStatusBarColor } from '@/features/executions/utils/job-status'
import { runDuration } from '@/features/executions/utils/run-duration'
import { WorkflowChangeList } from '@/features/schedules/components/WorkflowChangeHint'
import {
  HintRows,
  baseTimeLines,
} from '@/features/schedules/components/HintRows'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { formatInZone, formatInZoneWithOffset } from '@/lib/datetime'
import { cn } from '@/lib/utils'

const TIME_PATTERN = 'yyyy-MM-dd HH:mm'

interface RunHintProps {
  run: TimelineRun
  /** Undefined without a change; empty when it is unknown what changed. */
  changes: ReadonlyArray<WorkflowChange> | undefined
  /** What a click does. */
  action: string
}

export function RunHint({ run, changes, action }: RunHintProps) {
  const { t } = useTranslation(['executions', 'schedules'])
  const { serverTimeToLocal, timeZone } = useServerTime()
  const { runs, isPending } = useRunsWithBaseTime([run.run_id])
  const { detail, builder, name } = runs[0]
  const slot = slotTime(run)
  const lateBy = Math.round(
    (parseUtc(run.created_at) - parseUtc(slot)) / 60_000,
  )
  const plots = detail ? readablePlots(detail).length : 0
  const outputs = Object.keys(detail?.outputs ?? {}).length
  // Every row is there from the start, so the tooltip keeps its height.
  const asked = (value: string) =>
    isPending ? '...' : detail ? value : t('runHint.unknown')

  const rows = [
    // The runs of a schedule share its name.
    ...(run.schedule
      ? []
      : [[t('runHint.name'), asked(name ?? t('runHint.unknown'))]]),
    [
      t('runHint.baseTime'),
      asked(
        baseTimeLines(detail ? runBaseTimes(detail, builder) : [], timeZone) ||
          t('runHint.unknown'),
      ),
    ],
    ...(run.schedule
      ? [
          [
            t('runHint.scheduled'),
            formatInZoneWithOffset(
              serverTimeToLocal(slot, { roundMinute: true }),
              timeZone,
              TIME_PATTERN,
            ),
          ],
        ]
      : []),
    [
      t('runHint.started'),
      run.attempt_count > 1
        ? t('runHint.restarted', {
            number: run.attempt_count,
            time: formatInZone(
              serverTimeToLocal(run.created_at),
              timeZone,
              TIME_PATTERN,
            ),
          })
        : lateBy > 0
          ? t('runHint.late', { count: lateBy })
          : formatInZone(
              serverTimeToLocal(run.created_at),
              timeZone,
              TIME_PATTERN,
            ),
    ],
    [t('runHint.duration'), asked(detail ? runDuration(detail, t) : '')],
    [
      t('runHint.results'),
      asked(
        outputs === 0
          ? t('runHint.none')
          : [
              t('runHint.plots', { count: plots }),
              t('runHint.outputs', { count: outputs }),
            ].join(', '),
      ),
    ],
  ]

  return (
    <div className="flex min-w-56 flex-col gap-1.5 py-0.5">
      <span className="flex items-center gap-1.5 font-medium">
        <span
          className={cn('h-2 w-2 rounded-full', getStatusBarColor(run.status))}
        />
        {t(`status.${run.status}`)}
      </span>
      <HintRows rows={rows} />
      {changes && (
        <div className="flex flex-col gap-0.5 border-t border-border pt-1.5">
          <span className="font-medium">{t('schedules:changes.title')}</span>
          <WorkflowChangeList changes={changes} />
        </div>
      )}
      <span className="text-muted-foreground">{action}</span>
    </div>
  )
}
