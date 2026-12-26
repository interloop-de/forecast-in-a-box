/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Serves schedules and their runs in place of the empty default. */

import { HttpResponse, http } from 'msw'
import { worker } from '@tests/test-extend'
import { API_ENDPOINTS } from '@/api/endpoints'

export const mockSchedule = (id: string, blueprintId: string, over = {}) => ({
  experiment_id: id,
  experiment_version: 1,
  blueprint_id: blueprintId,
  blueprint_version: 1,
  cron_expr: '0 6 * * *',
  max_acceptable_delay_hours: 24,
  enabled: true,
  created_at: '2026-12-01T00:00:00+00:00',
  user: 'anonymous',
  display_name: id,
  display_description: null,
  tags: null,
  ...over,
})

/** A run of the slot 06:00 UTC on `day`, started `late` minutes after it. */
export const mockScheduleRun = (
  id: string,
  day: string,
  over = {},
  late = 0,
) => ({
  run_id: id,
  attempt_count: 1,
  status: 'completed',
  created_at: `2026-12-${day}T06:${String(late).padStart(2, '0')}:00+00:00`,
  updated_at: `2026-12-${day}T06:30:00+00:00`,
  experiment_context: `scheduled_at=2026-12-${day}T06:00:00+00:00`,
  ...over,
})

const page = { page: 1, page_size: 50, total_pages: 1 }

export function serveSchedules(
  schedules: Array<ReturnType<typeof mockSchedule>>,
  runs: Record<string, Array<ReturnType<typeof mockScheduleRun>>>,
) {
  worker.use(
    http.get(API_ENDPOINTS.schedule.list, () =>
      HttpResponse.json({
        experiments: schedules,
        total: schedules.length,
        ...page,
      }),
    ),
    http.get(API_ENDPOINTS.schedule.runs, ({ request }) => {
      const id = new URL(request.url).searchParams.get('experiment_id') ?? ''
      const list = id in runs ? runs[id] : []
      return HttpResponse.json({ runs: list, total: list.length, ...page })
    }),
    http.get(API_ENDPOINTS.schedule.nextRun, () =>
      HttpResponse.json('2026-12-23T06:00:00+00:00'),
    ),
  )
}

/** Lets schedules be created, updated and deleted; returns the list as it is now. */
export function serveEditableSchedules(
  initial: Array<ReturnType<typeof mockSchedule>>,
  runs: Record<string, Array<ReturnType<typeof mockScheduleRun>>> = {},
) {
  const schedules = [...initial]
  serveSchedules(schedules, runs)
  worker.use(
    http.get(API_ENDPOINTS.schedule.get, ({ request }) => {
      const id = new URL(request.url).searchParams.get('experiment_id')
      const found = schedules.find((s) => s.experiment_id === id)
      return found
        ? HttpResponse.json(found)
        : HttpResponse.json(null, { status: 404 })
    }),
    http.put(API_ENDPOINTS.schedule.create, async ({ request }) => {
      const body = (await request.json()) as {
        blueprint_id: string
        blueprint_version: number
        display_name: string
      }
      const id = `new-${schedules.length}`
      schedules.push(
        mockSchedule(id, body.blueprint_id, {
          ...body,
          created_at: '2026-12-22T00:00:00+00:00',
        }),
      )
      return HttpResponse.json({ experiment_id: id })
    }),
    http.post(API_ENDPOINTS.schedule.update, async ({ request }) => {
      const { experiment_id, version, ...update } = (await request.json()) as {
        experiment_id: string
        version: number
      }
      const i = schedules.findIndex((s) => s.experiment_id === experiment_id)
      if (schedules[i].experiment_version !== version) {
        return HttpResponse.json({ detail: 'conflict' }, { status: 409 })
      }
      schedules[i] = {
        ...schedules[i],
        ...update,
        experiment_version: version + 1,
      }
      return HttpResponse.json(schedules[i])
    }),
    http.post(API_ENDPOINTS.schedule.delete, async ({ request }) => {
      const { experiment_id, version } = (await request.json()) as {
        experiment_id: string
        version: number
      }
      const i = schedules.findIndex((s) => s.experiment_id === experiment_id)
      if (schedules[i].experiment_version !== version) {
        return HttpResponse.json({ detail: 'conflict' }, { status: 409 })
      }
      schedules.splice(i, 1)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return schedules
}
