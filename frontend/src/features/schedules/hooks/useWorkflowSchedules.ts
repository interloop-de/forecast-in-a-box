/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The schedules that the workflow in the builder has to do with. */

import { useCallback, useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'
import type { FableRetrieveResponse } from '@/api/types/fable.types'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import {
  fableRetrieveQueryOptions,
  useFableLineage,
} from '@/api/hooks/useFable'
import { useScheduleGroups } from '@/features/schedules/hooks/useScheduleGroups'
import {
  findGroup,
  findGroupByBlueprint,
  groupMembers,
} from '@/features/schedules/utils/schedule-groups'

interface WorkflowSchedules {
  /** The schedule that is being edited. */
  editing: ScheduleGroup | undefined
  /** The schedule whose workflow this is a variation of. */
  variationOf: ScheduleGroup | undefined
  /** Schedules that an update can go to. */
  related: Array<ScheduleGroup>
  /** All schedules and workflows have answered. */
  isKnown: boolean
}

/**
 * A schedule runs its own copy of a workflow. The workflow in the builder is
 * that copy, descends from it, or is the one the copy was made from.
 */
export function useWorkflowSchedules(
  fableId: string | null,
  editingId: string | null,
): WorkflowSchedules {
  const { groups, isPending, isError } = useScheduleGroups()
  const editing = findGroup(groups, editingId)
  const lineageOf = editing ? null : fableId
  const { data: lineage } = useFableLineage(lineageOf)
  const variationOf = useMemo(
    () =>
      editing || fableId === null
        ? undefined
        : (lineage ?? [fableId])
            .map((id) => findGroupByBlueprint(groups, id))
            .find((group) => group !== undefined),
    [groups, lineage, editing, fableId],
  )
  const copies = useMemo(
    () =>
      fableId === null || editing || variationOf
        ? []
        : groups
            .filter((group) => group.current.enabled)
            .flatMap((group) =>
              groupMembers(group).map((schedule) => ({ group, schedule })),
            ),
    [groups, fableId, editing, variationOf],
  )
  const combine = useCallback(
    (results: Array<UseQueryResult<FableRetrieveResponse>>) => {
      const related = copies
        .filter(
          ({ schedule }, i) =>
            schedule.blueprint_id === fableId ||
            results[i].data?.parent_id === fableId,
        )
        .map(({ group }) => group)
      return {
        related: [...new Set(related)],
        isKnown: results.every((result) => result.isSuccess),
      }
    },
    [copies, fableId],
  )
  const answer = useQueries({
    queries: copies.map(({ schedule }) =>
      fableRetrieveQueryOptions(
        schedule.blueprint_id,
        schedule.blueprint_version,
      ),
    ),
    combine,
  })
  return {
    editing,
    variationOf,
    related: variationOf ? [variationOf] : answer.related,
    isKnown:
      !isPending &&
      !isError &&
      (lineageOf === null || lineage !== undefined) &&
      answer.isKnown,
  }
}
