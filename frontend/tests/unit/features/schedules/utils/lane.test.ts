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
import type { JobStatus } from '@/api/types/job.types'
import {
  daysWindow,
  defaultRange,
  hoursWindow,
  laneLayout,
  lanePosition,
  laneSlices,
  markReach,
  partAround,
  plannedMarks,
  spanWindow,
  tagShift,
} from '@/features/schedules/utils/lane'

const HOUR = 3_600_000
const at = (iso: string) => Date.parse(iso)

const run = (iso: string) => ({
  created_at: iso,
  experiment_context: `scheduled_at=${iso}`,
})

describe('lane windows', () => {
  it('ends the 24 hours with the current cell', () => {
    const { bounds } = hoursWindow(at('2026-12-24T02:31:00Z'), 'UTC')
    expect(bounds).toHaveLength(9)
    expect(bounds[0]).toBe(at('2026-12-23T03:00:00Z'))
    expect(bounds[8]).toBe(at('2026-12-24T03:00:00Z'))
  })

  it('covers whole days in the time zone, across a clock change', () => {
    const { bounds } = daysWindow(
      at('2026-10-26T12:00:00Z'),
      3,
      'Europe/Berlin',
    )
    expect(bounds.map((b) => new Date(b).toISOString())).toEqual([
      '2026-10-23T22:00:00.000Z',
      '2026-10-24T22:00:00.000Z',
      '2026-10-25T23:00:00.000Z',
      '2026-10-26T23:00:00.000Z',
    ])
  })

  it('places a time and leaves out what is outside', () => {
    const window = hoursWindow(at('2026-12-24T02:31:00Z'), 'UTC')
    expect(lanePosition(window, at('2026-12-23T15:00:00Z'))).toBe(50)
    expect(lanePosition(window, at('2026-12-24T03:00:00Z'))).toBeNull()
    expect(lanePosition(window, at('2026-12-23T02:59:00Z'))).toBeNull()
  })
})

describe('spanWindow', () => {
  const iso = (bounds: Array<number>) =>
    bounds.map((b) => new Date(b).toISOString().slice(5, 16))

  it('covers a night of runs in round cells', () => {
    const { bounds } = spanWindow(
      at('2026-12-23T22:15:00Z'),
      at('2026-12-24T07:15:00Z'),
      'UTC',
    )
    expect(iso(bounds)).toEqual([
      '12-23T22:00',
      '12-24T00:00',
      '12-24T02:00',
      '12-24T04:00',
      '12-24T06:00',
      '12-24T08:00',
    ])
  })

  it('covers months of runs in few cells', () => {
    const { bounds } = spanWindow(
      at('2026-01-05T06:00:00Z'),
      at('2026-12-24T06:00:00Z'),
      'UTC',
    )
    expect(bounds.length).toBeLessThanOrEqual(9)
    expect(bounds[0]).toBe(at('2026-01-05T00:00:00Z'))
    expect(bounds[bounds.length - 1]).toBeGreaterThan(
      at('2026-12-24T06:00:00Z'),
    )
  })

  it('starts whole days at midnight across a clock change', () => {
    const { bounds } = spanWindow(
      at('2026-10-20T12:00:00Z'),
      at('2026-10-27T12:00:00Z'),
      'Europe/Berlin',
    )
    expect(iso(bounds).slice(0, 2)).toEqual(['10-19T22:00', '10-20T22:00'])
    expect(iso(bounds).at(-1)).toBe('10-27T23:00')
  })
})

describe('laneLayout', () => {
  const every15Minutes = (from: string, count: number) =>
    Array.from({ length: count }, (_, i) =>
      run(new Date(at(from) + (i * HOUR) / 4).toISOString()),
    )
  const day = hoursWindow(at('2026-12-24T02:31:00Z'), 'UTC')
  const runs = every15Minutes('2026-12-23T03:00:00Z', 96)

  it.each([
    [960, 6, false],
    [576, 5, false],
    [480, 4, false],
    [400, 3, false],
    [300, 6, true],
  ])('at %i px: marks of %i px, bars %s', (width, markWidth, isDense) => {
    const layout = laneLayout(day, runs, width)
    expect(layout.markWidth).toBe(markWidth)
    expect(layout.cells.map((cell) => cell.runs.length)).toEqual(
      Array(8).fill(12),
    )
    expect(layout.cells.every((cell) => cell.isDense === isDense)).toBe(true)
  })

  it('folds only the crowded part', () => {
    const week = daysWindow(at('2026-12-24T12:00:00Z'), 7, 'UTC')
    const { cells } = laneLayout(
      week,
      [
        run('2026-12-20T00:00:00Z'),
        ...every15Minutes('2026-12-23T00:00:00Z', 96),
      ],
      1000,
    )
    expect(cells.map((cell) => cell.isDense)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      false,
    ])
  })

  it('keeps marks when two runs share a slot', () => {
    const [first, ...rest] = every15Minutes('2026-12-23T03:00:00Z', 12)
    const { cells } = laneLayout(day, [first, first, ...rest], 960)
    expect(cells[0].isDense).toBe(false)
  })
})

describe('laneLayout without a width', () => {
  it('keeps the usual marks', () => {
    const window = { bounds: [0, 3_600_000], cellPattern: 'HH:mm' }
    const only = { experiment_context: null, created_at: '1970-01-01T00:10:00' }
    const { cells, markWidth } = laneLayout(window, [only], 0)
    expect(markWidth).toBe(6)
    expect(cells[0].isDense).toBe(false)
  })
})

describe('laneSlices', () => {
  const HOUR_PX = 40
  const day = hoursWindow(at('2026-12-24T02:31:00Z'), 'UTC')
  const start = at('2026-12-23T03:00:00Z')
  const minute = (i: number, status: JobStatus = 'completed') => ({
    ...run(new Date(start + i * 60_000).toISOString()),
    status,
  })
  const slicesOf = (runs: Array<ReturnType<typeof minute>>) => {
    const { cells } = laneLayout(day, runs, 24 * HOUR_PX)
    expect(cells[0].isDense).toBe(true)
    return laneSlices(day, cells[0], 24 * HOUR_PX)
  }

  it('fills the cell when the runs do', () => {
    const runs = Array.from({ length: 180 }, (_, i) => minute(i))
    expect(slicesOf(runs)).toEqual([
      { status: 'completed', left: 0, width: 3 * HOUR_PX - 1 },
    ])
  })

  it('leaves a pause empty', () => {
    const runs = Array.from({ length: 180 }, (_, i) => minute(i))
    expect(slicesOf([...runs.slice(0, 60), ...runs.slice(120)])).toEqual([
      { status: 'completed', left: 0, width: HOUR_PX - 1 },
      { status: 'completed', left: 2 * HOUR_PX, width: HOUR_PX - 1 },
    ])
  })

  it('shows a failure among many runs at its time', () => {
    const runs = Array.from({ length: 180 }, (_, i) =>
      minute(i, i === 61 ? 'failed' : 'completed'),
    )
    expect(slicesOf(runs)).toEqual([
      { status: 'completed', left: 0, width: HOUR_PX - 1 },
      { status: 'failed', left: HOUR_PX, width: 3 },
      { status: 'completed', left: HOUR_PX + 4, width: 2 * HOUR_PX - 5 },
    ])
  })

  it('stays in the cell however often the status changes', () => {
    const runs = Array.from({ length: 1800 }, (_, i) =>
      minute(i / 10, i % 2 ? 'failed' : 'completed'),
    )
    expect(slicesOf(runs)).toEqual([
      { status: 'failed', left: 0, width: 3 * HOUR_PX - 1 },
    ])
  })
})

describe('defaultRange', () => {
  it.each([
    ['*/15 * * * *', 'day'],
    ['0 * * * *', 'day'],
    ['0,30 6-18 * * *', 'day'],
    ['0 */6 * * *', 'days'],
    ['0 6 * * *', 'days'],
  ])('%s starts with %s', (cron, range) => {
    expect(defaultRange([cron, '0 6 * * *'], 7)).toBe(range)
  })

  it('starts with days without a schedule', () => {
    expect(defaultRange([], 7)).toBe('days')
  })
})

describe('plannedMarks', () => {
  const window = { bounds: [0, 100 * HOUR], cellPattern: 'HH:mm' }

  it('leaves out runs beyond the window or too close to the one before', () => {
    const slots = [10, 11, 30, 120].map((hour) => hour * HOUR)
    expect(plannedMarks(window, slots, 500)).toEqual([
      { slot: 10 * HOUR, left: 10 },
      { slot: 30 * HOUR, left: 30 },
    ])
    expect(plannedMarks(window, slots, 1000)).toHaveLength(3)
  })
})

describe('markReach', () => {
  it('goes half way to the next mark, up to a limit', () => {
    expect(markReach([10, 20, 100], 6)).toEqual([
      { before: 9, after: 2 },
      { before: 2, after: 9 },
      { before: 9, after: 9 },
    ])
  })

  it('never goes over a mark that touches', () => {
    expect(markReach([10, 12], 6)[0].after).toBe(0)
  })
})

describe('partAround', () => {
  const hourly = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      run_id: `run-${i}`,
      experiment_context: null,
      created_at: new Date(Date.UTC(2026, 0, 1, i)).toISOString(),
    }))
  const startOf = (hour: number) => Date.UTC(2026, 0, 1, hour)

  it('shows a short history whole', () => {
    expect(partAround(hourly(60), ['run-3'])).toBeNull()
  })

  it('keeps the runs compared and those beside them', () => {
    const runs = hourly(500)
    expect(partAround(runs, ['run-200', 'run-190'])).toEqual({
      from: startOf(166),
      to: startOf(224),
    })
    expect(partAround(runs, ['run-499'])).toEqual({
      from: startOf(475),
      to: startOf(499),
    })
    expect(partAround(runs, ['elsewhere'])).toBeNull()
  })
})

describe('tagShift', () => {
  it('parts two letters only when they are close', () => {
    expect(tagShift([10])).toBe(0)
    expect(tagShift([10, 40])).toBe(0)
    expect(tagShift([10, 14])).toBe(8)
    expect(tagShift([14, 10])).toBe(8)
  })
})
