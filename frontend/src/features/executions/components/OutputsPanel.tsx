/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { JobStatus, RunOutputs } from '@/api/types/job.types'
import type { LostTaskIds } from '@/features/executions/outputs/availability'
import type { RunIdentity } from '@/features/executions/outputs/types'
import type { BlockSettings } from '@/features/executions/outputs/block-settings'
import { P } from '@/components/base/typography'
import { canonicalMime } from '@/features/executions/outputs/mime'
import { OutputsView } from '@/features/executions/outputs/OutputsView'

interface OutputsPanelProps {
  jobId: string
  /** Attempt the outputs belong to. */
  attempt: number
  /** Number of the run's latest attempt. */
  latestAttempt: number
  /** Names this run in a comparison. */
  run: RunIdentity
  status: JobStatus
  outputs: RunOutputs | null
  /** Reasons for outputs that are no longer retrievable. */
  lostTaskIds?: LostTaskIds
  /** Drive skeleton highlights for blocks currently being processed. */
  completedBlockIds?: ReadonlyArray<string> | null
  /** Used to show block-level skeletons before any outputs payload arrives. */
  plannedBlockIds?: ReadonlyArray<string> | null
  /** Display name per block id, from the run's workflow. */
  blockNames?: Readonly<Record<string, string>>
  /** Options differing between same-type blocks. */
  blockSettings?: BlockSettings
  /** Portal target so the filter row can sit alongside the parent's tabs. */
  toolbarSlot?: HTMLElement | null
  /** Switches to the Logs tab from the failed-run notice. */
  onViewLogs?: () => void
}

export function OutputsPanel({
  jobId,
  attempt,
  latestAttempt,
  run,
  status,
  outputs,
  lostTaskIds,
  completedBlockIds,
  plannedBlockIds,
  blockNames,
  blockSettings,
  toolbarSlot,
  onViewLogs,
}: OutputsPanelProps) {
  // Decided by the planned outputs, so the notice does not appear midway.
  const hasPdf = Object.values(outputs ?? {}).some(
    (meta) => canonicalMime(meta.mime_type) === 'application/pdf',
  )
  return (
    <>
      {hasPdf && <PdfNotice />}
      {/* Remount per attempt so sniffed-mime and open-viewer state never leak:
          task ids are only unique within one attempt of one job. */}
      <OutputsView
        key={`${jobId}:${attempt}`}
        jobId={jobId}
        attempt={attempt}
        latestAttempt={latestAttempt}
        run={run}
        status={status}
        outputs={outputs}
        lostTaskIds={lostTaskIds}
        completedBlockIds={completedBlockIds}
        plannedBlockIds={plannedBlockIds}
        blockNames={blockNames}
        blockSettings={blockSettings}
        toolbarSlot={toolbarSlot}
        onViewLogs={onViewLogs}
      />
    </>
  )
}

/** The backend stores PNG, SVG and text outputs, but no PDF. */
function PdfNotice() {
  const { t } = useTranslation('executions')
  return (
    <P className="flex items-start gap-2 text-sm text-muted-foreground">
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      {t('outputs.pdfNotKept')}
    </P>
  )
}
