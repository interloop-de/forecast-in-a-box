/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The plots on both sides of a comparison, and how they move. */

import { useMemo, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { SETTING_PREFIX, byWorkflowOrder } from '../dims'
import { distinguishingSettings } from '../block-settings'
import { isGribDirOutput } from '../grib'
import { followA, followB, startPlot, twinIn } from '../plot-pair'
import { isPlotOutput, plotBaseTime } from '../run-pairing'
import { useDimFormat } from '../useDimFormat'
import { needsSniff } from '../useResolvedMimes'
import type { OutputDim } from '../dims'
import type { PlotSide } from '../plot-pair'
import type { MissingReason } from '../run-pairing'
import type { OutputItem } from '../types'
import type { DimFormat } from '../useDimFormat'
import type { FableBuilderV1 } from '@/api/types/fable.types'
import type { JobExecutionDetail } from '@/api/types/job.types'
import { useBlockCatalogue, useFableRetrieve } from '@/api/hooks/useFable'
import { useJobAttempt, useJobStatus } from '@/api/hooks/useJobs'
import { useBlockDisplayNames } from '@/features/fable-builder/hooks/useBlockDisplayNames'

/** What the arrow keys and the play button step through. */
export interface PlotSteps {
  item: OutputItem
  items: ReadonlyArray<OutputItem>
  select: (item: OutputItem) => void
}

export interface PlotPairState {
  /** Attempt on side B; null when it is another run or nothing. */
  attempt: number | null
  /** Run on side B. */
  otherRun: string | undefined
  isOn: boolean
  own: Omit<PlotSide, 'plots'> | undefined
  other: PlotSide | undefined
  /** The run on side B, known before its plots are. */
  otherDetail: JobExecutionDetail | undefined
  otherName: string | undefined
  error: unknown
  /** Labels for the plots of side B. */
  formatB: DimFormat
  /** Plot of side B; null when it has none to show. */
  b: OutputItem | null
  /** Why there is none; undefined while loading. */
  missing: MissingReason | undefined
  baseA: number | null
  baseB: number | null
  isLinked: boolean
  setLinked: (isLinked: boolean) => void
  /** Side the keys move while the steps are not linked. */
  lead: 'a' | 'b'
  setLead: (side: 'a' | 'b') => void
  /** Steps of one side; `isPaired` is set while linked: whether the other side moves along. */
  steps: Record<
    'a' | 'b',
    PlotSteps & { isPaired?: (item: OutputItem) => boolean }
  >
  /** What the keys move. */
  keys: PlotSteps
  /** What the other side shows after a key moves to `item`. */
  otherAfter: (item: OutputItem) => OutputItem | null
  setTarget: (target: string | number | undefined) => void
  /** Part of the address that names side B. */
  address: { other?: string; linked?: false }
}

const NONE: ReadonlyArray<OutputItem> = []

export function usePlotPair({
  item,
  plots,
  latestAttempt,
  isComparable,
  stepTo,
}: {
  /** Plot of side A. */
  item: OutputItem
  /** Plots side A can show. */
  plots: ReadonlyArray<OutputItem>
  latestAttempt: number
  /** Only images can be compared. */
  isComparable: boolean
  stepTo: (item: OutputItem) => void
}): PlotPairState {
  const navigate = useNavigate()
  const search = useSearch({ from: '/_authenticated/execute/$jobId' })
  const target = isComparable ? search.compare : undefined
  // Belongs to one other side: another one starts with a plot of its own.
  const [picked, setPicked] = useState({
    target: search.compare,
    taskId: search.other,
  })
  const [isLinked, setLinked] = useState(search.linked !== false)
  const [lead, setLead] = useState<'a' | 'b'>('a')

  const shown = item.attempt ?? latestAttempt
  const isShownLatest = shown === latestAttempt
  const attempt =
    typeof target === 'number' && target !== shown && target <= latestAttempt
      ? target
      : null
  const otherRun =
    typeof target === 'string' && target !== item.jobId ? target : undefined
  // The latest attempt is the query the run page already polls.
  const isLatest = attempt === latestAttempt
  const runQuery = useJobStatus(otherRun ?? (isLatest ? item.jobId : undefined))
  const pastQuery = useJobAttempt(item.jobId, isLatest ? null : attempt)
  const { data: detail, error } =
    attempt === null || isLatest ? runQuery : pastQuery
  const otherWorkflow = useFableRetrieve(
    otherRun && detail?.blueprint_id,
    detail?.blueprint_version,
  )
  const latestOwn = useJobStatus(isShownLatest ? item.jobId : undefined)
  const pastOwn = useJobAttempt(item.jobId, isShownLatest ? null : shown)
  const ownDetail = (isShownLatest ? latestOwn : pastOwn).data
  const ownWorkflow = useFableRetrieve(
    ownDetail?.blueprint_id,
    ownDetail?.blueprint_version,
  )
  const ownBuilder = ownWorkflow.data?.builder
  const otherBuilder = otherRun ? otherWorkflow.data?.builder : ownBuilder
  // The workflows can hold the base times: no pairs before they are known.
  // One that failed stays answered while it is asked for again.
  const isReady = [ownWorkflow, otherWorkflow].every(
    (workflow) => !workflow.isLoading || workflow.isFetched,
  )

  const own = useMemo(
    () => ownDetail && { detail: ownDetail, builder: ownBuilder },
    [ownDetail, ownBuilder],
  )
  const { plots: plotsB, format: formatB } = useSidePlots(
    detail,
    otherBuilder,
    plots,
  )
  const other = useMemo(
    () =>
      detail && isReady
        ? { detail, builder: otherBuilder, plots: plotsB }
        : undefined,
    [detail, isReady, otherBuilder, plotsB],
  )

  const start = useMemo(
    () => (own && other ? startPlot(item, own, other) : undefined),
    [item, own, other],
  )
  const chosen =
    picked.target === target && picked.taskId !== undefined
      ? other?.plots.find(({ taskId }) => taskId === picked.taskId)
      : undefined
  const b = chosen ?? (typeof start === 'object' ? start : null)

  const sides = useMemo(() => ({ a: plots, b: plotsB }), [plots, plotsB])
  const isFollowing = isLinked && b !== null
  const { afterA, afterB } = useMemo(() => {
    const twinAt = (plot: OutputItem, shift: number) => {
      const twin = own && other && twinIn(plot, own, other, shift)
      return typeof twin === 'object' ? twin : null
    }
    const pair = b && { a: item, b }
    const forA = new Map(
      plots.map((plot) => [
        plot.taskId,
        pair && followA(pair, plot, sides, twinAt),
      ]),
    )
    return {
      afterA: (plot: OutputItem) => forA.get(plot.taskId) ?? null,
      afterB: (plot: OutputItem) => pair && followB(pair, plot, sides, twinAt),
    }
  }, [item, b, own, other, plots, sides])

  const pick = (plot: OutputItem | null) =>
    setPicked({ target, taskId: plot?.taskId })
  /** Moves a side; the other one follows, or the link is released when it cannot. */
  const moveA = (next: OutputItem) => {
    const partner = isFollowing ? afterA(next) : b
    if (isFollowing && !partner) setLinked(false)
    pick(partner ?? b)
    setLead('a')
    stepTo(next)
  }
  const moveB = (next: OutputItem) => {
    const partner = isFollowing ? afterB(next) : null
    if (isLinked && !partner) setLinked(false)
    pick(next)
    setLead('b')
    if (partner && partner.taskId !== item.taskId) stepTo(partner)
  }

  const stepsA = {
    item,
    items: plots,
    select: moveA,
    isPaired: isFollowing
      ? (plot: OutputItem) => afterA(plot) !== null
      : undefined,
  }
  const pairedB = useMemo(
    () => new Set(plots.map((plot) => afterA(plot)?.taskId)),
    [plots, afterA],
  )
  const stepsB = {
    item: b ?? item,
    items: other?.plots ?? NONE,
    select: moveB,
    isPaired: isFollowing
      ? (plot: OutputItem) => pairedB.has(plot.taskId)
      : undefined,
  }
  const isLeadB = !isLinked && lead === 'b' && b !== null
  const keys = isLeadB
    ? stepsB
    : {
        ...stepsA,
        items: isFollowing
          ? plots.filter((plot) => afterA(plot) !== null)
          : plots,
      }

  const baseOf = (
    source: JobExecutionDetail | undefined,
    builder: FableBuilderV1 | undefined,
    plot: OutputItem,
  ) => (source ? plotBaseTime(source, builder, plot.originalBlock) : null)

  const setTarget = (next: string | number | undefined) => {
    setPicked({ target: next, taskId: undefined })
    setLead('a')
    if (next === undefined) setLinked(true)
    void navigate({
      to: '/execute/$jobId',
      params: { jobId: item.jobId },
      search: (prev) => ({ ...prev, compare: next, other: undefined }),
      replace: true,
      resetScroll: false,
    })
  }

  const isOn = attempt !== null || otherRun !== undefined
  return {
    attempt,
    otherRun,
    isOn,
    own,
    other,
    otherDetail: detail,
    otherName: otherWorkflow.data?.display_name?.trim() || undefined,
    error,
    formatB,
    b,
    missing: typeof start === 'string' ? start : undefined,
    baseA: baseOf(ownDetail, ownBuilder, item),
    baseB: baseOf(detail, otherBuilder, b ?? item),
    isLinked,
    setLinked,
    lead: isLeadB ? 'b' : 'a',
    setLead,
    steps: { a: stepsA, b: stepsB },
    keys,
    otherAfter: (plot) => (isLeadB ? item : isFollowing ? afterA(plot) : b),
    setTarget,
    address: isOn
      ? { other: chosen?.taskId, linked: isLinked ? undefined : false }
      : {},
  }
}

/** The images of a run that can be read, named like those of side A. */
function useSidePlots(
  detail: JobExecutionDetail | undefined,
  builder: FableBuilderV1 | undefined,
  /** Plots of side A. */
  plots: ReadonlyArray<OutputItem>,
): { plots: ReadonlyArray<OutputItem>; format: DimFormat } {
  const { data: catalogue } = useBlockCatalogue()
  const blockSettings = useMemo(
    () =>
      detail && builder
        ? distinguishingSettings(
            builder,
            catalogue,
            detail.resolution ?? undefined,
          )
        : undefined,
    [detail, builder, catalogue],
  )
  const names = useBlockDisplayNames(builder)
  const format = useDimFormat(detail?.outputs ?? null, blockSettings)
  const own = useMemo(() => {
    if (!detail) return NONE
    // Images whose type is only known from their content count by their block.
    const blocks = new Set(plots.map((plot) => plot.originalBlock))
    return Object.entries(detail.outputs ?? {})
      .filter(
        ([, meta]) =>
          meta.is_available &&
          !isGribDirOutput(meta) &&
          (isPlotOutput(meta) ||
            (blocks.has(meta.original_block) &&
              needsSniff({ mimeType: meta.mime_type, isAvailable: true }))),
      )
      .map(([taskId, meta]): OutputItem => {
        const block = meta.original_block
        const dims = meta.dimension_kvs ?? undefined
        const settings = blockSettings?.[block]?.map(
          ({ key, value }): OutputDim => [`${SETTING_PREFIX}${key}`, value],
        )
        const coords = [...(settings ?? []), ...(dims ?? [])]
        const twin = plots.find((plot) => plot.originalBlock === block)
        return {
          jobId: detail.run_id,
          taskId,
          attempt: detail.attempt_count,
          mimeType: meta.mime_type,
          originalBlock: block,
          blockName: twin?.blockName ?? (block in names ? names[block] : block),
          dims,
          settings,
          ...(coords.length > 0 && {
            subtitle: format.dims(coords, 'compact'),
            subtitleFull: format.dims(coords, 'full'),
          }),
          isAvailable: true,
        }
      })
      .sort(byWorkflowOrder(builder))
  }, [detail, builder, plots, blockSettings, names, format])
  return { plots: own, format }
}
