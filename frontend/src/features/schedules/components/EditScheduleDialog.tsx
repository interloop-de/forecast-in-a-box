/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Changes a schedule: its name, frequency and, from the builder, its workflow. */

import { useState } from 'react'
import { AlertCircle, ChevronDown, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { FormEvent } from 'react'
import type { FableBuilderV1 } from '@/api/types/fable.types'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import {
  createDefaultEnvironment,
  isDefaultEnvironment,
} from '@/api/types/job.types'
import {
  ScheduleChangeError,
  useChangeSchedule,
  useServerTime,
} from '@/api/hooks/useSchedules'
import { TagInput } from '@/components/common/TagInput'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { EnvironmentConfig } from '@/features/executions/components/EnvironmentConfig'
import { ScheduleFields } from '@/features/schedules/components/ScheduleFields'
import {
  scheduleName,
  scheduleTiming,
} from '@/features/schedules/utils/schedule-groups'
import { useOwnership } from '@/hooks/useOwnership'
import { stripSystemTags } from '@/lib/system-tags'
import { showToast } from '@/lib/toast'

const CHANGE_ERROR_KEY = {
  outdated: 'schedules:edit.outdated',
  unfinished: 'schedules:edit.unfinished',
  notOwner: 'schedules:edit.notOwner',
} as const satisfies Record<ScheduleChangeError['reason'], string>

interface EditScheduleDialogProps {
  schedule: ScheduleDefinitionResponse
  /** Workflow the schedule switches to; absent keeps the one it runs. */
  workflow?: FableBuilderV1
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Gets the id and the blueprint with which the schedule goes on. */
  onUpdated?: (
    schedule: Pick<
      ScheduleDefinitionResponse,
      'experiment_id' | 'blueprint_id' | 'blueprint_version'
    >,
    /** The workflow with the environment picked here. */
    applied: FableBuilderV1 | undefined,
  ) => void
}

export function EditScheduleDialog(props: EditScheduleDialogProps) {
  return (
    <AlertDialog open={props.open} onOpenChange={props.onOpenChange}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-xl">
        {props.open && <EditScheduleForm {...props} />}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function EditScheduleForm({
  schedule: latest,
  workflow,
  onOpenChange,
  onUpdated,
}: EditScheduleDialogProps) {
  const { t } = useTranslation(['schedules', 'executions'])
  const { timeZone } = useServerTime()
  const changeSchedule = useChangeSchedule()
  // The version that the form started with: a later one is not overwritten.
  const [schedule] = useState(latest)
  const [initial] = useState(() => ({
    name: schedule.display_name ?? '',
    description: schedule.display_description ?? '',
    tags: stripSystemTags(schedule.tags),
  }))
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [tags, setTags] = useState(initial.tags)
  const [enabled, setEnabled] = useState(schedule.enabled)
  const [cronExpr, setCronExpr] = useState(schedule.cron_expr)
  const [maxDelay, setMaxDelay] = useState(schedule.max_acceptable_delay_hours)
  const [environment, setEnvironment] = useState(
    () => workflow?.environment ?? createDefaultEnvironment(),
  )
  const [error, setError] = useState<string | null>(null)
  // A new name or workflow makes a new schedule, which belongs to whoever saves it.
  const { ownershipOf, isLoading: isUserLoading } = useOwnership()
  const ownership = ownershipOf(schedule.created_by)
  const isFixed = ownership !== 'own' && !isUserLoading
  const { isPending } = changeSchedule
  const canSubmit =
    !isPending && !isUserLoading && (isFixed || name.trim() !== '')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return
    setError(null)
    const applied = workflow && {
      ...workflow,
      environment: isDefaultEnvironment(environment) ? null : environment,
    }
    try {
      const updated = await changeSchedule.mutateAsync({
        schedule,
        name: name.trim(),
        description: description.trim(),
        tags,
        enabled,
        cronExpr,
        maxAcceptableDelayHours: maxDelay,
        workflow: applied,
      })
      showToast.success(
        !workflow
          ? t('schedules:actions.settingsSaved')
          : updated.isWorkflowChanged
            ? t('schedules:actions.workflowApplied')
            : t('schedules:actions.workflowUnchanged'),
        name.trim(),
      )
      if (updated.isNextRunSkipped) {
        showToast.warning(
          t('schedules:edit.nextRunSkipped'),
          t('schedules:edit.nextRunSkippedHint'),
        )
      }
      onOpenChange(false)
      onUpdated?.(updated, applied)
    } catch (err) {
      setError(
        err instanceof ScheduleChangeError
          ? t(CHANGE_ERROR_KEY[err.reason])
          : err instanceof Error
            ? err.message
            : String(err),
      )
    }
  }

  if (workflow && isFixed) {
    return (
      <>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('schedules:edit.titleWorkflow')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              ownership === 'other'
                ? 'schedules:edit.othersWorkflow'
                : 'schedules:edit.unknownWorkflow',
              { name: scheduleName(schedule) },
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t('schedules:edit.close')}
          </Button>
        </AlertDialogFooter>
      </>
    )
  }

  const settings = (
    <>
      {!isFixed && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="schedule-name">{t('executions:submit.name')}</Label>
          <Input
            id="schedule-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      )}
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor="schedule-enabled">
            {t('schedules:edit.enabled')}
          </Label>
          <p
            id="schedule-enabled-hint"
            className="text-sm text-muted-foreground"
          >
            {t('schedules:edit.enabledHint')}
          </p>
        </div>
        <Switch
          id="schedule-enabled"
          checked={enabled}
          onCheckedChange={setEnabled}
          aria-describedby="schedule-enabled-hint"
        />
      </div>
      <ScheduleFields
        cronExpr={cronExpr}
        onCronChange={setCronExpr}
        maxDelayHours={maxDelay}
        onMaxDelayChange={setMaxDelay}
      />
      {!isFixed && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-description">
              {t('executions:submit.description')}
            </Label>
            <Textarea
              id="schedule-description"
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-tags">{t('executions:submit.tags')}</Label>
            <TagInput
              id="schedule-tags"
              tags={tags}
              onTagsChange={setTags}
              placeholder={t('executions:submit.tagsPlaceholder')}
            />
          </div>
        </>
      )}
    </>
  )

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {workflow
            ? t('schedules:edit.titleWorkflow')
            : t('schedules:edit.title')}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {!workflow
            ? t(
                !isFixed
                  ? 'schedules:edit.settingsEffect'
                  : ownership === 'other'
                    ? 'schedules:edit.othersSettings'
                    : 'schedules:edit.unknownSettings',
              )
            : t(
                enabled
                  ? 'schedules:edit.workflowEffect'
                  : 'schedules:edit.workflowEffectDisabled',
                { name: scheduleName(schedule) },
              )}
        </AlertDialogDescription>
      </AlertDialogHeader>

      <form className="min-w-0 space-y-4" onSubmit={handleSubmit}>
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>{t('schedules:edit.failed')}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {workflow ? (
          <Collapsible
            defaultOpen={!initial.name.trim()}
            className="rounded-md border"
          >
            <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium hover:bg-muted">
              <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-muted-foreground transition-transform [[data-panel-open]_&]:rotate-0" />
              {t('schedules:edit.settings')}
              <span className="ml-auto truncate font-normal text-muted-foreground">
                {scheduleTiming({ cron_expr: cronExpr, enabled }, timeZone)}
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="space-y-4 p-3">{settings}</div>
            </CollapsibleContent>
          </Collapsible>
        ) : (
          settings
        )}
        {workflow && (
          <EnvironmentConfig
            environment={environment}
            onChange={setEnvironment}
          />
        )}
        <AlertDialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            {t('executions:submit.cancel')}
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            {isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {workflow
              ? t('schedules:edit.submitWorkflow')
              : t('schedules:edit.submit')}
          </Button>
        </AlertDialogFooter>
      </form>
    </>
  )
}
