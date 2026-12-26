/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/**
 * Schedule API Hooks
 */

import { useCallback } from 'react'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type { FableBuilderV1 } from '@/api/types/fable.types'
import type { EnvironmentSpecification } from '@/api/types/job.types'
import type {
  CreateScheduleResponse,
  ScheduleDefinitionResponse,
  ScheduleUpdate,
} from '@/api/types/schedule.types'
import { shareRunList } from '@/api/hooks/run-status-sharing'
import {
  createSchedule,
  deleteSchedule,
  getAllSchedules,
  getSchedule,
  getScheduleCurrentTime,
  getScheduleNextRun,
  getScheduleRuns,
  updateSchedule,
} from '@/api/endpoints/schedule'
import { ApiClientError } from '@/api/client'
import { QUERY_CONSTANTS } from '@/utils/constants'
import { upsertFable } from '@/api/endpoints/fable'
import { useAppTimeZone } from '@/lib/datetime'
import { createLogger } from '@/lib/logger'
import {
  newChangeTag,
  replacedScheduleId,
  stripSystemTags,
  withOneoffTag,
  withReplacesTag,
} from '@/lib/system-tags'
import { diffWorkflows } from '@/lib/workflow-diff'
import { fableRetrieveQueryOptions } from '@/api/hooks/useFable'
import { parseUtc } from '@/features/executions/outputs/run-pairing'
import { slotsAfter } from '@/features/schedules/utils/upcoming-slots'
import { useOwnership } from '@/hooks/useOwnership'

const log = createLogger('useSchedules')

export const scheduleKeys = {
  all: ['schedules'] as const,
  list: () => [...scheduleKeys.all, 'list'] as const,
  runs: (
    experimentId: string,
    page: number,
    pageSize: number,
    status?: string,
  ) =>
    [
      ...scheduleKeys.all,
      'runs',
      experimentId,
      page,
      pageSize,
      status,
    ] as const,
  nextRun: (experimentId: string) =>
    [...scheduleKeys.all, 'nextRun', experimentId] as const,
  serverTime: [...['schedules'], 'serverTime'] as const,
}

export function useSchedules() {
  return useQuery({
    queryKey: scheduleKeys.list(),
    queryFn: getAllSchedules,
    refetchInterval: 30000,
  })
}

export function scheduleRunsQueryOptions(
  experimentId: string,
  page: number,
  pageSize: number,
  status?: string,
) {
  return queryOptions({
    queryKey: scheduleKeys.runs(experimentId, page, pageSize, status),
    queryFn: () => getScheduleRuns(experimentId, page, pageSize, status),
    refetchInterval: 30000,
    structuralSharing: shareRunList,
  })
}

export function scheduleNextRunQueryOptions(experimentId: string) {
  return queryOptions<string | null>({
    queryKey: scheduleKeys.nextRun(experimentId),
    queryFn: () => getScheduleNextRun(experimentId),
    refetchInterval: 60000,
  })
}

export function useScheduleNextRun(experimentId: string | undefined) {
  return useQuery({
    ...scheduleNextRunQueryOptions(experimentId ?? ''),
    enabled: !!experimentId,
  })
}

export function useUpdateSchedule() {
  const queryClient = useQueryClient()

  return useMutation<
    unknown,
    Error,
    { experimentId: string; version: number; update: ScheduleUpdate }
  >({
    mutationFn: ({ experimentId, version, update }) =>
      updateSchedule(experimentId, version, update),
    retry: (failureCount, error) => {
      if (error instanceof ApiClientError && error.status === 503) {
        return failureCount < QUERY_CONSTANTS.RETRY.ON_503
      }
      return false
    },
    retryDelay: QUERY_CONSTANTS.RETRY_DELAY.ON_503,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: scheduleKeys.all })
    },
  })
}

/** Deletes the schedules one after the other. */
export function useDeleteSchedules() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, ReadonlyArray<ScheduleDefinitionResponse>>({
    mutationFn: async (schedules) => {
      for (const { experiment_id, experiment_version } of schedules) {
        await retryWhileBusy(() =>
          deleteSchedule(experiment_id, experiment_version),
        )
      }
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: scheduleKeys.all }),
  })
}

/**
 * Parse a datetime string from the backend.
 *
 * The backend returns UTC datetimes with an explicit "+00:00" offset
 * (e.g. "2024-01-15T10:30:45+00:00"). We parse consistently with new Date()
 * so the offset calculation and conversion use the same parsing.
 */
function parseServerTime(dateStr: string): number {
  return new Date(dateStr.trim()).getTime()
}

/**
 * Fetches the scheduler's current time and computes the offset from the client clock.
 *
 * The offset lets us translate UTC datetime strings returned by the server
 * into correct client-local Dates.
 *
 * Formula: correctEpoch = new Date(serverTimeStr).getTime() - offsetMs
 */
export function useServerTime() {
  const { data: offsetMs } = useQuery<number>({
    queryKey: scheduleKeys.serverTime,
    queryFn: async () => {
      const serverTimeStr = await getScheduleCurrentTime()
      const serverParsed = parseServerTime(serverTimeStr)
      const clientNow = Date.now()
      const rawOffset = serverParsed - clientNow
      // Round to nearest minute — cron has minute precision, and network
      // latency introduces sub-minute jitter that corrupts exact cron times
      return Math.round(rawOffset / 60_000) * 60_000
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  })

  const timeZone = useAppTimeZone()

  const serverTimeToLocal = useCallback(
    (serverTimeStr: string, { roundMinute = false } = {}): Date => {
      const parsed = parseServerTime(serverTimeStr)
      let epoch = offsetMs == null ? parsed : parsed - offsetMs
      if (roundMinute) {
        epoch = Math.round(epoch / 60_000) * 60_000
      }
      return new Date(epoch)
    },
    [offsetMs],
  )

  return {
    offsetMs: offsetMs ?? null,
    isLoaded: offsetMs != null,
    serverTimeToLocal,
    timeZone,
  }
}

interface CreateScheduleParams {
  fable: FableBuilderV1
  name: string
  description: string
  tags: Array<string>
  fableId: string | null
  cronExpr: string
  maxAcceptableDelayHours: number
  /** Replaces the blueprint's environment; null keeps the server's defaults. */
  environment: EnvironmentSpecification | null
}

export function useCreateSchedule() {
  const queryClient = useQueryClient()

  return useMutation<CreateScheduleResponse, Error, CreateScheduleParams>({
    mutationFn: async ({
      fable,
      name,
      description,
      tags,
      fableId,
      cronExpr,
      maxAcceptableDelayHours,
      environment,
    }) => {
      // Upsert the fable to get a persisted id/version
      const { blueprint_id, version } = await upsertFable({
        builder: { ...fable, environment },
        display_name: name,
        display_description: description,
        // The blueprint backs an execution, not a preset — mark it out of the
        // presets list. The schedule entity itself keeps plain tags (below).
        tags: withOneoffTag(tags),
        parent_id: fableId ?? undefined,
      })

      return createSchedule({
        blueprint_id,
        blueprint_version: version,
        cron_expr: cronExpr,
        max_acceptable_delay_hours: maxAcceptableDelayHours,
        display_name: name,
        display_description: description,
        tags,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: scheduleKeys.all })
    },
  })
}

interface ChangeScheduleParams {
  schedule: ScheduleDefinitionResponse
  name: string
  description: string
  tags: Array<string>
  enabled: boolean
  cronExpr: string
  maxAcceptableDelayHours: number
  /** Absent keeps the workflow that the schedule runs. */
  workflow?: FableBuilderV1
}

interface ChangedSchedule {
  experiment_id: string
  blueprint_id: string
  blueprint_version: number
  isWorkflowChanged: boolean
  /** The run right after the change could not be planned. */
  isNextRunSkipped?: boolean
}

/** Time in which the old schedule is on its own while a new one takes over. */
const HANDOVER_MS = 2 * 60_000
/** Later than any change takes: disabling a schedule clears its next run. */
const NEVER_MS = 365 * 86_400_000

/** A change of a schedule that was not made, or not completely. */
export class ScheduleChangeError extends Error {
  constructor(
    /** `outdated`: changed by someone else. `unfinished`: old and new schedule both exist. */
    public readonly reason: 'outdated' | 'unfinished' | 'notOwner',
    cause?: unknown,
  ) {
    super(`Schedule change is ${reason}`, { cause })
    this.name = 'ScheduleChangeError'
  }
}

/**
 * Changes a schedule. The backend can change neither its workflow nor its name
 * in place: a new schedule takes over then, and the old one is disabled.
 */
export function useChangeSchedule() {
  const queryClient = useQueryClient()
  const { ownershipOf } = useOwnership()

  return useMutation<ChangedSchedule, Error, ChangeScheduleParams>({
    mutationFn: async ({
      schedule,
      name,
      description,
      tags,
      enabled,
      cronExpr,
      maxAcceptableDelayHours,
      workflow: builder,
    }) => {
      const old = await getSchedule(schedule.experiment_id)
      if (old.experiment_version !== schedule.experiment_version) {
        throw new ScheduleChangeError('outdated')
      }
      // Deleted: the new workflow counts as a change.
      const running =
        builder &&
        (await queryClient
          .query(
            fableRetrieveQueryOptions(old.blueprint_id, old.blueprint_version),
          )
          .catch((error: unknown) => {
            if (hasStatus(error, 404)) return null
            throw error
          }))
      const isWorkflowChanged =
        builder !== undefined &&
        (!running || diffWorkflows(running.builder, builder).length > 0)
      const isRenamed =
        name !== (schedule.display_name ?? '').trim() ||
        description !== (schedule.display_description ?? '').trim() ||
        tags.join('\n') !== stripSystemTags(schedule.tags).join('\n')

      if (!isWorkflowChanged && !isRenamed) {
        // A frequency or switch that is sent plans the next run anew.
        const update: ScheduleUpdate = {
          ...(enabled !== old.enabled && { enabled }),
          ...(cronExpr !== old.cron_expr && { cron_expr: cronExpr }),
          ...(maxAcceptableDelayHours !== old.max_acceptable_delay_hours && {
            max_acceptable_delay_hours: maxAcceptableDelayHours,
          }),
        }
        if (Object.keys(update).length > 0) await updateVersion(old, update)
        return { ...old, isWorkflowChanged }
      }
      // The new schedule belongs to whoever creates it.
      if (ownershipOf(old.created_by) !== 'own') {
        throw new ScheduleChangeError('notOwner')
      }

      const { blueprint_id, version } =
        builder && isWorkflowChanged
          ? await upsertFable({
              builder,
              display_name: name,
              display_description: description,
              tags: withOneoffTag(tags),
              parent_id: old.blueprint_id,
            })
          : { blueprint_id: old.blueprint_id, version: old.blueprint_version }

      const changeTag = newChangeTag()
      const now = parseUtc(await getScheduleCurrentTime())
      const firstRun = enabled
        ? slotsAfter(cronExpr, now + HANDOVER_MS, 1).at(0)
        : now + NEVER_MS
      let createError: unknown
      const created = await createSchedule({
        blueprint_id,
        blueprint_version: version,
        cron_expr: cronExpr,
        max_acceptable_delay_hours: maxAcceptableDelayHours,
        display_name: name,
        display_description: description,
        tags: [...withReplacesTag(tags, old.experiment_id), changeTag],
        // It starts enabled: no run may start before the old one is off.
        first_run_override:
          firstRun === undefined ? undefined : new Date(firstRun).toISOString(),
      }).catch((error: unknown) => {
        createError = error
        return findCreated(changeTag, error)
      })
      const successor = {
        experiment_id: created.experiment_id,
        // Only this version may be deleted: a later one is someone's change.
        experiment_version: 1,
      }
      try {
        if (!enabled) {
          await updateVersion(successor, { enabled: false })
          successor.experiment_version += 1
        } else if (
          createError !== undefined &&
          (await getScheduleNextRun(successor.experiment_id)) === null
        ) {
          // Saved, but without a run to come.
          throw createError
        }
        // The old one goes last: until then, all can be undone.
        await retire(old, changeTag)
      } catch (error) {
        // Unknown whether the old one still runs: the new one has to stay.
        if (isUnfinished(error)) throw error
        try {
          await retryWhileBusy(() =>
            deleteSchedule(
              successor.experiment_id,
              successor.experiment_version,
            ),
          )
        } catch {
          throw new ScheduleChangeError('unfinished', error)
        }
        throw error
      }
      // The old one is off: what fails from here on is told, not undone.
      const heldBack = enabled ? slotsAfter(cronExpr, now, 1).at(0) : undefined
      const isNextRunSkipped =
        heldBack !== undefined &&
        heldBack !== firstRun &&
        !(await planHeldBackRun(successor, heldBack))
      return {
        ...created,
        blueprint_id,
        blueprint_version: version,
        isWorkflowChanged,
        isNextRunSkipped,
      }
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: scheduleKeys.all }),
  })
}

type ScheduleVersion = Pick<
  ScheduleDefinitionResponse,
  'experiment_id' | 'experiment_version'
>

function hasStatus(error: unknown, status: number): boolean {
  return error instanceof ApiClientError && error.status === status
}

function isUnfinished(error: unknown): boolean {
  return error instanceof ScheduleChangeError && error.reason === 'unfinished'
}

/** Changes exactly this version; `outdated` when there is a newer one. */
async function updateVersion(
  { experiment_id, experiment_version }: ScheduleVersion,
  update: ScheduleUpdate,
): Promise<void> {
  try {
    await retryWhileBusy(() =>
      updateSchedule(experiment_id, experiment_version, update),
    )
  } catch (error) {
    throw hasStatus(error, 409)
      ? new ScheduleChangeError('outdated', error)
      : error
  }
}

/** Finds the schedule of a change when it may exist although the request failed. */
async function findCreated(
  changeTag: string,
  error: unknown,
): Promise<CreateScheduleResponse> {
  const isRefused =
    error instanceof ApiClientError &&
    error.status !== undefined &&
    error.status < 500
  if (isRefused) throw error
  const schedules = await getAllSchedules().catch(() => {
    throw new ScheduleChangeError('unfinished', error)
  })
  const created = schedules.find(({ tags }) => tags?.includes(changeTag))
  if (!created) throw error
  return { experiment_id: created.experiment_id }
}

/** Disables a replaced schedule, also one that is off: only one change of a version gets through. */
async function retire(old: ScheduleVersion, changeTag: string): Promise<void> {
  try {
    await updateVersion(old, { enabled: false })
  } catch (error) {
    if (error instanceof ScheduleChangeError) throw error
    // The answer can be lost although the change was made.
    const [now, schedules] = await Promise.all([
      getSchedule(old.experiment_id),
      getAllSchedules(),
    ]).catch(() => {
      throw new ScheduleChangeError('unfinished', error)
    })
    const isRetired =
      !now.enabled && now.experiment_version === old.experiment_version + 1
    if (!isRetired) throw error
    // It could be off because of another change that replaced it too.
    const hasRival = schedules.some(
      ({ tags }) =>
        replacedScheduleId(tags) === old.experiment_id &&
        !tags?.includes(changeTag),
    )
    if (hasRival) throw new ScheduleChangeError('unfinished', error)
  }
}

/** Plans the runs from now on; false when the one held back may be left out. */
async function planHeldBackRun(
  successor: ScheduleVersion,
  heldBack: number,
): Promise<boolean> {
  try {
    await updateVersion(successor, { enabled: true })
    return true
  } catch (error) {
    log.error('Held back run could not be planned', { ...successor, error })
    // The answer can be lost although the run was planned.
    const nextRun = await getScheduleNextRun(successor.experiment_id).catch(
      () => null,
    )
    return nextRun !== null && parseUtc(nextRun) <= heldBack
  }
}

/** The scheduler answers 503 while it holds its lock. */
async function retryWhileBusy<TResult>(
  request: () => Promise<TResult>,
  retries: number = QUERY_CONSTANTS.RETRY.ON_503,
): Promise<TResult> {
  try {
    return await request()
  } catch (error) {
    const isBusy = error instanceof ApiClientError && error.status === 503
    if (!isBusy || retries === 0) throw error
    await new Promise((resolve) =>
      setTimeout(resolve, QUERY_CONSTANTS.RETRY_DELAY.ON_503),
    )
    return retryWhileBusy(request, retries - 1)
  }
}
