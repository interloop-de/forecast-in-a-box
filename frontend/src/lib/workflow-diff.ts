/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** What differs between two workflows. */

import { hashKey } from '@tanstack/react-query'
import type { BlockInstanceId, FableBuilderV1 } from '@/api/types/fable.types'
import { isDefaultEnvironment } from '@/api/types/job.types'

export type WorkflowDifference =
  | { kind: 'added' | 'removed' | 'connection'; blockId: BlockInstanceId }
  | {
      kind: 'option'
      blockId: BlockInstanceId
      key: string
      from: string
      to: string
    }
  | { kind: 'variable'; key: string; from: string; to: string }
  | { kind: 'environment' }

export function diffWorkflows(
  before: FableBuilderV1,
  after: FableBuilderV1,
): Array<WorkflowDifference> {
  const found: Array<WorkflowDifference> = []
  for (const blockId of keysOf(before.blocks, after.blocks)) {
    if (!(blockId in before.blocks)) {
      found.push({ kind: 'added', blockId })
      continue
    }
    if (!(blockId in after.blocks)) {
      found.push({ kind: 'removed', blockId })
      continue
    }
    const [was, is] = [before.blocks[blockId], after.blocks[blockId]]
    if (hashKey([was.factory_id]) !== hashKey([is.factory_id])) {
      found.push({ kind: 'removed', blockId }, { kind: 'added', blockId })
      continue
    }
    for (const change of diffValues(
      was.configuration_values,
      is.configuration_values,
    )) {
      found.push({ kind: 'option', blockId, ...change })
    }
    if (diffValues(was.input_ids, is.input_ids).length > 0) {
      found.push({ kind: 'connection', blockId })
    }
  }
  for (const change of diffValues(before.local_glyphs, after.local_glyphs)) {
    found.push({ kind: 'variable', ...change })
  }
  if (environmentKey(before) !== environmentKey(after)) {
    found.push({ kind: 'environment' })
  }
  return found
}

function keysOf(a: object, b: object): Array<string> {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
}

/** An absent value equals an empty one. */
function diffValues(
  before: Record<string, string> = {},
  after: Record<string, string> = {},
): Array<{ key: string; from: string; to: string }> {
  return keysOf(before, after)
    .map((key) => ({
      key,
      from: key in before ? before[key] : '',
      to: key in after ? after[key] : '',
    }))
    .filter(({ from, to }) => from !== to)
}

/** Equal for two environments with the same settings. */
function environmentKey({ environment }: FableBuilderV1): string {
  return hashKey([
    environment && !isDefaultEnvironment(environment) ? environment : null,
  ])
}
