/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The /executions page — the Forecast Journal, filtered and paged in the client
 * over the full run list (the backend list has no filters). */

import { useCallback, useMemo, useState } from 'react'
import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, getRouteApi } from '@tanstack/react-router'
import type {
  ForecastRunViewModel,
  RunFilter,
  TriggerFilter,
} from '@/features/journal/types'
import type { GroupBy } from '@/features/journal/grouping/group-runs'
import { COMPARED_RUNS } from '@/features/executions/utils/run-comparison'
import { useRunSelection } from '@/features/journal/hooks/useRunSelection'
import { CompareSelectionBar } from '@/features/journal/components/CompareSelectionBar'
import { Button } from '@/components/ui/button'
import { P } from '@/components/base/typography'
import { useJobStatusCounts } from '@/api/hooks/useJobStatusCounts'
import { useServerTime } from '@/api/hooks/useSchedules'
import { useScheduleOfRun } from '@/features/journal/data/useScheduleOfRun'
import { foldSchedules } from '@/features/journal/grouping/group-runs'
import { useForecastRuns } from '@/features/journal/data/useForecastRuns'
import {
  countTabs,
  filterByTrigger,
  filterRuns,
  withStoppedFilter,
} from '@/features/journal/utils/filter-runs'
import { pageSlice } from '@/features/journal/utils/page-slice'
import { addToken, parseQuery } from '@/features/journal/facets/parse-query'
import { ForecastRunList } from '@/features/journal/components/ForecastRunList'
import { ForecastRunSearchHeader } from '@/features/journal/components/ForecastRunSearchHeader'
import { TriggerFilterToggle } from '@/features/journal/components/TriggerFilterToggle'
import { ErrorPanel } from '@/components/common/ErrorPanel'
import { ListPageContainer } from '@/components/common/ListPageContainer'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { formatInZone } from '@/lib/datetime'

const PAGE_SIZE = 10

const EXECUTIONS_FILTERS: ReadonlyArray<RunFilter> = [
  'all',
  'submitted',
  'running',
  'completed',
  'failed',
  'bookmarked',
]

const route = getRouteApi('/_authenticated/execute/')

export function RunListPage() {
  const { t } = useTranslation('executions')
  const [page, setPage] = useState(1)
  const selection = useRunSelection(COMPARED_RUNS)
  const search = route.useSearch()
  const navigate = route.useNavigate()

  // Journal state lives in the URL — shareable and reload-safe.
  const query = search.q ?? ''
  const activeFilter: RunFilter = search.status ?? 'all'
  const groupBy: GroupBy = search.group ?? 'schedule'

  const setQuery = (value: string) => {
    setPage(1)
    void navigate({ search: (prev) => ({ ...prev, q: value || undefined }) })
  }
  const setActiveFilter = (status: RunFilter) => {
    void navigate({
      search: (prev) => ({
        ...prev,
        status: status === 'all' ? undefined : status,
      }),
    })
  }
  const setTriggerFilter = (trigger: TriggerFilter) => {
    setPage(1)
    void navigate({
      search: (prev) => ({
        ...prev,
        trigger: trigger === 'all' ? undefined : trigger,
      }),
    })
  }
  const setGroupBy = (group: GroupBy) => {
    setPage(1)
    void navigate({
      search: (prev) => ({
        ...prev,
        group: group === 'schedule' ? undefined : group,
      }),
    })
  }

  const {
    runs: allRuns,
    counts: statusCounts,
    total: totalRuns,
    serverTotal,
    isLoading,
    isError,
    error,
  } = useJobStatusCounts()
  const windowCapped = serverTotal > totalRuns
  const { runs, toggleBookmark } = useForecastRuns(allRuns)
  const { isPending: areSchedulesPending, isError: areSchedulesUnknown } =
    useScheduleOfRun()
  const triggerFilter: TriggerFilter = areSchedulesUnknown
    ? 'all'
    : (search.trigger ?? 'all')
  const triggered = useMemo(
    () => filterByTrigger(runs, triggerFilter),
    [runs, triggerFilter],
  )

  // App-TZ date — keeps the facet aligned with the row in any client TZ.
  const { serverTimeToLocal, timeZone } = useServerTime()
  const displayDateFor = useCallback(
    (run: ForecastRunViewModel) =>
      formatInZone(serverTimeToLocal(run.createdAt), timeZone, 'yyyy-MM-dd'),
    [serverTimeToLocal, timeZone],
  )

  const noRunsYet = !isLoading && runs.length === 0
  const filterCounts = useMemo(() => countTabs(triggered), [triggered])
  const filtered = useMemo(
    () =>
      filterRuns(triggered, activeFilter, parseQuery(query), displayDateFor),
    [triggered, activeFilter, query, displayDateFor],
  )
  // A schedule counts as one row of the page.
  const entries = useMemo(
    () =>
      foldSchedules(filtered, (run) =>
        groupBy === 'schedule' ? run.scheduleId : null,
      ),
    [filtered, groupBy],
  )
  const paged = pageSlice(entries, page, PAGE_SIZE)
  const runsById = useMemo(
    () => new Map(runs.map((run) => [run.runId, run])),
    [runs],
  )
  const toggleSelect = (runId: string) => {
    const run = runsById.get(runId)
    if (run) selection.toggle(run)
  }

  if (isError) {
    return (
      <ListPageContainer>
        <PageHeader
          title={t('page.title')}
          description={t('page.description')}
        />
        <ErrorPanel message={error?.message ?? ''} />
      </ListPageContainer>
    )
  }

  return (
    <ListPageContainer>
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        actions={
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link to="/schedules" />}
          >
            <Clock />
            {t('page.schedules')}
          </Button>
        }
      />

      <ForecastRunList
        runs={paged.items.flatMap((entry) => entry.runs)}
        isLoading={
          isLoading ||
          ((groupBy === 'schedule' || triggerFilter !== 'all') &&
            areSchedulesPending)
        }
        isFiltered={activeFilter !== 'all' || query.trim() !== ''}
        emptyText={noRunsYet ? t('empty.description') : t('empty.filtered')}
        emptyAction={
          noRunsYet ? (
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link to="/configure" />}
            >
              {t('empty.action')}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery('')
                setActiveFilter('all')
                setTriggerFilter('all')
              }}
            >
              {t('empty.clearFilters')}
            </Button>
          )
        }
        groupBy={groupBy}
        onToggleBookmark={toggleBookmark}
        onAddFacet={(token) => setQuery(addToken(query, token))}
        selectedIds={selection.selectedIds}
        selectionCap={selection.cap}
        onToggleSelect={toggleSelect}
        header={
          <>
            <ForecastRunSearchHeader
              counts={filterCounts}
              countDigits={String(totalRuns).length}
              query={query}
              onQueryChange={setQuery}
              activeFilter={activeFilter}
              onFilterChange={(filter) => {
                setActiveFilter(filter)
                setPage(1)
              }}
              filters={withStoppedFilter(
                EXECUTIONS_FILTERS,
                statusCounts.stopped > 0,
                activeFilter,
              )}
              extraFilter={
                <TriggerFilterToggle
                  value={triggerFilter}
                  isDisabled={areSchedulesUnknown}
                  onChange={setTriggerFilter}
                />
              }
              groupBy={groupBy}
              onGroupByChange={setGroupBy}
            />
            <CompareSelectionBar
              selectedRuns={selection.selectedRuns}
              onClear={selection.clear}
            />
            {windowCapped && (
              <P className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
                {t('list.windowCapped', {
                  shown: totalRuns,
                  total: serverTotal,
                })}
              </P>
            )}
          </>
        }
        footer={
          <Pagination
            page={paged.page}
            totalPages={paged.totalPages}
            onPageChange={setPage}
          />
        }
      />
    </ListPageContainer>
  )
}
