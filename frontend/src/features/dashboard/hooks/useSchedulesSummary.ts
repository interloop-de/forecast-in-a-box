/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** All schedules at a glance: how many are on, what runs next and what failed last. */

import { useQueries } from '@tanstack/react-query'
import type { ScheduleRunResponse } from '@/api/types/schedule.types'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import {
  scheduleNextRunQueryOptions,
  scheduleRunsQueryOptions,
} from '@/api/hooks/useSchedules'
import { parseUtc } from '@/features/executions/outputs/run-pairing'
import { useScheduleGroups } from '@/features/schedules/hooks/useScheduleGroups'
import { groupMembers } from '@/features/schedules/utils/schedule-groups'
import { bySlot } from '@/features/schedules/utils/slot-time'

/** Runs per schedule on the Overview; covers a week of one that runs every half hour. */
export const LANE_RUNS = 350

/** The newest run that ended by itself; waiting and stopped ones say nothing about the schedule. */
export function lastFinished<TRun extends Pick<ScheduleRunResponse, 'status'>>(
  runs: ReadonlyArray<TRun>,
): TRun | undefined {
  return runs
    .filter(({ status }) => status === 'completed' || status === 'failed')
    .at(-1)
}

export interface ScheduleSummary {
  group: ScheduleGroup
  /** Epoch ms; null when disabled or unknown. */
  nextRun: number | null
  hasFailed: boolean
}

export function useSchedulesSummary() {
  const { groups, isPending, isError } = useScheduleGroups()
  const enabled = groups.filter(({ current }) => current.enabled)
  const members = enabled.flatMap(groupMembers)
  const nextRuns = useQueries({
    queries: enabled.map(({ current }) =>
      scheduleNextRunQueryOptions(current.experiment_id),
    ),
  })
  // The same query as the lanes below, so nothing is asked twice.
  const answers = useQueries({
    queries: members.map((member) =>
      scheduleRunsQueryOptions(member.experiment_id, 1, LANE_RUNS),
    ),
  })
  const runsOf = new Map(
    members.map((member, i) => [
      member.experiment_id,
      answers[i].data?.runs ?? [],
    ]),
  )

  const active: Array<ScheduleSummary> = enabled
    .map((group, i) => {
      const next = nextRuns[i].data
      const runs = groupMembers(group).flatMap(
        ({ experiment_id }) => runsOf.get(experiment_id) ?? [],
      )
      return {
        group,
        nextRun: next ? parseUtc(next) : null,
        hasFailed: lastFinished(bySlot(runs))?.status === 'failed',
      }
    })
    .sort((a, b) => (a.nextRun ?? Infinity) - (b.nextRun ?? Infinity))
  const disabled: Array<ScheduleSummary> = groups
    .filter(({ current }) => !current.enabled)
    .map((group) => ({ group, nextRun: null, hasFailed: false }))

  return { active, disabled, isPending, isError }
}
