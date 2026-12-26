/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** group-runs Unit Tests — date and tag grouping, and folding by schedule. */

import { describe, expect, it } from 'vitest'
import type { ForecastRunViewModel } from '@/features/journal/types'
import {
  foldSchedules,
  groupRuns,
} from '@/features/journal/grouping/group-runs'

function run(overrides: Partial<ForecastRunViewModel>): ForecastRunViewModel {
  return {
    runId: 'r',
    attemptCount: 1,
    displayName: 'Run',
    displayDescription: null,
    status: 'completed',
    progress: 100,
    createdAt: '2026-05-16T10:00:00',
    modelLabel: 'AIFS',
    outputCount: 1,
    lostOutputCount: 0,
    errorMessage: null,
    outputKinds: [],
    tags: [],
    blueprintId: 'bp',
    blueprintVersion: 1,
    fromPreset: false,
    scheduleName: null,
    scheduleId: null,
    scheduleCron: null,
    trigger: null,
    hasComparableOutput: null,
    hasPlotOutput: null,
    isBookmarked: false,
    ...overrides,
  }
}

describe('groupRuns', () => {
  it('none → a single group of all runs', () => {
    const runs = [run({ runId: 'a' }), run({ runId: 'b' })]
    expect(groupRuns(runs, 'none')).toEqual([{ id: 'all', runs }])
  })

  it('none → empty when there are no runs', () => {
    expect(groupRuns([], 'none')).toEqual([])
  })

  it('tag → multi-membership with an untagged bucket', () => {
    const groups = groupRuns(
      [
        run({ runId: 'a', tags: ['eu', 'prod'] }),
        run({ runId: 'b', tags: ['eu'] }),
        run({ runId: 'c', tags: [] }),
      ],
      'tag',
    )
    const sizeById = Object.fromEntries(
      groups.map((g) => [g.id, g.runs.length]),
    )
    expect(sizeById.eu).toBe(2)
    expect(sizeById.prod).toBe(1)
    expect(sizeById.__untagged__).toBe(1)
  })

  it('date → buckets runs by age, in fixed order', () => {
    const now = new Date('2026-05-16T12:00:00')
    const groups = groupRuns(
      [
        run({ runId: 'old', createdAt: '2026-05-01T10:00:00' }),
        run({ runId: 'today', createdAt: '2026-05-16T08:00:00' }),
        run({ runId: 'yest', createdAt: '2026-05-15T08:00:00' }),
      ],
      'date',
      now,
    )
    expect(groups.map((g) => g.id)).toEqual(['today', 'yesterday', 'older'])
  })
})

describe('foldSchedules', () => {
  const fold = (runs: Array<ForecastRunViewModel>) =>
    foldSchedules(runs, (r) => r.scheduleId).map((entry) => [
      entry.scheduleId,
      entry.runs.map((r) => r.runId),
    ])

  it('puts a schedule at the place of its newest run', () => {
    expect(
      fold([
        run({ runId: 'a' }),
        run({ runId: 'b', scheduleId: 's1' }),
        run({ runId: 'c' }),
        run({ runId: 'd', scheduleId: 's1' }),
      ]),
    ).toEqual([
      [null, ['a']],
      ['s1', ['b', 'd']],
      [null, ['c']],
    ])
  })

  it('keeps schedules of the same name apart', () => {
    expect(
      fold([
        run({ runId: 'a', scheduleId: 's1', scheduleName: 'Daily' }),
        run({ runId: 'b', scheduleId: 's2', scheduleName: 'Daily' }),
      ]),
    ).toEqual([
      ['s1', ['a']],
      ['s2', ['b']],
    ])
  })
})
