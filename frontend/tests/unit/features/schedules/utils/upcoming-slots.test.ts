/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { describe, expect, it } from 'vitest'
import {
  slotsAfter,
  upcomingSlots,
} from '@/features/schedules/utils/upcoming-slots'

const iso = (slots: Array<number>) =>
  slots.map((slot) => new Date(slot).toISOString().slice(0, 16))
const after = (cron: string, time: string, count = 3) =>
  iso(slotsAfter(cron, Date.parse(`${time}:00Z`), count))

describe('slotsAfter', () => {
  it('steps through minutes and into the next day', () => {
    expect(after('*/15 * * * *', '2026-12-24T23:30')).toEqual([
      '2026-12-24T23:45',
      '2026-12-25T00:00',
      '2026-12-25T00:15',
    ])
  })

  it('reads lists and ranges', () => {
    expect(after('40 5,17 * * *', '2026-12-24T05:40')).toEqual([
      '2026-12-24T17:40',
      '2026-12-25T05:40',
      '2026-12-25T17:40',
    ])
    expect(after('0 6-7 1 * *', '2026-12-24T00:00')).toEqual([
      '2027-01-01T06:00',
      '2027-01-01T07:00',
      '2027-02-01T06:00',
    ])
  })

  // calculate_next_run answers the same for these.
  it('counts weekdays as the backend does, from Monday', () => {
    expect(after('0 6 * * 0', '2026-12-24T09:00', 1)).toEqual([
      '2026-12-28T06:00',
    ])
    expect(after('0 6 * * 6', '2026-12-24T09:00', 1)).toEqual([
      '2026-12-27T06:00',
    ])
  })

  it('finds nothing for a rule that never matches or cannot be read', () => {
    expect(after('0 0 30 2 *', '2026-12-24T00:00')).toEqual([])
    expect(after('0 0 * * MON', '2026-12-24T00:00')).toEqual([])
    expect(after('0 0 * *', '2026-12-24T00:00')).toEqual([])
  })
})

describe('upcomingSlots', () => {
  it('starts with the run the backend names', () => {
    expect(
      iso(upcomingSlots('0 */6 * * *', '2026-12-24T12:00:00+00:00', 3)),
    ).toEqual(['2026-12-24T12:00', '2026-12-24T18:00', '2026-12-25T00:00'])
  })

  it('is empty without a next run', () => {
    expect(upcomingSlots('0 6 * * *', null)).toEqual([])
  })

  it('shows that run alone when the rule leads elsewhere', () => {
    expect(
      iso(upcomingSlots('0 6 * * *', '2026-12-24T12:00:00+00:00', 3)),
    ).toEqual(['2026-12-24T12:00'])
  })
})
