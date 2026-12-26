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
import type { OutputItem } from '@/features/executions/outputs/types'
import {
  atStep,
  followA,
  followB,
  inBlock,
} from '@/features/executions/outputs/plot-pair'

const plot = (run: string, param: string, step: number): OutputItem => ({
  jobId: run,
  taskId: `${run}-${param}-${step}`,
  mimeType: 'image/png',
  originalBlock: param,
  blockName: 'Map Plot',
  dims: [['step', String(step)]],
  isAvailable: true,
})
const run = (name: string) =>
  ['2t', 'msl'].flatMap((param) =>
    [0, 6, 12, 18].map((step) => plot(name, param, step)),
  )
const plots = { a: run('a'), b: run('b') }
const twinAt = (item: OutputItem, shift: number) =>
  plots.b.find(
    (other) =>
      other.originalBlock === item.originalBlock &&
      Number(other.dims?.[0][1]) === Number(item.dims?.[0][1]) + shift,
  ) ?? null

describe('two plots whose steps are linked', () => {
  const pair = { a: plot('a', '2t', 0), b: plot('b', '2t', 6) }

  it('stay as far apart as they are', () => {
    expect(followA(pair, plot('a', '2t', 12), plots, twinAt)?.taskId).toBe(
      'b-2t-18',
    )
    expect(followB(pair, plot('b', '2t', 12), plots, twinAt)?.taskId).toBe(
      'a-2t-6',
    )
  })

  it('do not follow where the other side has nothing', () => {
    expect(followA(pair, plot('a', '2t', 18), plots, twinAt)).toBeNull()
    expect(followB(pair, plot('b', '2t', 0), plots, twinAt)).toBeNull()
  })

  it('change to another plot together', () => {
    expect(followA(pair, plot('a', 'msl', 0), plots, twinAt)?.taskId).toBe(
      'b-msl-6',
    )
  })

  it('keep two different plots while only the step changes', () => {
    const mixed = { a: plot('a', '2t', 0), b: plot('b', 'msl', 0) }
    expect(followA(mixed, plot('a', '2t', 6), plots, twinAt)?.taskId).toBe(
      'b-msl-6',
    )
    expect(followB(mixed, plot('b', 'msl', 12), plots, twinAt)?.taskId).toBe(
      'a-2t-12',
    )
  })
})

describe('the plot of one side', () => {
  it('keeps its step in another block', () => {
    expect(inBlock(plots.a, plot('a', '2t', 12), 'msl')?.taskId).toBe(
      'a-msl-12',
    )
    expect(inBlock(plots.a, plot('a', '2t', 99), 'msl')?.taskId).toBe('a-msl-0')
  })

  it('is found by its step', () => {
    expect(atStep(plots.a, plots.a[0], 18)?.taskId).toBe('a-2t-18')
    expect(atStep(plots.a, plots.a[0], 24)).toBeNull()
  })
})
