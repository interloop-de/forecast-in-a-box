/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { useTranslation } from 'react-i18next'
import type { ForecastRunViewModel } from '@/features/journal/types'
import { CompareActions } from '@/features/executions/components/CompareActions'
import { ComparedRuns } from '@/features/executions/components/ComparedRuns'
import { useRunsWithBaseTime } from '@/features/executions/hooks/useRunsWithBaseTime'
import { newestFirst } from '@/features/executions/utils/run-comparison'
import { Button } from '@/components/ui/button'

interface CompareSelectionBarProps {
  selectedRuns: ReadonlyArray<ForecastRunViewModel>
  onClear: () => void
}

/** Sits under a run list's search header: two ticked runs open side by side. */
export function CompareSelectionBar({
  selectedRuns,
  onClear,
}: CompareSelectionBarProps) {
  const { t } = useTranslation('journal')
  const answer = useRunsWithBaseTime(selectedRuns.map((run) => run.runId))
  const runs = newestFirst(answer.runs)

  return (
    <div className="-mt-6 flex flex-wrap items-center gap-3 border-b border-border px-4 py-2 text-sm text-muted-foreground sm:px-6">
      <CompareActions runs={runs} emptyReason={t('compare.selectTwoHint')} />
      <Button
        size="sm"
        variant="ghost"
        disabled={runs.length === 0}
        onClick={onClear}
      >
        {t('compare.clear')}
      </Button>
      {runs.length === 0 ? (
        <span>{t('compare.selectTwoHint')}</span>
      ) : (
        <>
          <span className="tabular-nums">
            {t('compare.selectedCount', { count: runs.length })}
          </span>
          <ComparedRuns runs={runs} />
        </>
      )}
    </div>
  )
}
