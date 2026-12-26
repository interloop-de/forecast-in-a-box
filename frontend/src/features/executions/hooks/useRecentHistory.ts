/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The recent runs with results, as runs on a timeline. */

import { useMemo } from 'react'
import { useRunsWithBaseTime } from './useRunsWithBaseTime'
import type { JobExecutionDetail } from '@/api/types/job.types'
import type {
  GroupRuns,
  TimelineRun,
} from '@/features/schedules/hooks/useScheduleGroups'
import { useRecentRuns } from '@/api/hooks/useJobs'
import { readablePlots } from '@/features/executions/outputs/run-pairing'
import { bySlot } from '@/features/schedules/utils/slot-time'
import { gribOutputs } from '@/features/visualise/compare-runs'

const RECENT_RUNS = 50

/** With `blockId` only runs that have a plot of that block; the runs compared are always among them. */
export function useRecentHistory(
  runId: string,
  other: string | undefined,
  blockId?: string,
): GroupRuns<TimelineRun> {
  const { data: recent, isPending, isError } = useRecentRuns(RECENT_RUNS)
  const { runs: compared } = useRunsWithBaseTime(
    other === undefined ? [runId] : [runId, other],
  )
  const own = compared[0].detail
  const second = compared.at(1)?.detail
  return useMemo(() => {
    const hasResults = (run: JobExecutionDetail) => {
      const plots = readablePlots(run)
      return blockId === undefined
        ? plots.length > 0 || gribOutputs(run).length > 0
        : plots.some((plot) => plot.originalBlock === blockId)
    }
    const listed = new Map(
      [own, second, ...(recent ?? []).filter(hasResults)].flatMap((run) =>
        run ? [[run.run_id, run] as const] : [],
      ),
    )
    const runs = bySlot(
      [...listed.values()].map((run) => ({
        run_id: run.run_id,
        attempt_count: run.attempt_count,
        status: run.status,
        created_at: run.created_at,
        updated_at: run.updated_at,
        experiment_context: null,
      })),
    )
    return { runs, isPending, isError, total: runs.length, completeFrom: null }
  }, [own, second, recent, blockId, isPending, isError])
}
