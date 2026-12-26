/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Which of two runs comes first in a comparison, and the plot it opens with. */

import type { RunWithBaseTime } from '../hooks/useRunsWithBaseTime'
import type { OutputItem } from '../outputs/types'
import { byWorkflowOrder } from '@/features/executions/outputs/dims'
import {
  findTwin,
  parseUtc,
  plotShift,
  readablePlots,
  runBaseTimes,
} from '@/features/executions/outputs/run-pairing'

/** Runs in a comparison: A and B. */
export const COMPARED_RUNS = 2

/** Base times of a run, oldest first; empty when unknown. */
export function baseTimesOf({ detail, builder }: RunWithBaseTime) {
  return detail ? runBaseTimes(detail, builder) : []
}

/** By latest base time, then by start; only by start when a base time is unknown. */
export function newestFirst(
  runs: ReadonlyArray<RunWithBaseTime>,
): Array<RunWithBaseTime> {
  const base = (run: RunWithBaseTime) => baseTimesOf(run).at(-1)
  const known = runs.every((run) => base(run) !== undefined)
  const started = (run: RunWithBaseTime) =>
    run.detail ? parseUtc(run.detail.created_at) : 0
  return [...runs].sort(
    (a, b) =>
      (known ? (base(b) ?? 0) - (base(a) ?? 0) : 0) || started(b) - started(a),
  )
}

/** The first plot of `a` that `b` has for the same valid time, else for the same step, else any; one `isPreferred` picks comes first. */
export function openingPlot(
  a: RunWithBaseTime,
  b: RunWithBaseTime,
  isPreferred: (plot: OutputItem) => boolean = () => true,
): OutputItem | undefined {
  const { detail } = b
  if (!a.detail || !detail) return undefined
  const plots = readablePlots(a.detail, a.builder).sort(
    byWorkflowOrder(a.builder),
  )
  const shiftOf = plotShift(a, b)
  const has = (plot: OutputItem, shift: number | null) =>
    shift !== null && !findTwin(plot, detail, shift, b.builder).missing
  const shared = (from: ReadonlyArray<OutputItem>) =>
    from.find((plot) => has(plot, shiftOf(plot))) ??
    from.find((plot) => has(plot, 0))
  const preferred = plots.filter(isPreferred)
  return shared(preferred) ?? shared(plots) ?? preferred.at(0) ?? plots.at(0)
}
