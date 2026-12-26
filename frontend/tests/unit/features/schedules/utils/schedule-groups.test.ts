/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { mockSchedule } from '@tests/utils/schedule-mocks'
import { describe, expect, it } from 'vitest'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import { ScheduleDefinitionResponseSchema } from '@/api/types/schedule.types'
import {
  findGroup,
  groupSchedules,
} from '@/features/schedules/utils/schedule-groups'
import { withReplacesTag } from '@/lib/system-tags'

const schedule = (id: string, over = {}): ScheduleDefinitionResponse =>
  ScheduleDefinitionResponseSchema.parse(mockSchedule(id, `bp-${id}`, over))

const ids = (groups: ReturnType<typeof groupSchedules>) =>
  groups.map(({ current, earlier }) => [
    current.experiment_id,
    ...earlier.map((s) => s.experiment_id),
  ])

describe('groupSchedules', () => {
  it('chains schedules that took over from each other', () => {
    const groups = groupSchedules([
      schedule('a', { enabled: false }),
      schedule('b', { enabled: false, tags: withReplacesTag([], 'a') }),
      schedule('c', {
        tags: withReplacesTag([], 'b'),
        created_at: '2026-12-03T00:00:00+00:00',
      }),
      schedule('other'),
    ])
    expect(ids(groups)).toEqual([['c', 'b', 'a'], ['other']])
    expect(findGroup(groups, 'a')).toBe(groups[0])
    expect(findGroup(groups, null)).toBeUndefined()
  })

  it('keeps a replaced schedule visible while it still runs', () => {
    const groups = groupSchedules([
      schedule('a'),
      schedule('b', { tags: withReplacesTag([], 'a') }),
    ])
    expect(ids(groups)).toHaveLength(2)
  })

  it('ends with schedules that name each other', () => {
    const off = (id: string, previous: string) =>
      schedule(id, { enabled: false, tags: withReplacesTag([], previous) })
    const groups = groupSchedules([
      schedule('c', { tags: withReplacesTag([], 'a') }),
      off('a', 'b'),
      off('b', 'a'),
      off('self', 'self'),
    ])
    expect(ids(groups).flat().sort()).toEqual(['a', 'b', 'c', 'self'])
  })

  it('does not link schedules of different owners', () => {
    const groups = groupSchedules([
      schedule('a', { enabled: false, user: 'ada' }),
      schedule('b', { user: 'grace', tags: withReplacesTag([], 'a') }),
    ])
    expect(ids(groups)).toEqual([['a'], ['b']])
  })

  it('gives an earlier schedule to the newest of two successors', () => {
    const groups = groupSchedules([
      schedule('a', { enabled: false }),
      schedule('b', { tags: withReplacesTag([], 'a') }),
      schedule('c', {
        tags: withReplacesTag([], 'a'),
        created_at: '2026-12-03T00:00:00+00:00',
      }),
    ])
    expect(ids(groups)).toEqual([['c', 'a'], ['b']])
  })

  it('stands without a predecessor that was deleted', () => {
    const groups = groupSchedules([
      schedule('b', { tags: withReplacesTag([], 'gone') }),
    ])
    expect(ids(groups)).toEqual([['b']])
  })
})
