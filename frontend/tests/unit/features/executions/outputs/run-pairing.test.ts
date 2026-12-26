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
import type { FableBuilderV1 } from '@/api/types/fable.types'
import type { JobExecutionDetail } from '@/api/types/job.types'
import type { OutputItem } from '@/features/executions/outputs/types'
import {
  findTwin,
  parseUtc,
  plotBaseTime,
  plotShift,
  runBaseTime,
  validTimeShift,
} from '@/features/executions/outputs/run-pairing'

const builder = (times: Record<string, string>) =>
  ({
    blocks: Object.fromEntries(
      Object.entries(times).map(([id, base_time]) => [
        id,
        { configuration_values: { base_time }, input_ids: {} },
      ]),
    ),
  }) as unknown as FableBuilderV1

const plot = (step: string, available = true) => ({
  mime_type: 'image/png',
  original_block: 'mapPlot',
  is_available: available,
  dimension_kvs: [
    ['param', '167'],
    ['step', step],
  ],
})

const run = (over: Record<string, unknown> = {}) =>
  ({
    run_id: 'run-b',
    attempt_count: 1,
    status: 'completed',
    lost_task_ids: {},
    outputs: { b0: plot('0'), b24: plot('24'), b48: plot('48', false) },
    ...over,
  }) as unknown as JobExecutionDetail

const item = (step: string, over: Partial<OutputItem> = {}): OutputItem => ({
  jobId: 'run-a',
  taskId: `a${step}`,
  mimeType: 'image/png',
  originalBlock: 'mapPlot',
  blockName: 'Map Plot',
  isAvailable: true,
  dims: [
    ['param', '167'],
    ['step', step],
  ],
  ...over,
})

describe('runBaseTime', () => {
  const at = Date.UTC(2026, 11, 18)

  it('prefers the value the run used over the workflow text', () => {
    expect(
      runBaseTime(
        { resolution: { source: { base_time: '2026-12-18T00:00:00+00:00' } } },
        builder({ source: '${submitDatetime | floor_day}' }),
      ),
    ).toBe(at)
  })

  it('reads a literal from the workflow and takes a missing offset as UTC', () => {
    expect(
      runBaseTime(
        { resolution: null },
        builder({ source: '2026-12-18T00:00:00' }),
      ),
    ).toBe(at)
  })

  it('knows no base time when sources differ or the text is no time', () => {
    expect(
      runBaseTime(
        { resolution: null },
        builder({ a: '2026-12-18T00:00', b: '2026-12-17T00:00' }),
      ),
    ).toBeNull()
    expect(
      runBaseTime({ resolution: null }, builder({ a: '${baseTime}' })),
    ).toBeNull()
  })
})

describe('plotBaseTime', () => {
  const at = (day: number) => Date.UTC(2026, 11, day)
  const twoSources = {
    blocks: {
      a: { configuration_values: {}, input_ids: {} },
      b: { configuration_values: {}, input_ids: {} },
      filter: { configuration_values: {}, input_ids: { dataset: 'a' } },
      plotA: { configuration_values: {}, input_ids: { dataset: 'filter' } },
      plotB: { configuration_values: {}, input_ids: { dataset: 'b' } },
      both: { configuration_values: {}, input_ids: { x: 'a', y: 'b' } },
    },
  } as unknown as FableBuilderV1
  const used = (a: number, b: number) => ({
    resolution: {
      a: { base_time: new Date(at(a)).toISOString() },
      b: { base_time: new Date(at(b)).toISOString() },
    },
  })

  it('follows the connections back to the source', () => {
    const detail = used(23, 22)
    expect(runBaseTime(detail, twoSources)).toBeNull()
    expect(plotBaseTime(detail, twoSources, 'plotA')).toBe(at(23))
    expect(plotBaseTime(detail, twoSources, 'plotB')).toBe(at(22))
    expect(plotBaseTime(detail, twoSources, 'both')).toBeNull()
  })

  it('takes the base time of the run when the workflow is not known', () => {
    expect(plotBaseTime(used(23, 23), undefined, 'plotA')).toBe(at(23))
    expect(plotBaseTime(used(23, 22), undefined, 'plotA')).toBeNull()
  })

  it('tells the hours between two runs for each plot', () => {
    const shiftOf = plotShift(
      { detail: used(23, 22), builder: twoSources },
      { detail: used(22, 20), builder: twoSources },
    )
    expect(shiftOf({ originalBlock: 'plotA' })).toBe(24)
    expect(shiftOf({ originalBlock: 'plotB' })).toBe(48)
    expect(shiftOf({ originalBlock: 'both' })).toBeNull()
  })
})

describe('parseUtc', () => {
  it('reads the backend spellings of one instant alike', () => {
    const at = Date.UTC(2026, 11, 18, 6, 0, 0, 123)
    expect(parseUtc('2026-12-18 06:00:00.123456+00:00')).toBe(at)
    expect(parseUtc('2026-12-18T06:00:00.123')).toBe(at)
  })
})

describe('findTwin', () => {
  it('pairs by block and coordinates across runs', () => {
    expect(findTwin(item('24'), run())).toMatchObject({ taskId: 'b24' })
  })

  it('shifts the step to reach the same valid time', () => {
    const shift = 24
    expect(validTimeShift(Date.UTC(2026, 11, 19), Date.UTC(2026, 11, 18))).toBe(
      shift,
    )
    expect(findTwin(item('0'), run(), shift)).toMatchObject({ taskId: 'b24' })
    expect(findTwin(item('48'), run(), shift)).toEqual({ missing: 'noMatch' })
  })

  it('does not take an unknown base time for the same one', () => {
    const base = Date.UTC(2026, 11, 19)
    expect(validTimeShift(base, base)).toBe(0)
    expect(validTimeShift(base, null)).toBeNull()
    expect(validTimeShift(null, base)).toBeNull()
  })

  it('says why a plot is missing', () => {
    expect(findTwin(item('48'), run())).toEqual({ missing: 'notProduced' })
    expect(findTwin(item('48'), run({ status: 'running' }))).toEqual({
      missing: 'pending',
    })
    expect(
      findTwin(item('48'), run({ lost_task_ids: { b48: 'gone' } })),
    ).toEqual({ missing: 'notRetained' })
    expect(findTwin(item('24', { originalBlock: 'other' }), run())).toEqual({
      missing: 'noMatch',
    })
  })

  it('pairs attempts of one run by task id', () => {
    const twin = findTwin(item('0', { jobId: 'run-b', taskId: 'b24' }), run())
    expect(twin).toMatchObject({ taskId: 'b24' })
  })

  it('pairs plots without coordinates only when the block has one', () => {
    const bare = item('0', { dims: undefined })
    expect(findTwin(bare, run())).toEqual({ missing: 'noMatch' })
    expect(findTwin(bare, run({ outputs: { only: plot('0') } }))).toMatchObject(
      { taskId: 'only' },
    )
  })
})

describe('findTwin by parameter', () => {
  const bare = (step: string) => ({
    ...plot(step),
    dimension_kvs: [['step', step]],
  })
  const shows = (param: string) =>
    ({
      blocks: { mapPlot: { configuration_values: { param }, input_ids: {} } },
    }) as unknown as FableBuilderV1
  const other = run({ outputs: { b0: bare('0') } })
  const own = (params?: Array<string>) =>
    item('0', { dims: [['step', '0']], params })

  it('refuses a plot of another parameter', () => {
    expect(findTwin(own(['167']), other, 0, shows('151'))).toEqual({
      missing: 'otherParam',
    })
    expect(findTwin(own(['167']), other, 0, shows('167'))).toMatchObject({
      taskId: 'b0',
    })
  })

  it('matches by step alone when a workflow does not tell', () => {
    expect(findTwin(own(['167']), other)).toMatchObject({ taskId: 'b0' })
    expect(findTwin(own(['167']), other, 0, shows('${what}'))).toMatchObject({
      taskId: 'b0',
    })
    expect(findTwin(own(), other, 0, shows('151'))).toMatchObject({
      taskId: 'b0',
    })
  })

  it('finds the parameter among plots that are split by it', () => {
    const split = run({ outputs: { b0: plot('0') } })
    expect(findTwin(own(['167']), split, 0, shows('151,167'))).toMatchObject({
      taskId: 'b0',
    })
    expect(findTwin(item('0'), other, 0, shows('167'))).toMatchObject({
      taskId: 'b0',
    })
  })

  it('prefers the value the run used', () => {
    const used = run({
      outputs: { b0: bare('0') },
      resolution: { mapPlot: { param: '151' } },
    })
    expect(findTwin(own(['167']), used, 0, shows('${what}'))).toEqual({
      missing: 'otherParam',
    })
  })
})
