/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The newest runs of a schedule as a row of marks, oldest first. */

import type { GroupRun } from '@/features/schedules/hooks/useScheduleGroups'
import { RunMark } from '@/features/schedules/components/RunMark'
import { useWorkflowChanges } from '@/features/schedules/hooks/useWorkflowChanges'

interface RunMarksProps {
  /** Oldest slot first. */
  runs: ReadonlyArray<GroupRun>
  /** Part of `runs` that is shown. */
  start: number
  count: number
  currentRunId?: string
}

export function RunMarks({ runs, start, count, currentRunId }: RunMarksProps) {
  const changes = useWorkflowChanges(runs)
  return runs
    .slice(start, start + count)
    .map((run) => (
      <RunMark
        key={run.run_id}
        run={run}
        isCurrent={run.run_id === currentRunId}
        changes={changes.get(run.run_id)}
        keepScroll={currentRunId !== undefined}
      />
    ))
}
