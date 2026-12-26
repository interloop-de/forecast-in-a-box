/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Switches a schedule on and off. */

import { useTranslation } from 'react-i18next'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import { useUpdateSchedule } from '@/api/hooks/useSchedules'
import { Switch } from '@/components/ui/switch'
import { showToast } from '@/lib/toast'

export function EnabledSwitch({
  schedule,
}: {
  schedule: ScheduleDefinitionResponse
}) {
  const { t } = useTranslation('schedules')
  const updateSchedule = useUpdateSchedule()

  async function handleChange(enabled: boolean) {
    try {
      await updateSchedule.mutateAsync({
        experimentId: schedule.experiment_id,
        version: schedule.experiment_version,
        update: { enabled },
      })
      showToast.success(
        enabled ? t('actions.enableSuccess') : t('actions.disableSuccess'),
      )
    } catch (error) {
      showToast.error(
        t('edit.failed'),
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  return (
    <Switch
      checked={schedule.enabled}
      onCheckedChange={(checked) => void handleChange(checked)}
      disabled={updateSchedule.isPending}
      aria-label={schedule.enabled ? t('actions.disable') : t('actions.enable')}
    />
  )
}
