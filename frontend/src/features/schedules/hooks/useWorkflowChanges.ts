/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Where a schedule moved on to another workflow, and what changed. */

import { useMemo } from 'react'
import type { TimelineRun } from '@/features/schedules/hooks/useScheduleGroups'
import type { WorkflowChanges } from '@/features/schedules/hooks/useWorkflowDifferences'
import { useWorkflowDifferences } from '@/features/schedules/hooks/useWorkflowDifferences'

/** Changes by the first run with them; `runs` oldest first, those without a schedule have none. */
export function useWorkflowChanges(
  runs: ReadonlyArray<TimelineRun>,
): WorkflowChanges {
  const pairs = useMemo(
    () =>
      runs.slice(1).flatMap((run, i) => {
        const before = runs[i].schedule
        return before && run.schedule
          ? [{ id: run.run_id, before, after: run.schedule }]
          : []
      }),
    [runs],
  )
  return useWorkflowDifferences(pairs)
}
