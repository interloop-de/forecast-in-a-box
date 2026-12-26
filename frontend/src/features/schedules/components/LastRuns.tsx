/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The last runs of a schedule in a list row; newest at the right edge. */

import { useTranslation } from 'react-i18next'
import type { GroupRuns } from '@/features/schedules/hooks/useScheduleGroups'
import { MoreRuns } from '@/features/schedules/components/MoreRuns'
import { cn } from '@/lib/utils'
import { RunMarks } from '@/features/schedules/components/RunMarks'

/** Run marks per row. */
export const LAST_RUNS = 14

export function LastRuns({
  history: { runs, total },
  isHidden = false,
}: {
  history: GroupRuns
  /** Keeps the place, for a row that shows the whole history. */
  isHidden?: boolean
}) {
  const { t } = useTranslation('schedules')
  return (
    <div
      role="group"
      aria-label={t('list.lastRuns')}
      className={cn(
        'flex w-70 shrink-0 items-center gap-px lg:justify-end',
        isHidden && 'invisible',
      )}
    >
      <MoreRuns
        side="earlier"
        count={total - Math.min(runs.length, LAST_RUNS)}
      />
      <RunMarks
        runs={runs}
        start={Math.max(0, runs.length - LAST_RUNS)}
        count={LAST_RUNS}
      />
    </div>
  )
}
