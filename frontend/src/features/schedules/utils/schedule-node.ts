/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The schedule in front of a workflow graph, with a line to every source block. */

import type { Edge, Node } from '@xyflow/react'

export const SCHEDULE_NODE_ID = '__schedule__'
/** Input of a source block that only the schedule connects to. */
export const SCHEDULE_HANDLE_ID = '__schedule__'

type Direction = 'LR' | 'TB'

interface Size {
  width: number
  height: number
}

const NODE_SIZE: Size = { width: 160, height: 32 }
/** Between the schedule and the part of its line that all sources share. */
const BUS_GAP_PX = 24
/** Keeps all blocks without an input in the first rank. */
const FIRST_RANK_WEIGHT = 1000

const isSource = (node: Node) => node.type === 'sourceBlock'

function linesTo(sources: ReadonlyArray<Node>, data: Edge['data']) {
  return sources.map((node): Edge => ({
    id: `${SCHEDULE_NODE_ID}-${node.id}`,
    type: 'schedule',
    source: SCHEDULE_NODE_ID,
    target: node.id,
    targetHandle: SCHEDULE_HANDLE_ID,
    selectable: false,
    data,
  }))
}

/**
 * Lays out the blocks of a scheduled workflow. Blocks without an input all move
 * to the first rank when one is further down: there, none is in the way of the line.
 */
export function layoutSourcesFirst<TNode extends Node>(
  blocks: ReadonlyArray<TNode>,
  links: ReadonlyArray<Edge>,
  layout: (nodes: Array<Node>, edges: Array<Edge>) => Array<Node>,
  direction: Direction,
): Array<TNode> {
  const rankOf = ({ position }: Node) =>
    direction === 'LR' ? position.x : position.y
  let laid = layout([...blocks], [...links])
  const fed = new Set(links.map(({ target }) => target))
  const first = laid.filter(({ id }) => !fed.has(id))
  const lastFirst = Math.max(...first.map(rankOf))
  if (laid.some((node) => fed.has(node.id) && rankOf(node) <= lastFirst)) {
    const schedule = {
      id: SCHEDULE_NODE_ID,
      position: { x: 0, y: 0 },
      data: {},
    }
    const lines = linesTo(first, { weight: FIRST_RANK_WEIGHT })
    laid = layout([...blocks, schedule], [...links, ...lines])
  }
  const positions = new Map(laid.map(({ id, position }) => [id, position]))
  return blocks.map((block) => ({
    ...block,
    position: positions.get(block.id) ?? block.position,
  }))
}

interface FrontOptions {
  direction: Direction
  /** Where the line meets a source, across the direction of the graph. */
  levelOf: (source: Node) => number
  /** Measured size of the schedule. */
  size?: Size
}

/** The schedule in front of laid-out blocks; null without a source block. */
export function scheduleInFront(
  blocks: ReadonlyArray<Node>,
  { direction, levelOf, size = NODE_SIZE }: FrontOptions,
): { node: Node; lines: Array<Edge> } | null {
  const sources = blocks.filter(isSource)
  if (sources.length === 0) return null
  const isHorizontal = direction === 'LR'
  const levels = sources.map(levelOf)
  // Level with a single source, midway between several.
  const level = (Math.min(...levels) + Math.max(...levels)) / 2
  const bus =
    Math.min(
      ...sources.map(({ position }) =>
        isHorizontal ? position.x : position.y,
      ),
    ) - BUS_GAP_PX
  return {
    node: {
      id: SCHEDULE_NODE_ID,
      type: 'schedule',
      position: isHorizontal
        ? { x: bus - BUS_GAP_PX - size.width, y: level - size.height / 2 }
        : { x: level - size.width / 2, y: bus - BUS_GAP_PX - size.height },
      data: { direction },
      draggable: false,
      selectable: false,
      deletable: false,
      connectable: false,
    },
    lines: linesTo(sources, { bus }),
  }
}
