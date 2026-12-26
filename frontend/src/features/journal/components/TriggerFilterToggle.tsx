/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Narrows the run list to scheduled or to single runs. */

import { CirclePlay, Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TriggerFilter } from '@/features/journal/types'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const FILTERS: ReadonlyArray<TriggerFilter> = ['all', 'schedule', 'single']

export function TriggerFilterToggle({
  value,
  isDisabled = false,
  onChange,
}: {
  value: TriggerFilter
  /** The schedules could not be read. */
  isDisabled?: boolean
  onChange: (filter: TriggerFilter) => void
}) {
  const { t } = useTranslation('journal')
  return (
    <ToggleGroup
      value={[value]}
      onValueChange={(values) => {
        // Base UI single-select is still string[]; ignore empty (re-click).
        const next = values[0]
        if (next) onChange(next as TriggerFilter)
      }}
      disabled={isDisabled}
      variant="outline"
      size="sm"
      aria-label={t('triggerFilter.label')}
    >
      {FILTERS.map((filter) => (
        <ToggleGroupItem
          key={filter}
          value={filter}
          variant="outline"
          size="sm"
          className="gap-1.5 whitespace-nowrap"
        >
          {filter === 'schedule' && (
            <Clock className="text-muted-foreground" aria-hidden />
          )}
          {filter === 'single' && (
            <CirclePlay className="text-muted-foreground" aria-hidden />
          )}
          {t(`triggerFilter.${filter}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
