/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/**
 * ScheduleDetailPage — schedule metadata, configuration overview, and the
 * schedule's runs rendered through the shared Forecast Journal.
 */

import { useCallback, useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Pencil,
  Trash2,
  Workflow,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useQueries } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import type { ForecastRunViewModel, RunFilter } from '@/features/journal/types'
import type { GroupBy } from '@/features/journal/grouping/group-runs'
import { formatInZone } from '@/lib/datetime'
import { CompareSelectionBar } from '@/features/journal/components/CompareSelectionBar'
import { COMPARED_RUNS } from '@/features/executions/utils/run-comparison'
import { useRunSelection } from '@/features/journal/hooks/useRunSelection'
import {
  fableRetrieveQueryOptions,
  useBlockCatalogue,
} from '@/api/hooks/useFable'
import { useScheduleNextRun, useServerTime } from '@/api/hooks/useSchedules'
import {
  cronToHumanReadable,
  formatLocalDateTime,
} from '@/features/schedules/utils/cron'
import { ConfirmDeleteScheduleDialog } from '@/features/schedules/components/ConfirmDeleteScheduleDialog'
import { EditScheduleDialog } from '@/features/schedules/components/EditScheduleDialog'
import { TryVariationMenu } from '@/features/schedules/components/TryVariationMenu'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { triggerOfSchedule } from '@/features/schedules/utils/trigger'
import { ButtonGroup } from '@/components/ui/button-group'
import { EnabledSwitch } from '@/features/schedules/components/EnabledSwitch'
import {
  ALL_RUNS,
  useGroupRuns,
  useScheduleGroups,
} from '@/features/schedules/hooks/useScheduleGroups'
import { RunHistory } from '@/features/schedules/components/RunHistory'
import {
  findGroup,
  groupMembers,
  scheduleName,
  scheduleTiming,
  workflowSearch,
} from '@/features/schedules/utils/schedule-groups'
import { RunCanvas } from '@/features/executions/components/RunCanvas'
import { scheduleRunToViewModel } from '@/features/journal/adapters'
import {
  filterRuns,
  withStoppedFilter,
} from '@/features/journal/utils/filter-runs'
import { pageSlice } from '@/features/journal/utils/page-slice'
import { addToken, parseQuery } from '@/features/journal/facets/parse-query'
import { ForecastRunList } from '@/features/journal/components/ForecastRunList'
import { ForecastRunSearchHeader } from '@/features/journal/components/ForecastRunSearchHeader'
import { useRunFavourites } from '@/features/journal/hooks/useRunFavourites'
import { ErrorPanel } from '@/components/common/ErrorPanel'
import { LockedButton } from '@/components/common/LockedButton'
import { LoadingSpinner } from '@/components/common/LoadingSpinner'
import { H1, P } from '@/components/base/typography'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { PAGE_WIDTH_CLASS } from '@/lib/page-width'

const PAGE_SIZE = 10
/** One schedule, so neither by schedule nor by its tags. */
const GROUP_OPTIONS: ReadonlyArray<GroupBy> = ['date', 'none']

const SCHEDULE_RUN_FILTERS: ReadonlyArray<RunFilter> = [
  'all',
  'submitted',
  'running',
  'completed',
  'failed',
  'bookmarked',
]

export function ScheduleDetailPage() {
  const { t } = useTranslation(['schedules', 'executions'])
  const { scheduleId } = useParams({
    from: '/_authenticated/schedules/$scheduleId',
  })
  const [runsPage, setRunsPage] = useState(1)
  const [runFilter, setRunFilter] = useState<RunFilter>('all')
  const [runQuery, setRunQuery] = useState('')
  const [runGroupBy, setRunGroupBy] = useState<GroupBy>('date')
  const [editScheduleOpen, setEditScheduleOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const navigate = useNavigate()
  const selection = useRunSelection(COMPARED_RUNS)

  const { groups, isPending: groupsPending, error } = useScheduleGroups()
  const group = findGroup(groups, scheduleId)
  const members = group ? groupMembers(group) : []
  const history = useGroupRuns(group, ALL_RUNS)
  const { data: nextRun } = useScheduleNextRun(
    group?.current.enabled ? group.current.experiment_id : undefined,
  )
  const { data: catalogue } = useBlockCatalogue()
  // One workflow per member: earlier runs keep the one they ran with.
  const workflows = useQueries({
    queries: members.map((member) =>
      fableRetrieveQueryOptions(member.blueprint_id, member.blueprint_version),
    ),
  })
  const { serverTimeToLocal, timeZone } = useServerTime()
  const { isBookmarked, toggleBookmark } = useRunFavourites()

  const containerClass = cn(
    PAGE_WIDTH_CLASS,
    'space-y-6 px-4 py-8 sm:px-6 lg:px-8',
  )

  // App-TZ date — keeps the facet aligned with the row in any client TZ.
  // Declared before the early returns so the hook order never changes.
  const displayDateFor = useCallback(
    (run: ForecastRunViewModel) =>
      formatInZone(serverTimeToLocal(run.createdAt), timeZone, 'yyyy-MM-dd'),
    [serverTimeToLocal, timeZone],
  )

  if (groupsPending) {
    return (
      <div className={containerClass}>
        <div className="flex justify-center py-12">
          <LoadingSpinner text={t('list.loading')} />
        </div>
      </div>
    )
  }

  if (!group) {
    return (
      <div className={containerClass}>
        {error ? (
          <ErrorPanel
            message={t('errors.scheduleNotLoaded', { message: error.message })}
          />
        ) : (
          <P className="text-danger">{t('errors.scheduleNotFound')}</P>
        )}
      </div>
    )
  }

  const schedule = group.current
  const name = scheduleName(schedule)
  const blueprint = workflows[0].data

  const runViewModels = [...history.runs].reverse().map((run) =>
    scheduleRunToViewModel({
      run,
      blueprintId: run.schedule.blueprint_id,
      blueprintVersion: run.schedule.blueprint_version,
      blueprint: workflows[members.indexOf(run.schedule)]?.data,
      catalogue,
      isBookmarked: isBookmarked(run.run_id),
    }),
  )
  const filteredRuns = filterRuns(
    runViewModels,
    runFilter,
    parseQuery(runQuery),
    displayDateFor,
  )
  const completed = history.runs.filter((run) => run.status === 'completed')
  const newest = completed.at(-1)
  const pagedRuns = pageSlice(filteredRuns, runsPage, PAGE_SIZE)
  const totalRunPages = pagedRuns.totalPages
  const toggleSelect = (runId: string) => {
    const run = runViewModels.find((r) => r.runId === runId)
    if (run) selection.toggle(run)
  }
  const nextRunDate = nextRun
    ? serverTimeToLocal(nextRun, { roundMinute: true })
    : null

  return (
    <div className={containerClass}>
      {/* Header */}
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5 self-start"
        nativeButton={false}
        render={<Link to="/schedules" />}
      >
        <ArrowLeft className="h-4 w-4" />
        {t('detail.backLink')}
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-3">
            <TriggerSign
              trigger={triggerOfSchedule(schedule)}
              className="size-6"
            />
            <H1 className="min-w-0 text-2xl wrap-anywhere">{name}</H1>
            <EnabledSwitch schedule={schedule} />
            <span className="text-sm text-muted-foreground">
              {schedule.enabled ? t('detail.enabled') : t('detail.disabled')}
            </span>
          </div>
          <P className="text-sm tabular-nums">
            {cronToHumanReadable(schedule.cron_expr, timeZone)}
            {nextRunDate && (
              <>
                {' · '}
                {t('detail.nextAt', {
                  time: formatLocalDateTime(nextRunDate, timeZone),
                })}{' '}
                <span className="text-muted-foreground">
                  ({formatDistanceToNow(nextRunDate, { addSuffix: true })})
                </span>
              </>
            )}
          </P>
          {schedule.display_description && (
            <P className="text-sm text-muted-foreground">
              {schedule.display_description}
            </P>
          )}
          <P className="text-sm text-muted-foreground tabular-nums">
            {t('detail.created', {
              // The first of the schedules it took over from counts.
              date: formatInZone(
                serverTimeToLocal(members[members.length - 1].created_at),
                timeZone,
                'yyyy-MM-dd',
              ),
              user: schedule.created_by,
            })}
          </P>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonGroup>
            <Button
              className="gap-1.5"
              nativeButton={false}
              render={
                <Link to="/configure" search={workflowSearch(schedule)} />
              }
            >
              <Workflow className="h-4 w-4" />
              {t('actions.editWorkflow')}
            </Button>
            <TryVariationMenu
              onSelect={() =>
                void navigate({
                  to: '/configure',
                  search: { ...workflowSearch(schedule), schedule: undefined },
                })
              }
            />
          </ButtonGroup>
          <Button
            variant="outline"
            className="gap-1.5"
            onClick={() => setEditScheduleOpen(true)}
          >
            <Pencil className="h-4 w-4" />
            {t('actions.editSettings')}
          </Button>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t('actions.delete')}
                  onClick={() => setDeleteOpen(true)}
                />
              }
            >
              <Trash2 className="h-4 w-4" />
            </TooltipTrigger>
            <TooltipContent>{t('actions.delete')}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <Card className="gap-2 p-6">
        <RunHistory
          group={group}
          actions={
            newest && completed.length >= COMPARED_RUNS ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      nativeButton={false}
                      render={
                        <Link
                          to="/execute/$jobId"
                          params={{ jobId: newest.run_id }}
                          search={{ panel: 'compare' }}
                        />
                      }
                    />
                  }
                >
                  <Columns2 className="h-4 w-4" />
                  {t('detail.compareRuns')}
                </TooltipTrigger>
                <TooltipContent>{t('detail.compareRunsHint')}</TooltipContent>
              </Tooltip>
            ) : (
              <LockedButton
                variant="outline"
                size="sm"
                className="gap-1.5"
                reason={t(
                  history.isPending
                    ? 'executions:compareRuns.loading'
                    : 'detail.compareNeedsTwo',
                )}
              >
                <Columns2 className="h-4 w-4" />
                {t('detail.compareRuns')}
              </LockedButton>
            )
          }
        />
      </Card>

      {/* Configuration overview */}
      {blueprint && catalogue && (
        // On wide screens the canvas fills its parent, which needs a height.
        <div className="flex flex-col min-[1280px]:h-80">
          <RunCanvas
            fable={blueprint.builder}
            catalogue={catalogue}
            schedule={{
              label: scheduleTiming(schedule, timeZone),
              isEnabled: schedule.enabled,
              hint: t('actions.editSettings'),
              onOpen: () => setEditScheduleOpen(true),
            }}
          />
        </div>
      )}

      {/* Runs — rendered through the shared Forecast Journal */}
      <ForecastRunList
        runs={pagedRuns.items}
        groupBy={runGroupBy}
        inSchedule
        emptyText={
          history.isError ? t('errors.runsNotLoaded') : t('detail.noRuns')
        }
        onToggleBookmark={toggleBookmark}
        onAddFacet={(token) => setRunQuery((prev) => addToken(prev, token))}
        selectedIds={selection.selectedIds}
        selectionCap={selection.cap}
        onToggleSelect={toggleSelect}
        header={
          <>
            <ForecastRunSearchHeader
              title={t('schedules:detail.runsTitle')}
              query={runQuery}
              onQueryChange={(value) => {
                setRunQuery(value)
                setRunsPage(1)
              }}
              activeFilter={runFilter}
              onFilterChange={(filter) => {
                setRunFilter(filter)
                setRunsPage(1)
              }}
              filters={withStoppedFilter(
                SCHEDULE_RUN_FILTERS,
                runViewModels.some((run) => run.status === 'stopped'),
                runFilter,
              )}
              groupBy={runGroupBy}
              groupByOptions={GROUP_OPTIONS}
              onGroupByChange={setRunGroupBy}
            />
            <CompareSelectionBar
              selectedRuns={selection.selectedRuns}
              onClear={selection.clear}
            />
          </>
        }
        footer={
          totalRunPages > 1 ? (
            <div className="border-t border-border p-4 text-center">
              <div className="flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagedRuns.page <= 1}
                  onClick={() => setRunsPage((p) => p - 1)}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" />
                  {t('pagination.previous')}
                </Button>
                <span className="text-sm text-muted-foreground">
                  {t('pagination.page', {
                    current: pagedRuns.page,
                    total: totalRunPages,
                  })}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagedRuns.page >= totalRunPages}
                  onClick={() => setRunsPage((p) => p + 1)}
                >
                  {t('pagination.next')}
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : null
        }
      />

      <EditScheduleDialog
        schedule={schedule}
        open={editScheduleOpen}
        onOpenChange={setEditScheduleOpen}
      />
      <ConfirmDeleteScheduleDialog
        group={group}
        name={name}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => void navigate({ to: '/schedules' })}
      />
    </div>
  )
}
