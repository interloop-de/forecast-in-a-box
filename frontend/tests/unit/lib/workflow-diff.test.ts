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
import { createDefaultEnvironment } from '@/api/types/job.types'
import { diffWorkflows } from '@/lib/workflow-diff'

const plugin = { store: 'store', local: 'single' }

const workflow = (over: Partial<FableBuilderV1> = {}): FableBuilderV1 => ({
  blocks: {
    source: {
      factory_id: { plugin, factory: 'source' },
      configuration_values: { lead_time: '48', number: '' },
      input_ids: {},
    },
    plot: {
      factory_id: { plugin, factory: 'plot' },
      configuration_values: { param: '151' },
      input_ids: { dataset: 'source' },
    },
  },
  environment: null,
  local_glyphs: { area: 'europe' },
  ...over,
})

describe('diffWorkflows', () => {
  it('finds nothing in a copy, whatever the order and the empty values', () => {
    const { source, plot } = workflow().blocks
    const copy = workflow({
      blocks: {
        plot,
        source: {
          ...source,
          factory_id: { factory: 'source', plugin },
          configuration_values: { lead_time: '48' },
        },
      },
      environment: createDefaultEnvironment(),
    })
    expect(diffWorkflows(workflow(), copy)).toEqual([])
  })

  it('names changed values, connections and variables', () => {
    const { source, plot } = workflow().blocks
    const after = workflow({
      blocks: {
        source,
        plot: {
          ...plot,
          configuration_values: { param: '167' },
          input_ids: { dataset: 'other' },
        },
      },
      local_glyphs: { area: 'africa' },
      environment: { ...createDefaultEnvironment(), hosts: 2 },
    })
    expect(diffWorkflows(workflow(), after)).toEqual([
      { kind: 'option', blockId: 'plot', key: 'param', from: '151', to: '167' },
      { kind: 'connection', blockId: 'plot' },
      { kind: 'variable', key: 'area', from: 'europe', to: 'africa' },
      { kind: 'environment' },
    ])
  })

  it('names added, removed and exchanged blocks', () => {
    const { source, plot } = workflow().blocks
    const after = workflow({
      blocks: {
        source: { ...source, factory_id: { plugin, factory: 'mars' } },
        sink: plot,
      },
    })
    expect(diffWorkflows(workflow(), after)).toEqual([
      { kind: 'removed', blockId: 'source' },
      { kind: 'added', blockId: 'source' },
      { kind: 'removed', blockId: 'plot' },
      { kind: 'added', blockId: 'sink' },
    ])
  })
})
