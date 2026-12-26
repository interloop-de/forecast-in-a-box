/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { entryRef } from './entry-ref'
import type { JobExecutionDetail } from '@/api/types/job.types'
import { isGribDirOutput } from '@/features/executions/outputs/grib'

export interface MapRun {
  runId: string
  name: string | undefined
  detail: JobExecutionDetail | undefined
}

/** Stored GRIB outputs that are still on disk. */
export function gribOutputs(detail: JobExecutionDetail | undefined) {
  return Object.entries(detail?.outputs ?? {})
    .filter(
      ([taskId, meta]) =>
        isGribDirOutput(meta) &&
        meta.is_available &&
        !(taskId in (detail?.lost_task_ids ?? {})),
    )
    .map(([taskId, meta]) => ({ taskId, blockId: meta.original_block }))
}

/** Map address with the same output block of both runs; null when one has none. */
export function mapComparison(
  a: MapRun,
  b: MapRun,
): { a: string; b: string } | null {
  const outputA = gribOutputs(a.detail).at(0)
  if (!outputA) return null
  const outputsB = gribOutputs(b.detail)
  const outputB =
    outputsB.find((o) => o.blockId === outputA.blockId) ?? outputsB.at(0)
  if (!outputB) return null

  const ref = (run: MapRun, output: { taskId: string; blockId: string }) =>
    entryRef({
      kind: 'output',
      jobId: run.runId,
      taskId: output.taskId,
      blockId: output.blockId,
      runName: run.name ?? '',
      blockTitle: output.blockId,
      runCreatedAt: run.detail?.created_at ?? '',
    })
  return { a: ref(a, outputA), b: ref(b, outputB) }
}
