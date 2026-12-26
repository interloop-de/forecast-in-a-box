/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Several runs with the base time each one used. */

import { useQueries } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'
import type {
  FableBuilderV1,
  FableRetrieveResponse,
} from '@/api/types/fable.types'
import type { JobExecutionDetail } from '@/api/types/job.types'
import { fableRetrieveQueryOptions } from '@/api/hooks/useFable'
import {
  jobAttemptQueryOptions,
  jobStatusQueryOptions,
} from '@/api/hooks/useJobs'
import { runBaseTime } from '@/features/executions/outputs/run-pairing'

export interface RunWithBaseTime {
  runId: string
  /** Undefined while loading, or when the run could not be read. */
  detail: JobExecutionDetail | undefined
  name: string | undefined
  builder: FableBuilderV1 | undefined
  /** Epoch ms; null when unknown. */
  baseTime: number | null
  /** The run and its workflow have answered. */
  isSettled: boolean
}

/** `isPending` lasts until every run and workflow has answered. */
export function useRunsWithBaseTime(
  runIds: ReadonlyArray<string>,
  /** Attempts to read in place of the latest one. */
  attempts: Partial<Record<string, number>> = {},
): {
  runs: Array<RunWithBaseTime>
  isPending: boolean
} {
  const details = useQueries({
    queries: runIds.map((id) => {
      const attempt = attempts[id]
      return attempt === undefined
        ? jobStatusQueryOptions(id)
        : jobAttemptQueryOptions(id, attempt)
    }),
    combine: settle<JobExecutionDetail>,
  })
  // Runs of a schedule share a workflow; each one is asked for once.
  const workflows = new Map(
    details.flatMap(({ data }) =>
      data ? [[workflowKey(data), data] as const] : [],
    ),
  )
  const answers = useQueries({
    queries: [...workflows.values()].map((run) =>
      fableRetrieveQueryOptions(run.blueprint_id, run.blueprint_version),
    ),
    combine: settle<FableRetrieveResponse>,
  })
  const blueprints = new Map(
    [...workflows.keys()].map((key, i) => [key, answers.at(i)]),
  )
  return {
    runs: runIds.map((runId, i) => {
      const detail = details[i].data
      const answer = detail && blueprints.get(workflowKey(detail))
      const blueprint = answer?.data
      return {
        runId,
        detail,
        name: blueprint?.display_name?.trim() || undefined,
        builder: blueprint?.builder,
        baseTime: detail ? runBaseTime(detail, blueprint?.builder) : null,
        isSettled: details[i].settled && (!detail || answer?.settled === true),
      }
    }),
    isPending:
      details.some((query) => !query.settled) ||
      answers.some((query) => !query.settled),
  }
}

function workflowKey(run: JobExecutionDetail): string {
  return `${run.blueprint_id}:${run.blueprint_version}`
}

/** Settled stays true while a failed query is asked again. */
function settle<TData>(results: Array<UseQueryResult<TData>>) {
  return results.map((query) => ({
    data: query.data,
    settled: query.isFetched,
  }))
}
