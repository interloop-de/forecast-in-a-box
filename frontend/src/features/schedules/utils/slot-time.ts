/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The time slot a scheduled run belongs to. */

import type { ScheduleRunResponse } from '@/api/types/schedule.types'
import { parseUtc } from '@/features/executions/outputs/run-pairing'

const SLOT_PREFIX = 'scheduled_at='

/** Slot the scheduler recorded; the creation time for a run without one. */
export function slotTime(
  run: Pick<ScheduleRunResponse, 'experiment_context' | 'created_at'>,
): string {
  const context = run.experiment_context
  return context?.startsWith(SLOT_PREFIX)
    ? context.slice(SLOT_PREFIX.length)
    : run.created_at
}

/** Oldest slot first; a restart renews the creation time but not the slot. */
export function bySlot<
  TRun extends Pick<ScheduleRunResponse, 'experiment_context' | 'created_at'>,
>(runs: ReadonlyArray<TRun>): Array<TRun> {
  return [...runs].sort((a, b) => parseUtc(slotTime(a)) - parseUtc(slotTime(b)))
}
