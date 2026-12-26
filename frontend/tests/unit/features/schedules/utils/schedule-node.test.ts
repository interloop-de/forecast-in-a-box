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
import type { Edge, Node } from '@xyflow/react'
import {
  layoutSourcesFirst,
  scheduleInFront,
} from '@/features/schedules/utils/schedule-node'
import { layoutNodes } from '@/features/fable-builder/utils/layout-blocks'

function graphOf(ids: Array<string>, links: Array<string>) {
  const targets = links.map((link) => link.split('-')[1])
  const nodes: Array<Node> = ids.map((id) => ({
    id,
    type: targets.includes(id) ? 'productBlock' : 'sourceBlock',
    position: { x: 0, y: 0 },
    data: {},
  }))
  const edges: Array<Edge> = links.map((id) => {
    const [source, target] = id.split('-')
    return { id, source, target }
  })
  return { nodes, edges }
}

const layout =
  (direction: 'LR' | 'TB') => (nodes: Array<Node>, edges: Array<Edge>) =>
    layoutNodes(nodes, edges, { direction, nodeWidth: 200, nodeHeight: 130 })

/** Lays out a graph given as "from-to" pairs, with a schedule in front. */
function layOut(
  ids: Array<string>,
  links: Array<string>,
  direction: 'LR' | 'TB' = 'LR',
) {
  const { nodes, edges } = graphOf(ids, links)
  const blocks = layoutSourcesFirst(nodes, edges, layout(direction), direction)
  const front = scheduleInFront(blocks, {
    direction,
    levelOf: ({ position }) => (direction === 'LR' ? position.y : position.x),
  })!
  return {
    blocks,
    lines: front.lines,
    schedule: front.node.position,
    at: (id: string) => blocks.find((n) => n.id === id)!.position,
  }
}

describe('schedule in front of a workflow graph', () => {
  it('is level with the only source', () => {
    const { at, lines, schedule } = layOut(
      ['a', 'grib', 'plot'],
      ['a-grib', 'a-plot'],
    )
    expect(lines.map((e) => e.target)).toEqual(['a'])
    expect(schedule.y + 16).toBe(at('a').y)
    expect(schedule.x + 160).toBeLessThan(at('a').x)
  })

  it.each(['LR', 'TB'] as const)(
    'sits midway between several sources, which share a line (%s)',
    (direction) => {
      const { at, lines, schedule } = layOut(
        ['a', 'b', 'x', 'y'],
        ['a-x', 'b-y'],
        direction,
      )
      expect(lines.map((e) => e.target)).toEqual(['a', 'b'])
      expect(new Set(lines.map((e) => e.data?.bus)).size).toBe(1)
      if (direction === 'LR') {
        expect(schedule.y + 16).toBe((at('a').y + at('b').y) / 2)
      } else {
        expect(schedule.x + 80).toBe((at('a').x + at('b').x) / 2)
        expect(schedule.y + 32).toBeLessThan(at('a').y)
      }
    },
  )

  it('keeps every source in the first column, also one used late', () => {
    // `late` joins the chain at its end.
    const { at, blocks, lines } = layOut(
      ['a', 's1', 's2', 'join', 'late', 'plot'],
      ['a-s1', 's1-s2', 's2-join', 'late-join', 'join-plot'],
    )
    expect(lines.map((e) => e.target)).toEqual(['a', 'late'])
    expect(at('late').x).toBe(at('a').x)
    for (const { position } of blocks) {
      expect(position.x).toBeGreaterThan(lines[0].data?.bus as number)
    }
  })

  it('keeps a loose block beside the sources and draws it no line', () => {
    const { nodes, edges } = graphOf(
      ['a', 's1', 'join', 'late', 'loose'],
      ['a-s1', 's1-join', 'late-join'],
    )
    nodes[4].type = 'transformBlock'
    const blocks = layoutSourcesFirst(nodes, edges, layout('LR'), 'LR')
    const x = (id: string) => blocks.find((n) => n.id === id)!.position.x
    expect(x('loose')).toBe(x('a'))
    expect(x('late')).toBe(x('a'))
    const front = scheduleInFront(blocks, { direction: 'LR', levelOf: () => 0 })
    expect(front?.lines.map((e) => e.target)).toEqual(['a', 'late'])
  })

  it('leaves the blocks where they are without a schedule', () => {
    const ids = ['a', 'b', 'grib', 'plot', 'msl']
    const links = ['a-grib', 'a-plot', 'b-msl']
    const { at } = layOut(ids, links)
    const { nodes, edges } = graphOf(ids, links)
    for (const { id, position } of layout('LR')(nodes, edges)) {
      expect(at(id)).toEqual(position)
    }
  })

  it('is absent without a source', () => {
    expect(
      scheduleInFront([], { direction: 'LR', levelOf: () => 0 }),
    ).toBeNull()
  })
})
