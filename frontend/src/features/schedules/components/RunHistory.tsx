/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Every run of a schedule, and those to come, on a time axis. */

import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import { useScheduleNextRun } from '@/api/hooks/useSchedules'
import { RunTimeline } from '@/features/schedules/components/RunTimeline'
import {
  ALL_RUNS,
  useGroupRuns,
} from '@/features/schedules/hooks/useScheduleGroups'
import { upcomingSlots } from '@/features/schedules/utils/upcoming-slots'

export function RunHistory({
  group,
  actions,
}: {
  group: ScheduleGroup
  actions?: ReactNode
}) {
  const { t } = useTranslation('schedules')
  const { current } = group
  const { data: nextRun } = useScheduleNextRun(
    current.enabled ? current.experiment_id : undefined,
  )
  return (
    <RunTimeline
      title={t('detail.history')}
      schedule={current}
      history={useGroupRuns(group, ALL_RUNS)}
      upcoming={upcomingSlots(current.cron_expr, nextRun)}
      actions={actions}
    />
  )
}
