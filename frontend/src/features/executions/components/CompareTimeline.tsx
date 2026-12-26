/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Picks a run to compare with on a timeline: of the schedule, else of the recent runs. */

import { useTranslation } from 'react-i18next'
import { useRecentHistory } from '../hooks/useRecentHistory'
import type { ReactNode } from 'react'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import type { SourceSlot } from '@/features/viewer/geo/layer-pairing'
import type { RunSeries } from '@/features/schedules/hooks/useRunSeries'
import type {
  GroupRuns,
  TimelineRun,
} from '@/features/schedules/hooks/useScheduleGroups'
import { P } from '@/components/base/typography'
import { RunTimeline } from '@/features/schedules/components/RunTimeline'

interface CompareTimelineProps {
  /** Side A. */
  runId: string
  /** Side B; undefined before one is picked. */
  other: string | undefined
  /** Null for a run that no schedule started. */
  series: RunSeries | null
  /** Names what a click does; by default it picks side B. */
  title?: string
  /** Leaves out recent runs without a plot of this block. */
  blockId?: string
  onPick: (runId: string) => void
  actions?: (history: GroupRuns<TimelineRun>) => ReactNode
}

export function CompareTimeline({ series, ...props }: CompareTimelineProps) {
  return series ? (
    <Timeline {...props} history={series} schedule={series.schedule} />
  ) : (
    <RecentTimeline {...props} />
  )
}

function RecentTimeline(props: Omit<CompareTimelineProps, 'series'>) {
  const { t } = useTranslation('executions')
  const history = useRecentHistory(props.runId, props.other, props.blockId)
  return (
    <Timeline
      title={t('compareRuns.pickRecent')}
      {...props}
      history={history}
    />
  )
}

function Timeline({
  runId,
  other,
  history,
  schedule,
  title,
  onPick,
  actions,
}: Omit<CompareTimelineProps, 'series' | 'blockId'> & {
  history: GroupRuns<TimelineRun>
  schedule?: ScheduleDefinitionResponse
}) {
  const { t } = useTranslation('executions')
  const sides = new Map<string, SourceSlot>([[runId, 'a']])
  if (other !== undefined) sides.set(other, 'b')
  const isAlone =
    !history.isPending &&
    !history.runs.some(
      (run) => run.run_id !== runId && run.status === 'completed',
    )
  return (
    <div className="flex flex-col gap-1">
      <RunTimeline
        title={title ?? t('compareRuns.pickOne')}
        schedule={schedule}
        history={history}
        compare={{ sides, onPick }}
        actions={actions?.(history)}
      />
      {isAlone && (
        <P className="text-sm text-muted-foreground">
          {t('compareRuns.empty')}
        </P>
      )}
    </div>
  )
}
