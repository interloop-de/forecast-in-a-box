/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Puts the workflow in the builder on a schedule that exists. */

import { useNavigate } from '@tanstack/react-router'
import { useFableBuilderStore } from '@/features/fable-builder/stores/fableBuilderStore'
import { EditScheduleDialog } from '@/features/schedules/components/EditScheduleDialog'
import { useScheduleGroups } from '@/features/schedules/hooks/useScheduleGroups'
import { findGroup } from '@/features/schedules/utils/schedule-groups'

export function UpdateScheduleDialog() {
  const navigate = useNavigate()
  const { groups } = useScheduleGroups()
  const fable = useFableBuilderStore((s) => s.fable)
  const open = useFableBuilderStore((s) => s.submitDialogOpen)
  const mode = useFableBuilderStore((s) => s.submitDialogMode)
  const scheduleId = useFableBuilderStore((s) => s.submitScheduleId)
  const setOpen = useFableBuilderStore((s) => s.setSubmitDialogOpen)
  const markSubmitted = useFableBuilderStore((s) => s.markSubmitted)
  const group = findGroup(groups, scheduleId)
  if (!group || mode !== 'update') return null

  return (
    <EditScheduleDialog
      schedule={group.current}
      workflow={fable}
      open={open}
      onOpenChange={(next) => setOpen(next, 'update', scheduleId ?? undefined)}
      onUpdated={(updated, applied) => {
        markSubmitted()
        // Back in the builder, the schedule is edited with what it runs now.
        useFableBuilderStore.setState({
          fable: applied,
          fableId: updated.blueprint_id,
          fableVersion: updated.blueprint_version,
          scheduleId: updated.experiment_id,
        })
        void navigate({
          to: '/schedules/$scheduleId',
          params: { scheduleId: updated.experiment_id },
        })
      }}
    />
  )
}
