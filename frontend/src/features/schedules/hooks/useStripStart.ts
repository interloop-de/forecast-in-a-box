/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Keeps the timeline of a schedule in place while the run shown on it changes. */

import { useEffect, useState } from 'react'
import type { RunSeries } from '@/features/schedules/hooks/useRunSeries'
import { stripStart } from '@/features/schedules/utils/strip'

/** Last first run by schedule, kept for the next run page. */
const lastFirst = new Map<string, string>()

/** Position of the first run shown. */
export function useStripStart(series: RunSeries | null | undefined): number {
  const scheduleId = series?.schedule.experiment_id ?? ''
  const [first, setFirst] = useState<string>()
  const runs = series?.runs ?? []
  const find = (id: string | undefined) =>
    id === undefined ? -1 : runs.findIndex((run) => run.run_id === id)
  const start = stripStart(runs.length, series?.index ?? 0, {
    held: find(first ?? lastFirst.get(scheduleId)),
  })
  const next = runs.at(start)?.run_id
  if (next !== undefined && next !== first) setFirst(next)
  useEffect(() => {
    if (next !== undefined) lastFirst.set(scheduleId, next)
  }, [scheduleId, next])
  return start
}
