/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Which schedule started a run, told by the workflow: /run/list has no schedule id. */

import { useCallback, useMemo } from 'react'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import type { Trigger } from '@/features/schedules/utils/trigger'
import { triggerOfSchedule } from '@/features/schedules/utils/trigger'
import { useScheduleGroups } from '@/features/schedules/hooks/useScheduleGroups'
import { groupMembers } from '@/features/schedules/utils/schedule-groups'

export function useScheduleOfRun() {
  const { groups, isPending, isError } = useScheduleGroups()
  const byBlueprint = useMemo(() => {
    // Null: several schedules share the blueprint, the run's own is unknown.
    const map = new Map<string, ScheduleDefinitionResponse | null>()
    for (const group of groups) {
      const own = new Set(groupMembers(group).map((s) => s.blueprint_id))
      for (const blueprintId of own) {
        map.set(blueprintId, map.has(blueprintId) ? null : group.current)
      }
    }
    return map
  }, [groups])
  /** Null while the schedules are unknown. */
  const triggerOf = useCallback(
    (blueprintId: string | undefined): Trigger | null => {
      if (blueprintId === undefined || isPending || isError) return null
      const schedule = byBlueprint.get(blueprintId)
      if (schedule === undefined) return 'single'
      return schedule ? triggerOfSchedule(schedule) : 'schedule'
    },
    [byBlueprint, isPending, isError],
  )
  return { byBlueprint, triggerOf, isPending, isError }
}
