/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Confirmation gate for deleting a schedule; its runs stay. */

import { useTranslation } from 'react-i18next'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import { useDeleteSchedules } from '@/api/hooks/useSchedules'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { groupMembers } from '@/features/schedules/utils/schedule-groups'
import { showToast } from '@/lib/toast'

interface ConfirmDeleteScheduleDialogProps {
  group: ScheduleGroup
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeleted?: () => void
}

export function ConfirmDeleteScheduleDialog({
  group,
  name,
  open,
  onOpenChange,
  onDeleted,
}: ConfirmDeleteScheduleDialogProps) {
  const { t } = useTranslation('schedules')
  const deleteSchedules = useDeleteSchedules()
  const earlier = group.earlier.length

  async function handleDelete() {
    try {
      // Oldest first: a failure half way leaves the current one in place.
      await deleteSchedules.mutateAsync(groupMembers(group).reverse())
      showToast.success(t('delete.done'), name)
      onOpenChange(false)
      onDeleted?.()
    } catch (error) {
      showToast.error(
        t('delete.failed'),
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('delete.title', { name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('delete.description')}
            {earlier > 0 && ` ${t('delete.earlier', { count: earlier })}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t('delete.cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleteSchedules.isPending}
            onClick={() => void handleDelete()}
          >
            {t('delete.confirm')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
