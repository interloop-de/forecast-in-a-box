/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { HttpResponse, http } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { worker } from '@tests/test-extend'
import {
  injectMockExecution,
  resetJobsState,
  splitPlotExecution,
} from '@tests/../mocks/data/job.data'
import { renderWithRouter } from '@tests/utils/render'
import {
  mockSchedule,
  mockScheduleRun,
  serveSchedules,
} from '@tests/utils/schedule-mocks'
import { withReplacesTag } from '@/lib/system-tags'
import { API_ENDPOINTS } from '@/api/endpoints'
import { SchedulesSection } from '@/features/dashboard/components/SchedulesSection'

const HOUR = 3_600_000

/** A run of the slot `hoursAgo` full hours ago. */
function recentRun(id: string, hoursAgo: number, over = {}) {
  const at = new Date((Math.floor(Date.now() / HOUR) - hoursAgo) * HOUR)
  return mockScheduleRun(id, '20', {
    created_at: at.toISOString(),
    experiment_context: `scheduled_at=${at.toISOString()}`,
    ...over,
  })
}

describe('SchedulesSection', () => {
  beforeEach(() => {
    resetJobsState()
  })

  it('is absent without an active schedule', async () => {
    serveSchedules([mockSchedule('Paused', 'def-007', { enabled: false })], {})
    const screen = await renderWithRouter(<SchedulesSection />)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(screen.getByRole('heading').query()).toBeNull()
  })

  it('shows each run and the plot closest to now', async () => {
    // Step 24 is due in this hour.
    const base = new Date((Math.floor(Date.now() / HOUR) - 24) * HOUR)
    injectMockExecution({
      ...splitPlotExecution,
      run_id: 'done',
      status: 'completed',
      resolution: { source: { base_time: base.toISOString() } },
    })
    serveSchedules([mockSchedule('Daily', 'def-007')], {
      Daily: [
        recentRun('broken', 1, { status: 'failed' }),
        recentRun('done', 30),
      ],
    })
    const screen = await renderWithRouter(<SchedulesSection />)
    await expect
      .element(screen.getByRole('link', { name: /Failed/ }))
      .toHaveAttribute('href', '/execute/broken')
    await expect
      .element(screen.getByRole('link', { name: /Completed/ }))
      .toHaveAttribute('href', '/execute/done')
    await expect.element(screen.getByText('Last run failed')).toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: /newest result of Daily/ }))
      .toHaveAttribute('href', '/execute/done?plot=map_plot%3A5e')
  })

  it('starts with 24 hours when a schedule runs often', async () => {
    serveSchedules(
      [mockSchedule('Often', 'def-007', { cron_expr: '*/15 * * * *' })],
      {},
    )
    const screen = await renderWithRouter(<SchedulesSection />)
    await expect.element(screen.getByText('Every 15 minutes')).toBeVisible()
    const day = screen.getByRole('button', { name: '24 hours' })
    const week = screen.getByRole('button', { name: '7 days' })
    await expect.element(day).toHaveAttribute('aria-pressed', 'true')
    await week.click()
    await expect.element(week).toHaveAttribute('aria-pressed', 'true')
  })

  it('says in a dense bar what changed in the workflow', async () => {
    const blueprint = (id: string, param: string) => ({
      blueprint_id: id,
      version: 1,
      builder: {
        blocks: [
          {
            instance_id: 'plot',
            plugin: { store: 'ecmwf', local: 'ecmwf-base' },
            factory: 'mapPlotSink',
            instance: { configuration_values: { param }, input_ids: {} },
          },
        ],
      },
      display_name: id,
      display_description: '',
      tags: [],
      parent_id: null,
      created_at: '2026-12-01T00:00:00+00:00',
      updated_at: '2026-12-01T00:00:00+00:00',
    })
    // `same` is a copy of `second` without a difference.
    const params: Record<string, string> = {
      first: '151',
      second: '167',
      same: '167',
      list: '167,228',
    }
    worker.use(
      http.get(API_ENDPOINTS.fable.get, ({ request }) => {
        const id = new URL(request.url).searchParams.get('blueprint_id') ?? ''
        return HttpResponse.json(blueprint(id, params[id]))
      }),
    )
    // Every six minutes, so that a day has more marks than fit.
    const runs = (name: string, from: number) =>
      Array.from({ length: 30 }, (_, i) =>
        recentRun(`${name}-${i}`, from - i / 10),
      )
    serveSchedules(
      [
        mockSchedule('a', 'first', { enabled: false }),
        mockSchedule('b', 'second', {
          enabled: false,
          tags: withReplacesTag([], 'a'),
        }),
        mockSchedule('c', 'same', {
          enabled: false,
          tags: withReplacesTag([], 'b'),
        }),
        mockSchedule('d', 'list', { tags: withReplacesTag([], 'c') }),
      ],
      {
        a: runs('a', 13),
        b: runs('b', 10),
        c: runs('c', 7),
        d: runs('d', 4),
      },
    )
    const screen = await renderWithRouter(<SchedulesSection />)
    await screen.getByRole('button', { name: '7 days' }).click()
    const changes = screen.getByRole('link', { name: /Workflow changed/ })
    await expect
      .element(changes.first())
      .toHaveAccessibleName(
        /Map Plot · ecmwf-base, Parameters: Mean sea level pressure \[Pa\] \(msl\) → 2 metre temperature \[K\] \(2t\)$/,
      )
    await expect
      .element(changes.first())
      .toHaveAttribute('href', '/execute/b-0')
    await expect
      .element(changes.last())
      .toHaveAccessibleName(
        /Map Plot · ecmwf-base, Parameters: Total precipitation \[m\] \(tp\) added$/,
      )
    await expect.element(changes.last()).toHaveAttribute('href', '/execute/d-0')
    expect(changes.elements()).toHaveLength(2)
  })

  it('says why there is no result', async () => {
    serveSchedules([mockSchedule('Fresh', 'def-007')], {})
    const screen = await renderWithRouter(<SchedulesSection />)
    await expect
      .element(screen.getByLabelText('No completed run yet'))
      .toBeVisible()
  })
})
