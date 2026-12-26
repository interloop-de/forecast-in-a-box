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
import type { JobExecutionDetail } from '@/api/types/job.types'
import { mapComparison } from '@/features/visualise/compare-runs'

const run = (
  runId: string,
  outputs: Record<string, string>,
  lost: Array<string> = [],
) => ({
  runId,
  name: 'Daily',
  detail: {
    created_at: '2026-09-06T10:00:00+00:00',
    outputs: Object.fromEntries(
      Object.entries(outputs).map(([task, block]) => [
        task,
        {
          mime_type: 'text/plain',
          url_dataformat: 'gribdir',
          original_block: block,
          is_available: true,
        },
      ]),
    ),
    lost_task_ids: Object.fromEntries(lost.map((task) => [task, 'gone'])),
  } as unknown as JobExecutionDetail,
})

describe('mapComparison', () => {
  it('keeps the sides and pairs the same output block', () => {
    expect(
      mapComparison(
        run('later', { t1: 'grib' }),
        run('earlier', { s1: 'other', s2: 'grib' }),
      ),
    ).toEqual({ a: 'run:later~t1', b: 'run:earlier~s2' })
  })

  it('falls back to another block when the outputs differ', () => {
    expect(
      mapComparison(run('x', { t1: 'grib' }), run('y', { s1: 'other' })),
    ).toEqual({ a: 'run:x~t1', b: 'run:y~s1' })
  })

  it('has nothing to open when a side lost its output or is unknown', () => {
    const kept = run('x', { t1: 'grib' })
    expect(mapComparison(kept, run('y', { s1: 'grib' }, ['s1']))).toBeNull()
    const unwritten = run('y', { s1: 'grib' })
    unwritten.detail.outputs!.s1.is_available = false
    expect(mapComparison(kept, unwritten)).toBeNull()
    expect(
      mapComparison(kept, { runId: 'y', name: undefined, detail: undefined }),
    ).toBeNull()
  })
})
