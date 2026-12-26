/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Finds the same plot in another run or attempt. */

import { isGribDirOutput } from './grib'
import type { OutputDim } from './dims'
import type { OutputItem } from './types'
import type { FableBuilderV1 } from '@/api/types/fable.types'
import type {
  JobExecutionDetail,
  RunOutputMetadata,
} from '@/api/types/job.types'
import { isTerminalStatus } from '@/api/types/job.types'
import { listItems } from '@/components/base/fields/param-display'
import { containsGlyphs } from '@/features/fable-builder/utils/glyph-display'

/** Block option that holds a forecast's base time. */
export const BASE_TIME = 'base_time'
/** Block option and output coordinate that name the plotted params. */
const PARAM = 'param'
const HOUR_MS = 3_600_000

/** Epoch ms of a backend time; one without an offset is UTC. */
export function parseUtc(value: string): number {
  const iso = value
    .trim()
    .replace(' ', 'T')
    .replace(/(\.\d{3})\d+/, '$1')
  return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}Z`)
}

type Resolved = Pick<JobExecutionDetail, 'resolution'>

/** The value a run used for a block option; undefined when unknown. */
function usedValue(
  { resolution }: Resolved,
  builder: FableBuilderV1 | undefined,
  blockId: string,
  key: string,
): string | undefined {
  const resolved = resolution ?? {}
  const blocks = builder?.blocks ?? {}
  return (
    (blockId in resolved ? resolved[blockId][key] : undefined) ??
    (blockId in blocks ? blocks[blockId].configuration_values[key] : undefined)
  )
}

/** Params a block was set to plot, sorted; undefined when unknown. */
export function plotParams(
  detail: Resolved,
  builder: FableBuilderV1 | undefined,
  blockId: string,
): Array<string> | undefined {
  const used = usedValue(detail, builder, blockId, PARAM)
  return used && !containsGlyphs(used) ? listItems(used).sort() : undefined
}

/** Base times the run used, in epoch ms, oldest first; sources can differ. */
export function runBaseTimes(
  detail: Resolved,
  builder?: FableBuilderV1,
): Array<number> {
  return baseTimesOf(
    detail,
    builder,
    new Set([
      ...Object.keys(builder?.blocks ?? {}),
      ...Object.keys(detail.resolution ?? {}),
    ]),
  )
}

function baseTimesOf(
  detail: Resolved,
  builder: FableBuilderV1 | undefined,
  blockIds: ReadonlySet<string>,
): Array<number> {
  const times = new Set<number>()
  for (const id of blockIds) {
    const raw = usedValue(detail, builder, id, BASE_TIME)
    if (raw) times.add(parseUtc(raw))
  }
  return [...times].filter(Number.isFinite).sort((a, b) => a - b)
}

/** Base time the run used, in epoch ms; null when unknown or when its sources differ. */
export function runBaseTime(
  detail: Resolved,
  builder?: FableBuilderV1,
): number | null {
  const times = runBaseTimes(detail, builder)
  return times.length === 1 ? times[0] : null
}

/** Base time of the plots of one block: that of the sources it is connected to. */
export function plotBaseTime(
  detail: Resolved,
  builder: FableBuilderV1 | undefined,
  blockId: string,
): number | null {
  const blocks = builder?.blocks ?? {}
  if (!(blockId in blocks)) return runBaseTime(detail, builder)
  const upstream = new Set([blockId])
  // Blocks added on the way are visited too.
  for (const id of upstream) {
    if (!(id in blocks)) continue
    for (const input of Object.values(blocks[id].input_ids)) upstream.add(input)
  }
  const times = baseTimesOf(detail, builder, upstream)
  return times.length === 1 ? times[0] : null
}

/** A run and its workflow. */
interface PlotSource {
  detail: Resolved | undefined
  builder: FableBuilderV1 | undefined
}

/** Hours from a plot of run A to the same valid time in run B, by plot. */
export function plotShift(
  a: PlotSource,
  b: PlotSource,
): (plot: Pick<OutputItem, 'originalBlock'>) => number | null {
  const base = ({ detail, builder }: PlotSource, blockId: string) =>
    detail ? plotBaseTime(detail, builder, blockId) : null
  return ({ originalBlock }) =>
    validTimeShift(base(a, originalBlock), base(b, originalBlock))
}

/** Hours to add to a step of run A to reach the same valid time in run B; null when one has no single base time. */
export function validTimeShift(
  baseA: number | null,
  baseB: number | null,
): number | null {
  return baseA === null || baseB === null ? null : (baseA - baseB) / HOUR_MS
}

/** An image the plot viewer can show. */
export function isPlotOutput(meta: RunOutputMetadata): boolean {
  return meta.mime_type.toLowerCase().startsWith('image/')
}

/** The plots of a run that can still be read. */
export function readablePlots(
  detail: Pick<
    JobExecutionDetail,
    'run_id' | 'attempt_count' | 'outputs' | 'resolution'
  >,
  /** Tells which params the plots show. */
  builder?: FableBuilderV1,
): Array<OutputItem> {
  return Object.entries(detail.outputs ?? {})
    .filter(([, meta]) => isPlotOutput(meta) && meta.is_available)
    .map(([taskId, meta]) => ({
      jobId: detail.run_id,
      attempt: detail.attempt_count,
      taskId,
      mimeType: meta.mime_type,
      originalBlock: meta.original_block,
      blockName: meta.original_block,
      dims: meta.dimension_kvs ?? undefined,
      params: plotParams(detail, builder, meta.original_block),
      isAvailable: true,
    }))
}

export type MissingReason =
  | 'noMatch'
  | 'otherParam'
  | 'notRetained'
  | 'notProduced'
  | 'pending'
  /** Its base time is unknown, or it has several sources with different ones. */
  | 'noBaseTime'

export type Twin =
  | { taskId: string; meta: RunOutputMetadata; missing?: undefined }
  | { missing: MissingReason }

/** The output of `detail` that shows the same thing as `item`, `shift` hours further on. */
export function findTwin(
  item: OutputItem,
  detail: JobExecutionDetail,
  shift = 0,
  /** Workflow of `detail`. */
  builder?: FableBuilderV1,
): Twin {
  const outputs = detail.outputs ?? {}
  const taskId =
    detail.run_id === item.jobId
      ? // A restart reruns the same tasks, so the id names the same output.
        item.taskId in outputs
        ? item.taskId
        : undefined
      : twinTask(
          item,
          outputs,
          shift,
          plotParams(detail, builder, item.originalBlock),
        )
  if (taskId === undefined) {
    const plotted = plotParams(detail, builder, item.originalBlock)
    const wanted = paramOf(item.dims, item.params)
    const isOther =
      plotted !== undefined &&
      wanted !== undefined &&
      !listItems(wanted).every((param) => plotted.includes(param))
    return { missing: isOther ? 'otherParam' : 'noMatch' }
  }
  const meta = outputs[taskId]
  if (meta.is_available) return { taskId, meta }
  if (taskId in detail.lost_task_ids) return { missing: 'notRetained' }
  return {
    missing: isTerminalStatus(detail.status) ? 'notProduced' : 'pending',
  }
}

/** What a plot shows: its coordinate, else what its block was set to. */
function paramOf(
  dims: ReadonlyArray<OutputDim> | null | undefined,
  params: ReadonlyArray<string> | undefined,
): string | undefined {
  return dims?.find(([key]) => key === PARAM)?.[1] ?? params?.join(',')
}

function twinTask(
  item: OutputItem,
  outputs: Readonly<Record<string, RunOutputMetadata>>,
  shift: number,
  /** Params the block of the other run was set to plot. */
  params: ReadonlyArray<string> | undefined,
): string | undefined {
  const siblings = Object.entries(outputs).filter(
    ([, meta]) =>
      meta.original_block === item.originalBlock && !isGribDirOutput(meta),
  )
  const dims = item.dims ?? []
  const own = paramOf(dims, item.params)
  const hasParam = (kvs: ReadonlyArray<OutputDim>) =>
    kvs.some(([key]) => key === PARAM)
  /** Undefined when one side does not tell. */
  const isSameParam = (kvs: ReadonlyArray<OutputDim>): boolean | undefined => {
    const other = paramOf(kvs, params)
    return own === undefined || other === undefined ? undefined : own === other
  }
  // Without coordinates only a block with a single output is unambiguous.
  if (dims.length === 0) {
    return siblings.length === 1 &&
      isSameParam(siblings[0][1].dimension_kvs ?? []) !== false
      ? siblings[0][0]
      : undefined
  }
  const wanted = dims
    .filter(([key]) => key !== PARAM)
    .map(([key, value]) => [
      key,
      key === 'step' ? String(Number(value) + shift) : value,
    ])
  return siblings.find(([, meta]) => {
    const kvs = meta.dimension_kvs ?? []
    const rest = kvs.filter(([key]) => key !== PARAM)
    return (
      (isSameParam(kvs) ?? hasParam(dims) === hasParam(kvs)) &&
      rest.length === wanted.length &&
      wanted.every(([key, value]) =>
        rest.some(([k, v]) => k === key && v === value),
      )
    )
  })?.[0]
}
