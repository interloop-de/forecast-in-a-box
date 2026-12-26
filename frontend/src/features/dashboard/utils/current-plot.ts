/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Picks the plot of a run that shows the weather closest to now. */

import type { FableBuilderV1 } from '@/api/types/fable.types'
import type { OutputItem } from '@/features/executions/outputs/types'
import { byWorkflowOrder, dimValue } from '@/features/executions/outputs/dims'

const HOUR_MS = 3_600_000

/** First plot in workflow order when the base times or the steps are unknown. */
export function currentPlot(
  plots: ReadonlyArray<OutputItem>,
  baseTimeOf: (plot: OutputItem) => number | null,
  now: number,
  builder?: FableBuilderV1,
): OutputItem | null {
  const distance = (plot: OutputItem): number => {
    const step = dimValue(plot, 'step')
    const baseTime = baseTimeOf(plot)
    if (baseTime === null) return Number.MAX_VALUE
    return step === undefined
      ? 0
      : Math.abs(baseTime + Number(step) * HOUR_MS - now)
  }
  const inOrder = byWorkflowOrder(builder)
  return (
    [...plots]
      .sort((a, b) => distance(a) - distance(b) || inOrder(a, b))
      .at(0) ?? null
  )
}
