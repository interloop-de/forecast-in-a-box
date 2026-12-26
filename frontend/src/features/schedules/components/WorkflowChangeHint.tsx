/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Tooltip text of a run or a bar, with what changed in the workflow. */

import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkflowChange } from '@/features/schedules/hooks/useWorkflowDifferences'
import { cn } from '@/lib/utils'

/** Characters of both values that still fit next to the name. */
const MAX_INLINE_LENGTH = 24

/** Changes listed before the rest is counted. */
const MAX_CHANGES = 4

interface WorkflowChangeHintProps {
  title: string
  /** Undefined without a change; empty when it is unknown what changed. */
  changes: ReadonlyArray<WorkflowChange> | undefined
}

export function WorkflowChangeHint({
  title,
  changes,
}: WorkflowChangeHintProps) {
  const { t } = useTranslation('schedules')
  if (!changes) return title
  return (
    <div className="flex flex-col gap-0.5">
      <span>{title}</span>
      <span className="font-medium">{t('changes.title')}</span>
      <WorkflowChangeList changes={changes} />
    </div>
  )
}

export function WorkflowChangeList({
  changes,
}: {
  changes: ReadonlyArray<WorkflowChange>
}) {
  const { t } = useTranslation('schedules')
  const rest = changes.length - MAX_CHANGES
  return (
    <>
      {changes.slice(0, MAX_CHANGES).map((change, i) => (
        <ChangeText key={i} change={change} />
      ))}
      {rest > 0 && <span>{t('changes.more', { count: rest })}</span>}
    </>
  )
}

/** Longer values stand below each other. */
function ChangeText({
  change: { text, replaced },
}: {
  change: WorkflowChange
}) {
  if (!replaced) return <span className="wrap-anywhere">{text}</span>
  const { name, from, to } = replaced
  const isInline = from.length + to.length <= MAX_INLINE_LENGTH
  return (
    <div
      className={cn('wrap-anywhere', isInline && 'flex flex-wrap gap-x-1.5')}
    >
      <span className="text-muted-foreground">{name}</span>
      <div
        className={cn(
          'gap-x-1.5',
          isInline ? 'flex' : 'grid grid-cols-[auto_1fr]',
        )}
      >
        <span className="col-start-2">{from}</span>
        <ArrowRight className="mt-0.5 h-3 w-3 shrink-0" />
        <span>{to}</span>
      </div>
    </div>
  )
}
