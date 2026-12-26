/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Two plots side by side, and how one follows the other while their steps are linked. */

import { dimLine, dimValue } from './dims'
import { findTwin, plotParams, plotShift } from './run-pairing'
import type { MissingReason } from './run-pairing'
import type { OutputItem } from './types'
import type { FableBuilderV1 } from '@/api/types/fable.types'
import type { JobExecutionDetail } from '@/api/types/job.types'

/** A run or attempt with the plots it can show. */
export interface PlotSide {
  detail: JobExecutionDetail
  builder: FableBuilderV1 | undefined
  plots: ReadonlyArray<OutputItem>
}

export interface PlotPair {
  a: OutputItem
  b: OutputItem
}

/** The plots each side can show. */
export interface PairPlots {
  a: ReadonlyArray<OutputItem>
  b: ReadonlyArray<OutputItem>
}

/** The plot of side B that shows the same as one of side A, `shift` hours further on. */
export type TwinAt = (plot: OutputItem, shift: number) => OutputItem | null

/** Forecast step in hours; NaN for a plot without one. */
export function stepHours(plot: OutputItem): number {
  return Number(dimValue(plot, 'step') ?? NaN)
}

/** The plot of the same series at `step`. */
export function atStep(
  plots: ReadonlyArray<OutputItem>,
  plot: OutputItem,
  step: number,
): OutputItem | null {
  const found = dimLine(plots, plot, 'step').find(([v]) => Number(v) === step)
  return found?.[1] ?? null
}

/** The plot side B moves to when side A moves to `next`: the steps stay as far apart as they are. */
export function followA(
  { a, b }: PlotPair,
  next: OutputItem,
  plots: PairPlots,
  twinAt: TwinAt,
): OutputItem | null {
  if (next.taskId === a.taskId) return b
  const apart = stepHours(b) - stepHours(a)
  const step = stepHours(next)
  if (atStep(plots.a, a, step)?.taskId === next.taskId) {
    return atStep(plots.b, b, step + apart)
  }
  return twinAt(next, Number.isFinite(apart) ? apart : 0)
}

/** The plot side A moves to when side B moves to `next`. */
export function followB(
  pair: PlotPair,
  next: OutputItem,
  plots: PairPlots,
  twinAt: TwinAt,
): OutputItem | null {
  const series = dimLine(plots.a, pair.a, 'step').map(([, plot]) => plot)
  return (
    [pair.a, ...series, ...plots.a].find(
      (plot) => followA(pair, plot, plots, twinAt)?.taskId === next.taskId,
    ) ?? null
  )
}

/** The plot of another block closest to `current`: with its coordinates, else its step, else the first. */
export function inBlock(
  plots: ReadonlyArray<OutputItem>,
  current: OutputItem,
  blockId: string,
): OutputItem | undefined {
  const own = plots.filter((plot) => plot.originalBlock === blockId)
  const isSame = (plot: OutputItem) =>
    (current.dims ?? []).every(([key, value]) => dimValue(plot, key) === value)
  return (
    own.find(isSame) ??
    own.find((plot) => stepHours(plot) === stepHours(current)) ??
    own.at(0)
  )
}

/** What `to` shows for a plot of `from`, `shift` hours further on. */
export function twinIn(
  plot: OutputItem,
  from: Omit<PlotSide, 'plots'>,
  to: PlotSide,
  shift: number,
): OutputItem | MissingReason {
  const isSameRun = from.detail.run_id === to.detail.run_id
  const params = plotParams(from.detail, from.builder, plot.originalBlock)
  // Attempts are paired by task, which knows no shift.
  const twin = findTwin(
    { ...plot, params },
    to.detail,
    isSameRun ? 0 : shift,
    to.builder,
  )
  if (twin.missing) return twin.missing
  const found = to.plots.find(({ taskId }) => taskId === twin.taskId)
  const moved =
    found && isSameRun && shift !== 0
      ? atStep(to.plots, found, stepHours(found) + shift)
      : found
  return moved ?? 'noMatch'
}

/** The plot a side opens with: the same valid time, else the same step, else the closest one. */
export function startPlot(
  plot: OutputItem,
  from: Omit<PlotSide, 'plots'>,
  to: PlotSide,
): OutputItem | MissingReason {
  const shift = plotShift(from, to)(plot) ?? 0
  const step = stepHours(plot)
  const first = twinIn(plot, from, to, shift)
  if (first !== 'noMatch') return first
  const others = new Set(
    to.plots
      .filter(({ originalBlock }) => originalBlock === plot.originalBlock)
      .map((other) => stepHours(other) - step)
      .filter(Number.isFinite)
      .sort((a, b) => Math.abs(a - shift) - Math.abs(b - shift)),
  )
  for (const apart of [0, ...others]) {
    const twin = twinIn(plot, from, to, apart)
    if (typeof twin !== 'string') return twin
  }
  return first
}
