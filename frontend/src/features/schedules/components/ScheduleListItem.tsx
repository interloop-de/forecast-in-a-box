/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** One schedule in the list: frequency, its last runs, and what can be done with it. */

import { useState } from 'react'
import {
  Eye,
  FlaskConical,
  MoreVertical,
  Pencil,
  Trash2,
  Workflow,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from '@tanstack/react-router'
import type { FacetToken } from '@/features/journal/facets/facet-types'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import { P } from '@/components/base/typography'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { JournalChip } from '@/features/journal/components/JournalChip'
import { ConfirmDeleteScheduleDialog } from '@/features/schedules/components/ConfirmDeleteScheduleDialog'
import { EditScheduleDialog } from '@/features/schedules/components/EditScheduleDialog'
import { EnabledSwitch } from '@/features/schedules/components/EnabledSwitch'
import { LAST_RUNS, LastRuns } from '@/features/schedules/components/LastRuns'
import { ScheduleCadence } from '@/features/schedules/components/ScheduleCadence'
import { TriggerSign } from '@/features/schedules/components/TriggerSign'
import { triggerOfSchedule } from '@/features/schedules/utils/trigger'
import { useGroupRuns } from '@/features/schedules/hooks/useScheduleGroups'
import {
  scheduleName,
  workflowSearch,
} from '@/features/schedules/utils/schedule-groups'
import { stripSystemTags } from '@/lib/system-tags'
import { cn } from '@/lib/utils'

interface ScheduleListItemProps {
  group: ScheduleGroup
  /** Clicking a tag chip adds it to the schedules search. */
  onAddFacet: (token: FacetToken) => void
}

export function ScheduleListItem({ group, onAddFacet }: ScheduleListItemProps) {
  const { t } = useTranslation('schedules')
  const navigate = useNavigate()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const schedule = group.current
  const scheduleId = schedule.experiment_id
  const name = scheduleName(schedule)
  const history = useGroupRuns(group, LAST_RUNS)
  const muted = !schedule.enabled && 'text-muted-foreground'

  return (
    <div className="p-6 transition-colors hover:bg-muted/50">
      <div className="flex flex-col items-start gap-4 lg:flex-row lg:items-center">
        <div className="min-w-0 grow basis-0 max-lg:w-full">
          <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <TriggerSign trigger={triggerOfSchedule(schedule)} />
            <Link
              to="/schedules/$scheduleId"
              params={{ scheduleId }}
              className={cn('truncate hover:underline', muted)}
            >
              {name}
            </Link>
          </div>
          {schedule.display_description && (
            <P className="line-clamp-1 text-muted-foreground">
              {schedule.display_description}
            </P>
          )}
          {/* The cadence is what tells schedules apart, so it reads as body text. */}
          <div className={cn('mt-1 text-sm', muted)}>
            <ScheduleCadence schedule={schedule} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden">
            {stripSystemTags(schedule.tags).map((tag) => (
              <JournalChip
                key={tag}
                label={tag}
                variant="tag"
                onClick={() => onAddFacet({ key: 'tag', value: tag })}
              />
            ))}
          </div>
        </div>

        <LastRuns history={history} />

        <div className="flex shrink-0 items-center gap-4">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            nativeButton={false}
            render={
              <Link to="/schedules/$scheduleId" params={{ scheduleId }} />
            }
          >
            <Eye className="h-4 w-4" />
            {t('actions.viewRuns')}
          </Button>
          <EnabledSwitch schedule={schedule} />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('actions.more', { name })}
                />
              }
            >
              <MoreVertical className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-fit">
              <DropdownMenuItem
                onClick={() =>
                  void navigate({
                    to: '/configure',
                    search: workflowSearch(schedule),
                  })
                }
              >
                <Workflow className="h-4 w-4" />
                {t('actions.editWorkflow')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  void navigate({
                    to: '/configure',
                    search: {
                      ...workflowSearch(schedule),
                      schedule: undefined,
                    },
                  })
                }
              >
                <FlaskConical className="h-4 w-4" />
                {t('variation.try')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" />
                {t('actions.editSettings')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
                {t('actions.delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <EditScheduleDialog
        schedule={schedule}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <ConfirmDeleteScheduleDialog
        group={group}
        name={name}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
      />
    </div>
  )
}
