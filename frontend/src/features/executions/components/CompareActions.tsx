/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The two ways to compare runs, named the same wherever runs are picked. */

import { Images, Map as MapIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import type { RunWithBaseTime } from '../hooks/useRunsWithBaseTime'
import type { OutputItem } from '../outputs/types'
import { LockedButton } from '@/components/common/LockedButton'
import { Button } from '@/components/ui/button'
import { readablePlots } from '@/features/executions/outputs/run-pairing'
import {
  COMPARED_RUNS,
  openingPlot,
} from '@/features/executions/utils/run-comparison'
import { gribOutputs, mapComparison } from '@/features/visualise/compare-runs'

interface CompareActionsProps {
  /** Side A, then side B once it is picked. */
  runs: ReadonlyArray<RunWithBaseTime>
  /** Plots to open rather than others, such as those the filters show. */
  isPreferred?: (plot: OutputItem) => boolean
  /** Shown while fewer than two runs are picked. */
  emptyReason: string
  /** Side A is not the latest attempt, which is the only one the map reads. */
  isEarlierAttempt?: boolean
  /** Opens the plots of a pair; by default on the page of the first run. */
  onComparePair?: (otherRunId: string, plot: string) => void
}

export function CompareActions({
  runs,
  emptyReason,
  isEarlierAttempt = false,
  isPreferred,
  onComparePair,
}: CompareActionsProps) {
  const { t } = useTranslation('executions')
  const navigate = useNavigate()
  const notReady =
    runs.length < COMPARED_RUNS
      ? emptyReason
      : runs.some((run) => !run.isSettled)
        ? t('compareRuns.loading')
        : undefined
  const noPlots = runs.some(
    ({ detail }) => !detail || readablePlots(detail).length === 0,
  )
  const [a, b] = runs
  const plot =
    notReady === undefined ? openingPlot(a, b, isPreferred) : undefined
  const noGrib = runs.some(({ detail }) => gribOutputs(detail).length === 0)

  const openPlots = () => {
    if (!plot) return
    if (onComparePair) {
      onComparePair(b.runId, plot.taskId)
    } else {
      void navigate({
        to: '/execute/$jobId',
        params: { jobId: a.runId },
        search: { compare: b.runId, plot: plot.taskId },
      })
    }
  }
  const openMap = () => {
    const search = mapComparison(a, b)
    if (search) void navigate({ to: '/visualise', search })
  }

  return (
    <>
      <Action
        icon={Images}
        label={t('compareRuns.plots')}
        lockedReason={
          notReady ?? (noPlots ? t('compareRuns.noPlots') : undefined)
        }
        onClick={openPlots}
      />
      <Action
        icon={MapIcon}
        label={t('compareRuns.map')}
        lockedReason={
          notReady ??
          (isEarlierAttempt
            ? t('storedOutputs.compare.earlierAttempt')
            : noGrib
              ? t('compareRuns.noGrib')
              : undefined)
        }
        onClick={openMap}
      />
    </>
  )
}

function Action({
  icon: Icon,
  label,
  lockedReason,
  onClick,
}: {
  icon: LucideIcon
  label: string
  lockedReason: string | undefined
  onClick: () => void
}) {
  const content = (
    <>
      <Icon className="mr-1.5 h-4 w-4" />
      {label}
    </>
  )
  return lockedReason === undefined ? (
    <Button
      size="sm"
      variant="outline"
      className="text-foreground"
      onClick={onClick}
    >
      {content}
    </Button>
  ) : (
    <LockedButton size="sm" variant="outline" reason={lockedReason}>
      {content}
    </LockedButton>
  )
}
