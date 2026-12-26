/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Thumbnail of the newest result of a schedule; opens the plot viewer with all steps. */

import { useMemo } from 'react'
import { ImageOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { GroupRuns } from '@/features/schedules/hooks/useScheduleGroups'
import { useFableRetrieve } from '@/api/hooks/useFable'
import { useJobStatus } from '@/api/hooks/useJobs'
import { useServerTime } from '@/api/hooks/useSchedules'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { currentPlot } from '@/features/dashboard/utils/current-plot'
import { registerFirstPartyAdapters } from '@/features/executions/outputs/adapters'
import { resolveAdapter } from '@/features/executions/outputs/registry'
import {
  plotBaseTime,
  readablePlots,
} from '@/features/executions/outputs/run-pairing'
import { useDimFormat } from '@/features/executions/outputs/useDimFormat'
import { ImageThumbnail } from '@/features/executions/outputs/viewers/ImageThumbnail'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { formatInZone } from '@/lib/datetime'

registerFirstPartyAdapters()

const HOUR_MS = 3_600_000
const TIME_PATTERN = 'yyyy-MM-dd HH:mm'

export function NewestResult({
  name,
  history,
}: {
  name: string
  history: GroupRuns
}) {
  const { t } = useTranslation('dashboard')
  const { serverTimeToLocal, timeZone } = useServerTime()
  const run = history.runs.filter(({ status }) => status === 'completed').at(-1)
  const { data: detail, isError } = useJobStatus(run?.run_id)
  const { data: blueprint, isPending } = useFableRetrieve(
    detail?.blueprint_id,
    detail?.blueprint_version,
  )
  const format = useDimFormat(detail?.outputs ?? null)
  // A plot picked before the base time is known would change under the reader.
  const settled = detail !== undefined && !isPending
  const plot = useMemo(
    () =>
      settled
        ? currentPlot(
            readablePlots(detail),
            ({ originalBlock }) =>
              plotBaseTime(detail, blueprint?.builder, originalBlock),
            // Whole hours: the pick stays put between polls.
            Math.floor(Date.now() / HOUR_MS) * HOUR_MS,
            blueprint?.builder,
          )
        : null,
    [settled, detail, blueprint],
  )

  if (!run || !plot) {
    const reason =
      isError || history.isError
        ? t('schedules.loadFailed')
        : !history.isPending && !run
          ? t('schedules.noCompleted')
          : settled
            ? t('schedules.noPlot')
            : null
    return reason ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              aria-label={reason}
              className="flex h-18 w-full items-center justify-center rounded-md bg-muted text-muted-foreground"
            />
          }
        >
          <ImageOff className="h-4 w-4" />
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    ) : (
      <span className="block h-18 w-full animate-pulse rounded-md bg-muted" />
    )
  }

  const adapter = resolveAdapter(plot.mimeType)
  const baseTime =
    detail && plotBaseTime(detail, blueprint?.builder, plot.originalBlock)
  const time =
    baseTime == null
      ? formatInZone(
          serverTimeToLocal(slotTime(run), { roundMinute: true }),
          timeZone,
          TIME_PATTERN,
        )
      : t('schedules.baseTime', {
          time: formatInZone(baseTime, timeZone, TIME_PATTERN),
        })
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to="/execute/$jobId"
            params={{ jobId: run.run_id }}
            search={{ plot: plot.taskId }}
            aria-label={t('schedules.openNewest', { name, time })}
            className="block h-18 w-full overflow-hidden rounded-md ring-1 ring-border transition-shadow hover:ring-primary/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none [&>div]:h-full [&>div]:rounded-none"
          />
        }
      >
        <ImageThumbnail item={plot} adapter={adapter} />
      </TooltipTrigger>
      <TooltipContent
        side="left"
        className="block w-88 max-w-none space-y-2 p-2"
      >
        <ImageThumbnail item={plot} adapter={adapter} fit="contain" />
        <p className="px-1 text-sm tabular-nums">
          {time}
          {plot.dims && ` · ${format.dims(plot.dims, 'compact')}`}
        </p>
      </TooltipContent>
    </Tooltip>
  )
}
