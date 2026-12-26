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
 * Schedule API Endpoints
 */

import { z } from 'zod'
import type {
  CreateScheduleResponse,
  ScheduleDefinitionResponse,
  ScheduleListResponse,
  ScheduleRunsResponse,
  ScheduleSpecification,
  ScheduleUpdate,
} from '@/api/types/schedule.types'
import {
  CreateScheduleResponseSchema,
  ScheduleDefinitionResponseSchema,
  ScheduleListResponseSchema,
  ScheduleRunsResponseSchema,
} from '@/api/types/schedule.types'
import { apiClient } from '@/api/client'
import { API_ENDPOINTS } from '@/api/endpoints'

/** Schedules asked for at once. */
const PAGE_SIZE = 1000

async function getSchedules(
  page: number,
  pageSize: number,
): Promise<ScheduleListResponse> {
  return apiClient.get(API_ENDPOINTS.schedule.list, {
    params: { page, page_size: pageSize },
    schema: ScheduleListResponseSchema,
  })
}

/** Every schedule: the list endpoint cannot filter. */
export async function getAllSchedules(): Promise<
  Array<ScheduleDefinitionResponse>
> {
  const first = await getSchedules(1, PAGE_SIZE)
  const others = await Promise.all(
    Array.from({ length: Math.max(0, first.total_pages - 1) }, (_, i) =>
      getSchedules(i + 2, PAGE_SIZE),
    ),
  )
  return [first, ...others].flatMap(({ experiments }) => experiments)
}

export async function getSchedule(
  experimentId: string,
): Promise<ScheduleDefinitionResponse> {
  return apiClient.get(API_ENDPOINTS.schedule.get, {
    params: { experiment_id: experimentId },
    schema: ScheduleDefinitionResponseSchema,
  })
}

export async function createSchedule(
  spec: ScheduleSpecification,
): Promise<CreateScheduleResponse> {
  return apiClient.put(API_ENDPOINTS.schedule.create, spec, {
    schema: CreateScheduleResponseSchema,
  })
}

export async function updateSchedule(
  experimentId: string,
  version: number,
  update: ScheduleUpdate,
): Promise<ScheduleDefinitionResponse> {
  return apiClient.post(
    API_ENDPOINTS.schedule.update,
    { experiment_id: experimentId, version, ...update },
    { schema: ScheduleDefinitionResponseSchema },
  )
}

export async function deleteSchedule(
  experimentId: string,
  version: number,
): Promise<void> {
  return apiClient.post(API_ENDPOINTS.schedule.delete, {
    experiment_id: experimentId,
    version,
  })
}

export async function getScheduleRuns(
  experimentId: string,
  page: number = 1,
  pageSize: number = 10,
  status?: string,
): Promise<ScheduleRunsResponse> {
  const params: Record<string, string | number> = {
    experiment_id: experimentId,
    page,
    page_size: pageSize,
  }
  if (status) {
    params.status = status
  }
  return apiClient.get(API_ENDPOINTS.schedule.runs, {
    params,
    schema: ScheduleRunsResponseSchema,
  })
}

/** Null for a schedule without a next run; the backend answers with a sentence then. */
export async function getScheduleNextRun(
  experimentId: string,
): Promise<string | null> {
  const answer = await apiClient.get<string>(API_ENDPOINTS.schedule.nextRun, {
    params: { experiment_id: experimentId },
    schema: z.string(),
  })
  return Number.isNaN(Date.parse(answer)) ? null : answer
}

export async function getScheduleCurrentTime(): Promise<string> {
  return apiClient.get(API_ENDPOINTS.schedule.currentTime, {
    schema: z.string(),
  })
}
