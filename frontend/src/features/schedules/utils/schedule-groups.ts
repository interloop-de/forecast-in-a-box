/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Treats a schedule and the ones it took over from as one. */

import i18n from 'i18next'
import type { ScheduleDefinitionResponse } from '@/api/types/schedule.types'
import { cronToHumanReadable } from '@/features/schedules/utils/cron'
import { replacedScheduleId } from '@/lib/system-tags'

export interface ScheduleGroup {
  /** The schedule that is in charge. */
  current: ScheduleDefinitionResponse
  /** The ones it took over from, newest first. */
  earlier: Array<ScheduleDefinitionResponse>
}

/**
 * Newest first. A replaced schedule that still runs stays visible on its own.
 * Anyone can set the tag that links two schedules: it counts between those of
 * one owner, and the newest of several successors gets the earlier one.
 */
export function groupSchedules(
  schedules: ReadonlyArray<ScheduleDefinitionResponse>,
): Array<ScheduleGroup> {
  const byId = new Map(schedules.map((s) => [s.experiment_id, s]))
  const newestFirst = [...schedules].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  )
  const replaced = new Map<string, ScheduleDefinitionResponse>()
  const hidden = new Set<string>()
  for (const schedule of newestFirst) {
    const previous = byId.get(replacedScheduleId(schedule.tags) ?? '')
    if (
      previous &&
      !previous.enabled &&
      previous.created_by === schedule.created_by &&
      !hidden.has(previous.experiment_id) &&
      !reaches(replaced, previous, schedule)
    ) {
      replaced.set(schedule.experiment_id, previous)
      hidden.add(previous.experiment_id)
    }
  }
  return newestFirst
    .filter((s) => !hidden.has(s.experiment_id))
    .map((current) => {
      const earlier: Array<ScheduleDefinitionResponse> = []
      let previous = replaced.get(current.experiment_id)
      while (previous) {
        earlier.push(previous)
        previous = replaced.get(previous.experiment_id)
      }
      return { current, earlier }
    })
}

/** Whether the chain of replaced schedules leads from one to the other. */
function reaches(
  replaced: ReadonlyMap<string, ScheduleDefinitionResponse>,
  from: ScheduleDefinitionResponse,
  to: ScheduleDefinitionResponse,
): boolean {
  let at: ScheduleDefinitionResponse | undefined = from
  while (at && at !== to) at = replaced.get(at.experiment_id)
  return at === to
}

/** All schedules of the group, the current one first. */
export function groupMembers(
  group: ScheduleGroup,
): Array<ScheduleDefinitionResponse> {
  return [group.current, ...group.earlier]
}

export function findGroup(
  groups: ReadonlyArray<ScheduleGroup>,
  scheduleId: string | null | undefined,
): ScheduleGroup | undefined {
  return groups.find((group) =>
    groupMembers(group).some((s) => s.experiment_id === scheduleId),
  )
}

export function scheduleName(schedule: ScheduleDefinitionResponse): string {
  return (
    schedule.display_name?.trim() ||
    i18n.t('schedules:detail.untitledSchedule', {
      id: schedule.experiment_id.slice(0, 8),
    })
  )
}

/** When it runs, and that it is disabled. */
export function scheduleTiming(
  {
    cron_expr,
    enabled,
  }: Pick<ScheduleDefinitionResponse, 'cron_expr' | 'enabled'>,
  timeZone: string,
): string {
  const timing = cronToHumanReadable(cron_expr, timeZone)
  return enabled
    ? timing
    : i18n.t('schedules:detail.timingDisabled', { timing })
}

/** The exact workflow of a schedule or run. */
export function workflowKey(
  schedule: Pick<
    ScheduleDefinitionResponse,
    'blueprint_id' | 'blueprint_version'
  >,
): string {
  return `${schedule.blueprint_id}:${schedule.blueprint_version}`
}

/** Address of the builder with the workflow of the schedule. */
export function workflowSearch(schedule: ScheduleDefinitionResponse) {
  return {
    fableId: schedule.blueprint_id,
    version: schedule.blueprint_version,
    schedule: schedule.experiment_id,
  }
}

/** The one schedule that runs a blueprint; undefined when several share it. */
export function findGroupByBlueprint(
  groups: ReadonlyArray<ScheduleGroup>,
  blueprintId: string | undefined,
): ScheduleGroup | undefined {
  const matches = groups.filter((group) =>
    groupMembers(group).some((s) => s.blueprint_id === blueprintId),
  )
  return matches.length === 1 ? matches[0] : undefined
}

/** When the schedule moved on from this workflow; null for the current one. */
export function workflowUsedUntil(
  group: ScheduleGroup,
  blueprintId: string | null,
): string | null {
  if (group.current.blueprint_id === blueprintId) return null
  const members = groupMembers(group)
  const index = members.findIndex((s) => s.blueprint_id === blueprintId)
  return index > 0 ? members[index - 1].created_at : null
}
