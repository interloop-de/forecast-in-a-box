/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Which runs of a schedule the timeline shows, and which one a step reaches. */

import type { ScheduleRunResponse } from '@/api/types/schedule.types'

/** Runs shown in the timeline. */
export const STRIP_SIZE = 14

/**
 * First run shown. Stays at `held` while `index` is in view, follows a step over
 * the edge by one, and centres `index` otherwise.
 */
export function stripStart(
  length: number,
  index: number,
  { held = -1 }: { held?: number } = {},
): number {
  const last = Math.max(0, length - STRIP_SIZE)
  const isNear = held >= 0 && index >= held - 1 && index <= held + STRIP_SIZE
  const start = isNear
    ? Math.min(Math.max(held, index - STRIP_SIZE + 1), index)
    : index - Math.floor(STRIP_SIZE / 2)
  return Math.min(Math.max(0, start), last)
}

/** The nearest completed run on one side of `from`, leaving out `own`. */
export function stepToCompleted<
  TRun extends Pick<ScheduleRunResponse, 'status'>,
>(
  runs: ReadonlyArray<TRun>,
  from: number,
  own: number,
  direction: -1 | 1,
): TRun | undefined {
  for (let i = from + direction; i >= 0 && i < runs.length; i += direction) {
    if (i !== own && runs[i].status === 'completed') return runs[i]
  }
  return undefined
}
