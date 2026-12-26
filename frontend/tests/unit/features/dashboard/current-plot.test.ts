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
import type { OutputItem } from '@/features/executions/outputs/types'
import { currentPlot } from '@/features/dashboard/utils/current-plot'

const plot = (step: string, block = 'a'): OutputItem => ({
  jobId: 'run',
  taskId: `${block}${step}`,
  mimeType: 'image/png',
  originalBlock: block,
  blockName: block,
  isAvailable: true,
  dims: [['step', step]],
})
const base = Date.UTC(2026, 11, 22)
const hour = 3_600_000

describe('currentPlot', () => {
  it('takes the step whose valid time is closest to now', () => {
    const plots = [plot('0'), plot('24'), plot('12')]
    expect(currentPlot(plots, () => base, base + 14 * hour)?.taskId).toBe('a12')
    expect(currentPlot(plots, () => base, base + 99 * hour)?.taskId).toBe('a24')
  })

  it('takes the first plot when the base time is unknown', () => {
    const plots = [plot('12', 'b'), plot('24'), plot('6')]
    expect(currentPlot(plots, () => null, base)?.taskId).toBe('a6')
    expect(currentPlot([], () => base, base)).toBeNull()
  })

  it('takes the block that comes first in the workflow', () => {
    const builder = { blocks: { b: {}, a: {} } } as unknown as FableBuilderV1
    const plots = [plot('12'), plot('12', 'b'), plot('6', 'b')]
    expect(
      currentPlot(plots, () => base, base + 12 * hour, builder)?.taskId,
    ).toBe('b12')
  })
})
