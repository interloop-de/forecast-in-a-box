/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Schedules with the ones they took over from, and the runs of all of them. */

import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'
import type {
  ScheduleDefinitionResponse,
  ScheduleRunResponse,
  ScheduleRunsResponse,
} from '@/api/types/schedule.types'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import {
  scheduleRunsQueryOptions,
  useSchedules,
} from '@/api/hooks/useSchedules'
import { parseUtc } from '@/features/executions/outputs/run-pairing'
import {
  groupMembers,
  groupSchedules,
} from '@/features/schedules/utils/schedule-groups'
import { bySlot, slotTime } from '@/features/schedules/utils/slot-time'

/** The runs endpoint has no filters: loads them all where every run counts. */
export const ALL_RUNS = 1000

export function useScheduleGroups() {
  const { data, isPending, isError, error } = useSchedules()
  const groups = useMemo(() => groupSchedules(data ?? []), [data])
  return { groups, isPending, isError, error }
}

/** A run on a timeline, with its schedule when the timeline is of one. */
export interface TimelineRun extends ScheduleRunResponse {
  schedule?: ScheduleDefinitionResponse
}

/** A run with the schedule that started it. */
export interface GroupRun extends TimelineRun {
  schedule: ScheduleDefinitionResponse
}

export interface GroupRuns<TRun extends TimelineRun = GroupRun> {
  /** Oldest slot first. */
  runs: Array<TRun>
  isPending: boolean
  /** Runs are missing because they could not be loaded. */
  isError: boolean
  /** Runs the backend holds. */
  total: number
  /** Slot from which on every run is loaded, in epoch ms; null when all are. */
  completeFrom: number | null
}

/** Without the runs that have a gap of runs not loaded after them. */
export function completeRuns<TRun extends TimelineRun>({
  runs,
  completeFrom,
}: GroupRuns<TRun>): Array<TRun> {
  return completeFrom === null
    ? runs
    : runs.filter((run) => parseUtc(slotTime(run)) >= completeFrom)
}

/** The newest `limit` runs of every schedule in the group. */
export function useGroupRuns(
  group: ScheduleGroup | undefined,
  limit: number,
): GroupRuns {
  const members = useMemo(() => (group ? groupMembers(group) : []), [group])
  const combine = useMemo(() => combineRuns(members), [members])
  return useQueries({
    queries: members.map((schedule) =>
      scheduleRunsQueryOptions(schedule.experiment_id, 1, limit),
    ),
    combine,
  })
}

/** Joins the answers for each of the schedules. */
export function combineRuns(
  members: ReadonlyArray<ScheduleDefinitionResponse>,
) {
  return (results: Array<UseQueryResult<ScheduleRunsResponse>>): GroupRuns => ({
    runs: bySlot(
      results.flatMap(({ data }, i) =>
        (data?.runs ?? []).map((run) => ({ ...run, schedule: members[i] })),
      ),
    ),
    isPending: results.some((query) => query.isPending),
    isError: results.some((query) => query.isError && !query.data),
    total: results.reduce((sum, { data }) => sum + (data?.total ?? 0), 0),
    completeFrom: results.reduce<number | null>((from, { data }) => {
      // The backend sends the newest first.
      const oldest = data?.runs.at(-1)
      if (!data || !oldest || data.total <= data.runs.length) return from
      return Math.max(from ?? 0, parseUtc(slotTime(oldest)))
    }, null),
  })
}
