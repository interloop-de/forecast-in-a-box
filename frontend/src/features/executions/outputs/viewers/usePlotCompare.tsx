/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Puts the open plot next to one of another attempt or run. */

import { useMemo, useState } from 'react'
import { ChevronDown, Columns2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { startPlot, stepHours } from '../plot-pair'
import { plotParams, readablePlots } from '../run-pairing'
import { CompareRunPicker } from './CompareRunPicker'
import { CompareSideHead } from './CompareSideHead'
import { CompareToolbar, WorkflowDiffers } from './CompareToolbar'
import { usePlotPair } from './usePlotPair'
import { viewerHeaderBtn } from './viewerHeaderBtn'
import type { DimFormat } from '../useDimFormat'
import type { PlotPairState } from './usePlotPair'
import type {
  CompareMode,
  OutputItem,
  RunIdentity,
  ViewerCompare,
} from '../types'
import { ApiClientError } from '@/api/client'
import { fableRetrieveQueryOptions, useParamLabels } from '@/api/hooks/useFable'
import { jobStatusQueryOptions } from '@/api/hooks/useJobs'
import { useServerTime } from '@/api/hooks/useSchedules'
import { paramListLabel } from '@/components/base/fields/param-display'
import { useRunSeries } from '@/features/schedules/hooks/useRunSeries'
import { useWorkflowDifferences } from '@/features/schedules/hooks/useWorkflowDifferences'
import { mapComparison } from '@/features/visualise/compare-runs'
import { formatInZone, formatInZoneWithOffset } from '@/lib/datetime'
import { cn } from '@/lib/utils'

const TIME_PATTERN = 'yyyy-MM-dd HH:mm'
const HOUR_MS = 3_600_000

interface PlotCompareOptions {
  item: OutputItem
  /** Plots side A can show. */
  plots: ReadonlyArray<OutputItem>
  latestAttempt: number
  /** Only images can be compared. */
  isComparable: boolean
  run: RunIdentity
  dimFormat: DimFormat
  stepTo: (item: OutputItem) => void
}

export function usePlotCompare({
  run,
  dimFormat,
  latestAttempt,
  ...options
}: PlotCompareOptions): { compare: ViewerCompare; pair: PlotPairState } {
  const { t } = useTranslation('executions')
  const navigate = useNavigate()
  const { serverTimeToLocal, timeZone } = useServerTime()
  const [mode, setMode] = useState<CompareMode>('side')
  const pair = usePlotPair({ ...options, latestAttempt })
  const { item } = options
  const {
    own,
    other,
    otherDetail,
    b,
    baseA,
    baseB,
    attempt,
    otherRun,
    isOn,
    steps,
  } = pair
  const shown = item.attempt ?? latestAttempt

  const queryClient = useQueryClient()
  const series = useRunSeries(item.jobId, own?.detail.blueprint_id)
  const pairs = useMemo(
    () =>
      otherRun && own && otherDetail
        ? [{ id: otherRun, before: own.detail, after: otherDetail }]
        : [],
    [otherRun, own, otherDetail],
  )
  const differences = useWorkflowDifferences(pairs)
  const changed = otherRun && differences.get(otherRun)
  const otherParams =
    (other && plotParams(other.detail, other.builder, item.originalBlock)) ?? []
  const paramLabels = useParamLabels(otherParams)

  const time = (at: Date | number) => formatInZone(at, timeZone, TIME_PATTERN)
  const attemptLabel = (number: number) => t('attempts.attempt', { number })
  /** What tells a run apart, and what else there is to say about it. */
  const nameRun = (
    base: number | null,
    createdAt: string | undefined,
    name: string | undefined,
  ) => {
    const started =
      createdAt &&
      t('outputs.compare.started', { time: time(serverTimeToLocal(createdAt)) })
    const title =
      base === null
        ? started || t('outputs.compare.otherRun')
        : t('outputs.compare.baseTime', { time: time(base) })
    return {
      title,
      about: [name, title === started ? undefined : started]
        .filter(Boolean)
        .join(' · '),
    }
  }
  const otherName =
    pair.otherName && pair.otherName !== run.name ? pair.otherName : undefined
  const names =
    attempt === null
      ? {
          a: nameRun(baseA, run.createdAt, otherName && run.name),
          b: nameRun(baseB, otherDetail?.created_at, otherName),
        }
      : {
          a: { title: attemptLabel(shown), about: undefined },
          b: { title: attemptLabel(attempt), about: undefined },
        }
  // Two runs of one forecast are told apart by their start.
  const spoken = (side: 'a' | 'b') =>
    names.a.title === names.b.title && names[side].about
      ? `${names[side].title} · ${names[side].about}`
      : names[side].title

  /** Why side B has nothing to show. */
  const missingNote = (): string => {
    const name = names.b.title
    if (!other) {
      if (!pair.error) return t('outputs.compare.loading', { name })
      return pair.error instanceof ApiClientError && pair.error.status === 404
        ? t('outputs.compare.gone', { name })
        : t('outputs.compare.loadFailed', { name })
    }
    switch (pair.missing) {
      case 'otherParam':
        return t('outputs.compare.otherParam', {
          name,
          params: paramListLabel(otherParams.join(','), paramLabels, 'full'),
        })
      case 'notRetained':
        return t('outputs.compare.notRetained', { name })
      case 'notProduced':
        return t('outputs.compare.notProduced', { name })
      case 'pending':
        return t('outputs.compare.pending', { name })
      default:
        return t('outputs.compare.noMatch', { name })
    }
  }

  const describe = (plot: OutputItem | null, base: number | null) => {
    const step = plot ? stepHours(plot) : NaN
    const at = base === null ? NaN : base + step * HOUR_MS
    return {
      at,
      step: Number.isNaN(step)
        ? undefined
        : t('outputs.dims.stepValue', { value: step }),
      valid: Number.isNaN(at)
        ? undefined
        : t('outputs.compare.valid', {
            time: formatInZoneWithOffset(at, timeZone, TIME_PATTERN),
          }),
    }
  }
  const facts = { a: describe(item, baseA), b: describe(b, baseB) }
  const hoursApart = (facts.b.at - facts.a.at) / HOUR_MS || 0

  const attempts = Array.from(
    { length: latestAttempt },
    (_, i) => latestAttempt - i,
  ).filter((number) => number !== shown)
  const timeline = {
    runId: item.jobId,
    other: otherRun,
    series,
    blockId: item.originalBlock,
  }
  const pickerB = {
    ...timeline,
    attempts,
    latestAttempt,
    attempt,
    onPickAttempt: pair.setTarget,
    onPick: pair.setTarget,
  }
  /** Opens another run on side A, at the plot that goes with the one on screen. */
  const openOnA = async (runId: string) => {
    if (!own) return
    const start = await queryClient
      .query({ ...jobStatusQueryOptions(runId), staleTime: 'static' })
      .then(async (detail) => {
        const { builder } = await queryClient.query({
          ...fableRetrieveQueryOptions(
            detail.blueprint_id,
            detail.blueprint_version,
          ),
          staleTime: 'static',
        })
        return startPlot(item, own, {
          detail,
          builder,
          plots: readablePlots(detail, builder),
        })
      })
      // Its page says what is wrong with it.
      .catch(() => undefined)
    void navigate({
      to: '/execute/$jobId',
      params: { jobId: runId },
      search: (prev) => ({
        ...prev,
        attempt: undefined,
        plot: typeof start === 'object' ? start.taskId : undefined,
        other: b?.taskId,
      }),
      resetScroll: false,
    })
  }

  const control = !isOn && (
    <CompareRunPicker
      {...pickerB}
      align="end"
      trigger={
        <button
          type="button"
          aria-label={t('outputs.compare.triggerLabel')}
          className={cn(viewerHeaderBtn, 'w-auto gap-1.5 px-2 text-sm')}
        />
      }
    >
      <Columns2 className="h-4 w-4 shrink-0" />
      {/* Icon only where the counter in the middle needs the room. */}
      <span className="max-[1279px]:hidden">
        {t('outputs.compare.trigger')}
      </span>
      <ChevronDown className="h-4 w-4 shrink-0 text-white/50" />
    </CompareRunPicker>
  )
  if (!isOn) return { compare: { control }, pair }

  // The map reads the latest attempt only.
  const mapSearch =
    otherRun && shown === latestAttempt
      ? mapComparison(
          { runId: item.jobId, name: run.name, detail: own?.detail },
          { runId: otherRun, name: pair.otherName, detail: otherDetail },
        )
      : null
  const bar = (
    <>
      <CompareToolbar
        mode={mode}
        onModeChange={setMode}
        isLinked={pair.isLinked}
        onLinkedChange={pair.setLinked}
        onOpenMap={
          mapSearch
            ? () => void navigate({ to: '/visualise', search: mapSearch })
            : undefined
        }
        onStop={() => pair.setTarget(undefined)}
      />
      <div className="grid border-b border-white/10 bg-neutral-950 md:grid-cols-2 md:divide-x md:divide-white/15">
        <CompareSideHead
          side="a"
          run={names.a.title}
          about={names.a.about}
          picker={
            otherRun
              ? {
                  ...timeline,
                  title: t('compareRuns.pickA'),
                  onPick: (runId) => void openOnA(runId),
                }
              : undefined
          }
          plot={item}
          steps={steps.a}
          format={dimFormat}
          step={facts.a.step}
          valid={facts.a.valid}
        />
        <CompareSideHead
          side="b"
          run={names.b.title}
          about={names.b.about}
          picker={pickerB}
          plot={b}
          steps={steps.b}
          format={pair.formatB}
          step={facts.b.step}
          valid={facts.b.valid}
          offset={
            hoursApart === 0
              ? undefined
              : t(
                  hoursApart < 0
                    ? 'outputs.compare.earlier'
                    : 'outputs.compare.later',
                  { hours: Math.abs(hoursApart) },
                )
          }
          notice={changed && <WorkflowDiffers differences={changed} />}
        />
      </div>
    </>
  )

  return {
    compare: {
      control,
      active: {
        mode,
        bar,
        names: { a: spoken('a'), b: spoken('b') },
        keysMove: pair.isLinked ? undefined : pair.lead,
        item: b,
        note: b ? undefined : missingNote(),
      },
    },
    pair,
  }
}
