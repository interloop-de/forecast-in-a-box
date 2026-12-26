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
import { describe, expect, it } from 'vitest'
import { worker } from '@tests/test-extend'
import { renderWithRouter } from '@tests/utils/render'
import {
  mockSchedule,
  mockScheduleRun,
  serveSchedules,
} from '@tests/utils/schedule-mocks'
import type { Locator } from 'vitest/browser'
import { API_ENDPOINTS } from '@/api/endpoints'
import { ScheduleStatCard } from '@/features/dashboard/components/ScheduleStatCard'

const textOf = (locator: Locator) => () => locator.element().textContent

describe('ScheduleStatCard', () => {
  it('counts the schedules and lists them on a click', async () => {
    serveSchedules(
      [
        mockSchedule('Broken', 'bp-1'),
        mockSchedule('Recovered', 'bp-2'),
        mockSchedule('Paused', 'bp-3', { enabled: false }),
      ],
      {
        // A stopped run says nothing about the schedule.
        Broken: [
          mockScheduleRun('b1', '19', { status: 'failed' }),
          mockScheduleRun('b2', '20', { status: 'stopped' }),
        ],
        Recovered: [
          mockScheduleRun('r1', '19', { status: 'failed' }),
          mockScheduleRun('r2', '20'),
        ],
        Paused: [mockScheduleRun('p1', '19', { status: 'failed' })],
      },
    )
    const screen = await renderWithRouter(<ScheduleStatCard />)
    const card = screen.getByRole('button')
    await expect.poll(textOf(card)).toContain('2 enabled1 last run failed')
    await expect.poll(textOf(card)).toMatch(/next .* · 1 disabled/)

    await card.click()
    const broken = screen.getByRole('link', { name: /Broken/ })
    await expect.element(broken).toHaveAttribute('href', '/schedules/Broken')
    await expect.poll(textOf(broken)).toContain('Last run failed')
    await expect
      .poll(textOf(screen.getByRole('link', { name: /Recovered/ })))
      .not.toContain('Last run failed')
    await expect
      .poll(textOf(screen.getByRole('link', { name: /Paused/ })))
      .toMatch(/disabled$/)
  })

  it('says when all are disabled, and when there are none', async () => {
    serveSchedules([mockSchedule('Paused', 'bp-3', { enabled: false })], {})
    const off = await renderWithRouter(<ScheduleStatCard />)
    await expect
      .poll(textOf(off.getByRole('button')))
      .toContain('0 enabled1 disabled')
    await off.unmount()

    serveSchedules([], {})
    const none = await renderWithRouter(<ScheduleStatCard />)
    await expect.poll(textOf(none.getByRole('button'))).toContain('None yet')
  })

  it('does not take unreadable schedules for none', async () => {
    worker.use(
      http.get(API_ENDPOINTS.schedule.list, () =>
        HttpResponse.json({ detail: 'broken' }, { status: 400 }),
      ),
    )
    const screen = await renderWithRouter(<ScheduleStatCard />)
    await expect
      .poll(textOf(screen.getByRole('button')))
      .toContain('The schedules could not be loaded')
  })
})
