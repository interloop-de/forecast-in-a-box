/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The schedules list — enabled/disabled tabs, faceted search and pagination. */

import { useState } from 'react'
import { Clock, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import { ScheduleListItem } from './ScheduleListItem'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import type { ParsedQuery } from '@/features/journal/facets/facet-types'
import { Button } from '@/components/ui/button'
import { pageSlice } from '@/features/journal/utils/page-slice'
import { useScheduleGroups } from '@/features/schedules/hooks/useScheduleGroups'
import { stripSystemTags } from '@/lib/system-tags'
import { FacetSearchBar } from '@/features/journal/facets/FacetSearchBar'
import { addToken, parseQuery } from '@/features/journal/facets/parse-query'
import { applyFacetQuery } from '@/features/journal/facets/apply-facet-query'
import { EmptyState } from '@/components/common/EmptyState'
import { ErrorPanel } from '@/components/common/ErrorPanel'
import { ListPageContainer } from '@/components/common/ListPageContainer'
import { LoadingSpinner } from '@/components/common/LoadingSpinner'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 10

type EnabledFilter = 'all' | 'enabled' | 'disabled'

const ENABLED_FILTERS: Array<EnabledFilter> = ['all', 'enabled', 'disabled']

/**
 * Apply a faceted search query to the schedule list. Schedules only understand
 * `tag` facets; other tokens fold into the free-text match.
 */
function filterSchedules(
  groups: ReadonlyArray<ScheduleGroup>,
  query: ParsedQuery,
): Array<ScheduleGroup> {
  return applyFacetQuery(groups, query, {
    supportedKeys: ['tag'],
    matchFacet: ({ current }, _key, value) =>
      stripSystemTags(current.tags).some((tag) =>
        tag.toLowerCase().includes(value.toLowerCase()),
      ),
    matchText: ({ current: schedule }, text) =>
      (schedule.display_name ?? '').toLowerCase().includes(text) ||
      (schedule.display_description ?? '').toLowerCase().includes(text) ||
      schedule.experiment_id.toLowerCase().includes(text) ||
      stripSystemTags(schedule.tags).some((tag) =>
        tag.toLowerCase().includes(text),
      ),
  })
}

export function ScheduleListPage() {
  const { t } = useTranslation('schedules')
  const [page, setPage] = useState(1)
  const [enabledFilter, setEnabledFilter] = useState<EnabledFilter>('all')
  const [query, setQuery] = useState('')

  const { groups, isPending, isError, error } = useScheduleGroups()

  if (isPending) {
    return (
      <ListPageContainer>
        <PageHeader
          title={t('page.title')}
          description={t('page.description')}
        />
        <div className="flex justify-center py-12">
          <LoadingSpinner text={t('list.loading')} />
        </div>
      </ListPageContainer>
    )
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

  const shown = pageSlice(
    filterSchedules(
      groups.filter(
        ({ current }) =>
          enabledFilter === 'all' ||
          current.enabled === (enabledFilter === 'enabled'),
      ),
      parseQuery(query),
    ),
    page,
    PAGE_SIZE,
  )

  return (
    <ListPageContainer>
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        actions={
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link to="/execute" />}
          >
            <Play />
            {t('page.runsLink')}
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex flex-col items-start justify-end gap-4 border-b border-border p-6 sm:flex-row sm:items-center">
          {/* Faceted search — shared with the Forecast Journal — plus tabs. */}
          <div className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-2 sm:w-auto sm:justify-end">
            <FacetSearchBar
              value={query}
              onChange={(value) => {
                setQuery(value)
                setPage(1)
              }}
            />

            <div className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
              {ENABLED_FILTERS.map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => {
                    setEnabledFilter(filter)
                    setPage(1)
                  }}
                  className={cn(
                    'rounded-md px-3 py-1.5 transition-colors',
                    enabledFilter === filter
                      ? 'bg-primary/10 text-primary'
                      : 'hover:bg-muted',
                  )}
                >
                  {t(`filter.${filter}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-border">
          {shown.items.length > 0 ? (
            shown.items.map((group) => (
              <ScheduleListItem
                key={group.current.experiment_id}
                group={group}
                onAddFacet={(token) =>
                  setQuery((current) => addToken(current, token))
                }
              />
            ))
          ) : (
            <EmptyState
              icon={Clock}
              title={groups.length > 0 ? t('empty.noMatch') : t('empty.title')}
              description={
                groups.length > 0
                  ? t('empty.noMatchDescription')
                  : t('empty.description')
              }
            />
          )}
        </div>

        <Pagination
          page={shown.page}
          totalPages={shown.totalPages}
          onPageChange={setPage}
        />
      </Card>
    </ListPageContainer>
  )
}
