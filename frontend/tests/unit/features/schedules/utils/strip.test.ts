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
  STRIP_SIZE,
  stepToCompleted,
  stripStart,
} from '@/features/schedules/utils/strip'

describe('stripStart', () => {
  it('centres the run and stops at both ends', () => {
    expect(stripStart(50, 25)).toBe(18)
    expect(stripStart(50, 2)).toBe(0)
    expect(stripStart(50, 49)).toBe(50 - STRIP_SIZE)
    expect(stripStart(3, 1)).toBe(0)
  })

  it('stays in place while the run is in view', () => {
    expect(stripStart(50, 18, { held: 18 })).toBe(18)
    expect(stripStart(50, 31, { held: 18 })).toBe(18)
  })

  it('follows a step over the edge by one, and centres a far run', () => {
    expect(stripStart(50, 32, { held: 18 })).toBe(19)
    expect(stripStart(50, 17, { held: 18 })).toBe(17)
    expect(stripStart(50, 40, { held: 18 })).toBe(33)
  })
})

describe('stepToCompleted', () => {
  const runs = (
    ['completed', 'failed', 'completed', 'completed'] as Array<JobStatus>
  ).map((status, id) => ({ id, status }))

  it('skips the own run and those that did not complete', () => {
    expect(stepToCompleted(runs, 3, 2, -1)?.id).toBe(0)
    expect(stepToCompleted(runs, 0, 2, 1)?.id).toBe(3)
    expect(stepToCompleted(runs, 0, 2, -1)).toBeUndefined()
  })
})
