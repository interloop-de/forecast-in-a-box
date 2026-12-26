/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { useCallback, useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'
import type { JobExecutionDetail } from '@/api/types/job.types'
import type { FableRetrieveResponse } from '@/api/types/fable.types'
import type { ForecastRunViewModel } from '@/features/journal/types'
import {
  fableKeys,
  useBlockCatalogue,
  useListBlueprints,
} from '@/api/hooks/useFable'
import { useScheduleOfRun } from '@/features/journal/data/useScheduleOfRun'
import { scheduleName } from '@/features/schedules/utils/schedule-groups'
import { retrieveFable } from '@/api/endpoints/fable'
import { ApiClientError } from '@/api/client'
import { isOneoffBlueprint } from '@/lib/system-tags'
import { runDetailToViewModel } from '@/features/journal/adapters'
import { useRunFavourites } from '@/features/journal/hooks/useRunFavourites'

/**
 * Join runs with their blueprints, the block catalogue and the bookmark store
 * into the shared view model. The per-blueprint fetch is an N+1, deduplicated
 * by id and cache-shared with useFableRetrieve; backend enrichment would remove it.
 */
export function useForecastRuns(runs: ReadonlyArray<JobExecutionDetail>): {
  runs: Array<ForecastRunViewModel>
  toggleBookmark: (runId: string) => void
} {
  const { data: catalogue } = useBlockCatalogue()
  const { data: blueprintList } = useListBlueprints(1, 50)
  const { byBlueprint: scheduleByBlueprint, triggerOf } = useScheduleOfRun()
  const { bookmarks, toggleBookmark } = useRunFavourites()

  // Saved-preset ids — used to flag runs whose config was forked from one.
  const presetIds = useMemo(
    () =>
      new Set(
        (blueprintList?.blueprints ?? [])
          .filter(
            (bp) => bp.source === 'user_defined' && !isOneoffBlueprint(bp.tags),
          )
          .map((bp) => bp.blueprint_id),
      ),
    [blueprintList],
  )

  const blueprintIds = useMemo(
    () => [...new Set(runs.map((run) => run.blueprint_id))],
    [runs],
  )

  // `combine` keeps the joined Map referentially stable across re-renders that
  // don't change query results — so the memoised view models below keep their
  // identity (and ForecastRunRow can stay memoised). It must itself be stable,
  // or TanStack re-runs it (and rebuilds the Map) on every render.
  const combineBlueprints = useCallback(
    (results: Array<UseQueryResult<FableRetrieveResponse, Error>>) => {
      const map = new Map<string, FableRetrieveResponse>()
      results.forEach((result, index) => {
        const id = blueprintIds[index]
        if (result.data) map.set(id, result.data)
      })
      return map
    },
    [blueprintIds],
  )

  const blueprintsById = useQueries({
    queries: blueprintIds.map((id) => ({
      queryKey: [...fableKeys.detail(id), 'full'],
      queryFn: () => retrieveFable(id),
      staleTime: Infinity,
      // A deleted/missing blueprint (4xx) is final — don't retry it.
      retry: (failureCount: number, error: Error) =>
        error instanceof ApiClientError &&
        error.status != null &&
        error.status < 500
          ? false
          : failureCount < 2,
    })),
    combine: combineBlueprints,
  })

  const viewModels = useMemo(
    () =>
      runs.map((run) => {
        const blueprint = blueprintsById.get(run.blueprint_id)
        const vm = runDetailToViewModel({
          run,
          blueprint,
          catalogue,
          isBookmarked: run.run_id in bookmarks,
        })
        const parentId = blueprint?.parent_id
        const schedule = scheduleByBlueprint.get(run.blueprint_id)
        return {
          ...vm,
          fromPreset: parentId != null && presetIds.has(parentId),
          scheduleName: schedule ? scheduleName(schedule) : null,
          scheduleId: schedule?.experiment_id ?? null,
          scheduleCron: schedule?.cron_expr ?? null,
          trigger: triggerOf(run.blueprint_id),
        }
      }),
    [
      runs,
      blueprintsById,
      catalogue,
      bookmarks,
      presetIds,
      scheduleByBlueprint,
      triggerOf,
    ],
  )

  return { runs: viewModels, toggleBookmark }
}
