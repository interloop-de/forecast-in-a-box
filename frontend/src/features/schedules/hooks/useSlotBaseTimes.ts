/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The base times a workflow would use when it runs at a given time. */

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type {
  FableBuilderV1,
  FableValidationExpansion,
} from '@/api/types/fable.types'
import { expandFable } from '@/api/endpoints/fable'
import { fableKeys, useFableRetrieve } from '@/api/hooks/useFable'
import { BASE_TIME, parseUtc } from '@/features/executions/outputs/run-pairing'
import { containsGlyphs } from '@/features/fable-builder/utils/glyph-display'

const STALE_MS = 5 * 60_000

/** The blocks with a base time, cut off from their inputs; null when it cannot be told in advance. */
export function baseTimeWorkflow(
  builder: FableBuilderV1 | undefined,
): FableBuilderV1 | null {
  if (!builder) return null
  const blocks = Object.fromEntries(
    Object.entries(builder.blocks)
      .filter(([, block]) => block.configuration_values[BASE_TIME])
      .map(([id, block]) => [
        id,
        {
          ...block,
          configuration_values: {
            [BASE_TIME]: block.configuration_values[BASE_TIME],
          },
          input_ids: {},
        },
      ]),
  )
  if (Object.keys(blocks).length === 0) return null
  // The backend sets the start time itself, a chosen one is ignored.
  if (JSON.stringify([blocks, builder.local_glyphs]).includes('startDatetime'))
    return null
  return { blocks, local_glyphs: builder.local_glyphs }
}

/** The workflow as the scheduler submits it at a slot. */
function atSlot(workflow: FableBuilderV1, slot: number): FableBuilderV1 {
  return {
    ...workflow,
    local_glyphs: {
      ...workflow.local_glyphs,
      submitDatetime: new Date(slot).toISOString().replace('.000Z', '+00:00'),
    },
  }
}

function baseTimesOf(answer: FableValidationExpansion): Array<number> {
  const times = Object.values(answer.resolved_configuration_options).flatMap(
    (options) => {
      const used = options[BASE_TIME]
      return used && !containsGlyphs(used) ? [parseUtc(used)] : []
    },
  )
  return [...new Set(times)].filter(Number.isFinite).sort((a, b) => a - b)
}

/** Epoch ms, oldest first; empty when unknown. */
export function useSlotBaseTimes(
  blueprint: { id: string; version: number },
  slot: number,
): { baseTimes: Array<number>; isPending: boolean } {
  const { data, isLoading } = useFableRetrieve(blueprint.id, blueprint.version)
  const asked = useMemo(() => {
    const workflow = baseTimeWorkflow(data?.builder)
    return workflow && atSlot(workflow, slot)
  }, [data, slot])
  const answer = useQuery({
    queryKey: fableKeys.validation(asked ?? { blocks: {} }),
    queryFn: () => expandFable(asked ?? { blocks: {} }),
    enabled: asked !== null,
    staleTime: STALE_MS,
  })
  return {
    baseTimes: answer.data ? baseTimesOf(answer.data) : [],
    isPending: isLoading || answer.isLoading,
  }
}
