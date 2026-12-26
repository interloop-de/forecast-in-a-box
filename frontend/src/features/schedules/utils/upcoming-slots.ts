/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The next slots of a schedule, by the rules of the backend scheduler. */

import { parseUtc } from '@/features/executions/outputs/run-pairing'

const MINUTE_MS = 60_000
const DAY_MS = 86_400_000
/** Runs shown ahead of time. */
const UPCOMING = 3
/** Days searched for a match; covers a yearly schedule. */
const MAX_DAYS = 731

/** Values a cron field allows; null for a form the backend refuses. */
function fieldValues(
  field: string,
  min: number,
  max: number,
): Array<number> | null {
  const all = Array.from({ length: max - min + 1 }, (_, i) => min + i)
  if (field === '*') return all
  const [, step] = /^\*\/(\d+)$/.exec(field) ?? []
  if (step) {
    return Number(step) > 0
      ? all.filter((_, i) => i % Number(step) === 0)
      : null
  }
  if (!/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(field)) return null
  const ranges = field.split(',').map((part) => part.split('-').map(Number))
  return all.filter((value) =>
    ranges.some(
      (range) => value >= range[0] && value <= (range[1] ?? range[0]),
    ),
  )
}

/** Up to `count` slots after a time, in epoch ms; cron times are UTC. */
export function slotsAfter(
  cronExpr: string,
  after: number,
  count: number,
): Array<number> {
  const fields = cronExpr.trim().split(/\s+/)
  if (fields.length !== 5) return []
  const minutes = fieldValues(fields[0], 0, 59)
  const hours = fieldValues(fields[1], 0, 23)
  const days = fieldValues(fields[2], 1, 31)
  const months = fieldValues(fields[3], 1, 12)
  const weekdays = fieldValues(fields[4], 0, 7)
  if (!minutes || !hours || !days || !months || !weekdays) return []

  const slots: Array<number> = []
  const firstDay = Math.floor(after / DAY_MS) * DAY_MS
  for (let i = 0; i < MAX_DAYS && slots.length < count; i++) {
    const day = firstDay + i * DAY_MS
    const date = new Date(day)
    if (
      !months.includes(date.getUTCMonth() + 1) ||
      !days.includes(date.getUTCDate()) ||
      // The backend counts weekdays from Monday = 0.
      !weekdays.includes((date.getUTCDay() + 6) % 7)
    ) {
      continue
    }
    for (const hour of hours) {
      for (const minute of minutes) {
        const slot = day + (hour * 60 + minute) * MINUTE_MS
        if (slot > after && slots.length < count) slots.push(slot)
      }
    }
  }
  return slots
}

/** The slot the backend names, and those after it while both agree on it. */
export function upcomingSlots(
  cronExpr: string,
  nextRun: string | null | undefined,
  count = UPCOMING,
): Array<number> {
  if (!nextRun) return []
  const first = parseUtc(nextRun)
  if (!Number.isFinite(first)) return []
  const slots = slotsAfter(cronExpr, first - MINUTE_MS, count)
  return slots[0] === first ? slots : [first]
}
