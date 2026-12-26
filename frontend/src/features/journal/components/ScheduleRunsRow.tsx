/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** A schedule in the run list: its last runs at a glance, opening to list them. */

import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { ForecastRunViewModel } from '@/features/journal/types'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import { Button } from '@/components/ui/button'
import { RunStatusIcon } from '@/features/executions/components/RunStatusIcon'
import { FableMiniFlow } from '@/features/journal/components/FableMiniFlow'
import { LAST_RUNS, LastRuns } from '@/features/schedules/components/LastRuns'
import { RunHistory } from '@/features/schedules/components/RunHistory'
import { ScheduleCadence } from '@/features/schedules/components/ScheduleCadence'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { triggerOfSchedule } from '@/features/schedules/utils/trigger'
import { useGroupRuns } from '@/features/schedules/hooks/useScheduleGroups'
import { scheduleName } from '@/features/schedules/utils/schedule-groups'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { parseUtc } from '@/features/executions/outputs/run-pairing'
import { useFableRetrieve } from '@/api/hooks/useFable'
import { useServerTime } from '@/api/hooks/useSchedules'
import { formatInZone } from '@/lib/datetime'
import { useUiStore } from '@/stores/uiStore'
import { cn } from '@/lib/utils'

/** Runs listed at first, and added by "Show more". */
const PAGE = 10

interface ScheduleRunsRowProps {
  group: ScheduleGroup
  /** Newest first. */
  runs: ReadonlyArray<ForecastRunViewModel>
  /** The runs are a selection: counts them, and lists them right away. */
  isFiltered: boolean
  /** The other rows start with a checkbox. */
  hasCheckboxes: boolean
  renderRun: (run: ForecastRunViewModel) => ReactNode
}

export function ScheduleRunsRow({
  group,
  runs,
  isFiltered,
  hasCheckboxes,
  renderRun,
}: ScheduleRunsRowProps) {
  const { t } = useTranslation('journal')
  const { timeZone } = useServerTime()
  const schedule = group.current
  const scheduleId = schedule.experiment_id
  const isOpen = useUiStore(
    (state) => state.openSchedules[scheduleId] ?? isFiltered,
  )
  const setScheduleOpen = useUiStore((state) => state.setScheduleOpen)
  const showFlow = useUiStore((state) => state.journalShowFlow)
  const { data: blueprint } = useFableRetrieve(schedule.blueprint_id)
  const [limit, setLimit] = useState(PAGE)
  const history = useGroupRuns(group, LAST_RUNS)
  const last = history.runs.at(-1)
  const name = scheduleName(schedule)
  const count = isFiltered ? runs.length : history.total || runs.length
  const listId = `runs-of-${scheduleId}`

  return (
    <div data-testid={`schedule-row-${scheduleId}`}>
      <div className="flex items-center gap-4 p-6 transition-colors hover:bg-muted/50 max-sm:flex-wrap">
        {hasCheckboxes && (
          <span aria-hidden className="size-4 shrink-0 max-sm:hidden" />
        )}
        <div className="shrink-0">
          <RunStatusIcon status={runs[0].status} />
        </div>
        <div className="min-w-0 grow basis-0 max-sm:basis-3/4">
          <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <TriggerSign trigger={triggerOfSchedule(schedule)} />
            <Link
              to="/schedules/$scheduleId"
              params={{ scheduleId }}
              className={cn(
                'truncate hover:underline',
                !schedule.enabled && 'text-muted-foreground',
              )}
            >
              {name}
            </Link>
          </div>
          <div className="mt-1 text-sm text-muted-foreground">
            <ScheduleCadence schedule={schedule} />
            {!schedule.enabled &&
              last &&
              ` · ${t('series.lastRun', {
                time: formatInZone(
                  parseUtc(slotTime(last)),
                  timeZone,
                  'yyyy-MM-dd HH:mm',
                ),
              })}`}
          </div>
        </div>
        {showFlow && blueprint && (
          <FableMiniFlow
            builder={blueprint.builder}
            className="max-w-[18rem] shrink-0"
            monochrome
          />
        )}
        <LastRuns history={history} isHidden={isOpen} />
        <Button
          variant="outline"
          size="sm"
          className="w-28 shrink-0 justify-between tabular-nums"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-label={t(isOpen ? 'series.hide' : 'series.show', {
            count,
            name,
          })}
          onClick={() => setScheduleOpen(scheduleId, !isOpen)}
        >
          {t('series.count', { count })}
          <ChevronDown
            className={cn('transition-transform', isOpen && 'rotate-180')}
          />
        </Button>
      </div>
      {isOpen && (
        <div
          id={listId}
          className="divide-y divide-border/60 border-t border-border/60 bg-muted/20"
        >
          <div className="px-6 py-4">
            <RunHistory group={group} />
          </div>
          {runs.slice(0, limit).map(renderRun)}
          <div className="flex items-center gap-4 px-6 py-2">
            {runs.length > limit && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLimit(limit + PAGE)}
              >
                {t('series.more', {
                  count: Math.min(PAGE, runs.length - limit),
                })}
              </Button>
            )}
            <Link
              to="/schedules/$scheduleId"
              params={{ scheduleId }}
              className="ml-auto inline-flex items-center text-sm font-medium text-primary hover:underline"
            >
              {t('series.openSchedule')}
              <ChevronRight className="ml-0.5 h-3 w-3" />
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
