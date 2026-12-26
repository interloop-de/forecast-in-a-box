/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The schedule a run belongs to, with its runs in slot order. */

import { useCallback, useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import type { GroupRuns } from '@/features/schedules/hooks/useScheduleGroups'
import type { UseQueryResult } from '@tanstack/react-query'
import type {
  ScheduleDefinitionResponse,
  ScheduleRunsResponse,
} from '@/api/types/schedule.types'
import { scheduleRunsQueryOptions } from '@/api/hooks/useSchedules'
import {
  ALL_RUNS,
  combineRuns,
  useScheduleGroups,
} from '@/features/schedules/hooks/useScheduleGroups'
import { groupMembers } from '@/features/schedules/utils/schedule-groups'

export interface RunSeries extends GroupRuns {
  /** The schedule in charge now; the run may stem from one it took over from. */
  schedule: ScheduleDefinitionResponse
  /** Position of the run in `runs`. */
  index: number
}

/**
 * Null for a run no schedule started, undefined while loading. `/run/get` names no schedule, so those
 * with the run's blueprint are asked for their runs.
 */
export function useRunSeries(
  runId: string,
  blueprintId: string | undefined,
): RunSeries | null | undefined {
  const { groups, isPending } = useScheduleGroups()
  const candidates = useMemo(
    () =>
      groups
        .map(groupMembers)
        .filter((members) =>
          members.some((s) => s.blueprint_id === blueprintId),
        ),
    [groups, blueprintId],
  )
  const combine = useCallback(
    (results: Array<UseQueryResult<ScheduleRunsResponse>>) => {
      let offset = 0
      for (const members of candidates) {
        const answers = results.slice(offset, offset + members.length)
        offset += members.length
        const history = combineRuns(members)(answers)
        const index = history.runs.findIndex((run) => run.run_id === runId)
        if (index !== -1) return { ...history, schedule: members[0], index }
      }
      return isPending || results.some((result) => result.isPending)
        ? undefined
        : null
    },
    [candidates, runId, isPending],
  )
  return useQueries({
    queries: candidates
      .flat()
      .map((schedule) =>
        scheduleRunsQueryOptions(schedule.experiment_id, 1, ALL_RUNS),
      ),
    combine,
  })
}
