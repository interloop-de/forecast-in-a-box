/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** What differs between the workflows of two runs. */

import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { UseQueryResult } from '@tanstack/react-query'
import type {
  BlockConfigurationOption,
  FableRetrieveResponse,
} from '@/api/types/fable.types'
import type { ValueLabel } from '@/features/fable-builder/hooks/useConfigValueLabels'
import type { WorkflowDifference } from '@/lib/workflow-diff'
import {
  fableRetrieveQueryOptions,
  useBlockCatalogue,
} from '@/api/hooks/useFable'
import { listItems, paramLabel } from '@/components/base/fields/param-display'
import { useConfigValueLabels } from '@/features/fable-builder/hooks/useConfigValueLabels'
import { getFactory } from '@/api/types/fable.types'
import { blockDisplayNames } from '@/features/fable-builder/utils/block-names'
import { workflowKey } from '@/features/schedules/utils/schedule-groups'
import { diffWorkflows } from '@/lib/workflow-diff'

/** Longest value that is shown in full. */
const MAX_VALUE_LENGTH = 64

export interface WorkflowChange {
  /** The change in one line. */
  text: string
  /** Its parts, for a value that was replaced. */
  replaced?: { name: string; from: string; to: string }
}

/** Changes by pair id; empty when a workflow is unknown. */
export type WorkflowChanges = ReadonlyMap<string, ReadonlyArray<WorkflowChange>>

interface Step {
  id: string
  /** Null when a workflow no longer exists. */
  diffs: Array<{
    diff: WorkflowDifference
    block: string
    option?: BlockConfigurationOption
  }> | null
}

/** Null: the workflow no longer exists. */
const toBlueprints = (
  results: Array<UseQueryResult<FableRetrieveResponse>>,
): Array<FableRetrieveResponse | null | undefined> =>
  results.map((result) => (result.isError ? null : result.data))

interface WorkflowRef {
  blueprint_id: string
  blueprint_version: number
}

export interface WorkflowPair {
  id: string
  before: WorkflowRef
  after: WorkflowRef
}

/** Pairs with the same workflow on both sides are left out. */
export function useWorkflowDifferences(
  pairs: ReadonlyArray<WorkflowPair>,
): WorkflowChanges {
  const { t } = useTranslation('schedules')
  const { data: catalogue } = useBlockCatalogue()
  const moves = useMemo(
    () =>
      pairs.filter(
        ({ before, after }) => workflowKey(before) !== workflowKey(after),
      ),
    [pairs],
  )
  const blueprints = useQueries({
    queries: moves
      .flatMap(({ before, after }) => [before, after])
      .map((s) =>
        fableRetrieveQueryOptions(s.blueprint_id, s.blueprint_version),
      ),
    combine: toBlueprints,
  })

  const steps = useMemo(
    () =>
      moves.flatMap(({ id }, i): Array<Step> => {
        const [before, after] = blueprints.slice(2 * i, 2 * i + 2)
        if (before === undefined || after === undefined) return []
        if (before === null || after === null) return [{ id, diffs: null }]
        const names = {
          ...blockDisplayNames(before.builder, catalogue),
          ...blockDisplayNames(after.builder, catalogue),
        }
        const diffs = diffWorkflows(before.builder, after.builder).map(
          (diff) => {
            if (!('blockId' in diff)) return { diff, block: '' }
            const block = names[diff.blockId]
            if (diff.kind !== 'option') return { diff, block }
            const options =
              catalogue &&
              getFactory(
                catalogue,
                after.builder.blocks[diff.blockId].factory_id,
              )?.configuration_options
            const option =
              options && diff.key in options ? options[diff.key] : undefined
            return { diff, block, option }
          },
        )
        // A copy without a difference is the same workflow.
        return diffs.length > 0 ? [{ id, diffs }] : []
      }),
    [moves, blueprints, catalogue],
  )

  const values: Record<string, string> = {}
  const valueTypes: Record<string, string | undefined> = {}
  steps.forEach(({ diffs }, i) =>
    diffs?.forEach(({ diff, option }, j) => {
      if (diff.kind !== 'option') return
      for (const side of ['from', 'to'] as const) {
        values[`${i}.${j}.${side}`] = diff[side]
        valueTypes[`${i}.${j}.${side}`] = option?.value_type
      }
    }),
  )
  const labels: Partial<Record<string, ValueLabel>> = useConfigValueLabels(
    values,
    valueTypes,
  )

  return new Map(
    steps.map(({ id, diffs }, i) => [
      id,
      (diffs ?? []).flatMap(({ diff, block, option }, j) => {
        if (diff.kind === 'environment')
          return { text: t('changes.environment') }
        if (diff.kind === 'variable') return changed(diff.key, diff)
        if (diff.kind !== 'option')
          return { text: t(`changes.${diff.kind}`, { block }) }
        const name = `${block}, ${option?.title ?? diff.key}`
        const from = labels[`${i}.${j}.from`]
        const to = labels[`${i}.${j}.to`]
        return (
          listChanges(name, from, to) ??
          changed(name, {
            from: from?.full ?? diff.from,
            to: to?.full ?? diff.to,
          })
        )
      }),
    ]),
  )

  function changed(
    name: string,
    { from, to }: { from: string; to: string },
  ): WorkflowChange {
    const replaced = { name, from: shorten(from), to: shorten(to) }
    return { text: t('changes.value', replaced), replaced }
  }

  function shorten(value: string): string {
    if (value === '') return t('changes.empty')
    return value.length > MAX_VALUE_LENGTH
      ? `${value.slice(0, MAX_VALUE_LENGTH - 1)}…`
      : value
  }

  /** Items that a list of params gained or lost; undefined for other values. */
  function listChanges(
    name: string,
    from: ValueLabel | undefined,
    to: ValueLabel | undefined,
  ): Array<WorkflowChange> | undefined {
    if (!from?.params || !to?.params) return undefined
    if (from.params.length < 2 && to.params.length < 2) return undefined
    const [was, is] = [from.value, to.value].map(listItems)
    const label = (id: string) =>
      paramLabel(
        id,
        new Map(
          [...(from.params ?? []), ...(to.params ?? [])].map((p) => [
            p.id,
            p.display,
          ]),
        ),
        'full',
      )
    const lines = [
      ...is
        .filter((id) => !was.includes(id))
        .map((id) => ({
          text: t('changes.itemAdded', { name, item: label(id) }),
        })),
      ...was
        .filter((id) => !is.includes(id))
        .map((id) => ({
          text: t('changes.itemRemoved', { name, item: label(id) }),
        })),
    ]
    return lines.length > 0 ? lines : undefined
  }
}
