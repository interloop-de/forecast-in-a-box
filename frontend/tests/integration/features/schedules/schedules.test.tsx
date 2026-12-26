/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { HttpResponse, http } from 'msw'
import { I18nextProvider } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import {
  injectMockExecution,
  splitPlotExecution,
} from '@tests/../mocks/data/job.data'
import { worker } from '@tests/test-extend'
import {
  mockSchedule,
  mockScheduleRun,
  serveEditableSchedules,
  serveSchedules,
} from '@tests/utils/schedule-mocks'
import type { Locator } from 'vitest/browser'
import { API_ENDPOINTS } from '@/api/endpoints'
import { ScheduleDetailPage } from '@/features/schedules/components/ScheduleDetailPage'
import { ScheduleListPage } from '@/features/schedules/components/ScheduleListPage'
import i18n from '@/lib/i18n'
import { withReplacesTag } from '@/lib/system-tags'
import { showToast } from '@/lib/toast'

vi.mock('@/hooks/useMedia', () => ({ useMedia: () => true }))

const signedIn = vi.hoisted(() => ({
  authType: 'anonymous',
  user: undefined as { id: string } | undefined,
}))
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ authType: signedIn.authType, isAuthenticated: true }),
}))
vi.mock('@/hooks/useUser', () => ({
  useUser: () => ({ data: signedIn.user, isLoading: false }),
}))

async function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  })
  const root = createRootRoute({ component: () => <Outlet /> })
  const layout = createRoute({
    getParentRoute: () => root,
    id: '_authenticated',
    component: () => <Outlet />,
  })
  const router = createRouter({
    routeTree: root.addChildren([
      layout.addChildren([
        createRoute({
          getParentRoute: () => layout,
          path: '/schedules',
          component: ScheduleListPage,
        }),
        createRoute({
          getParentRoute: () => layout,
          path: '/schedules/$scheduleId',
          component: ScheduleDetailPage,
        }),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  const screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  )
  return Object.assign(screen, { router })
}

/** "Daily" took over from "old", which is switched off. */
const replacedPair = () => [
  mockSchedule('old', 'def-001', { enabled: false, display_name: 'Daily' }),
  mockSchedule('current', 'def-007', {
    display_name: 'Daily',
    created_at: '2026-12-10T00:00:00+00:00',
    tags: withReplacesTag(['europe'], 'old'),
  }),
]

const runsOfPair = {
  old: [mockScheduleRun('mon', '20')],
  current: [mockScheduleRun('tue', '21')],
}

/** Dialogs are unstyled here: their overlay would take a real click. */
async function clickInDialog(button: Locator) {
  await expect.element(button).toBeInTheDocument()
  ;(button.element() as HTMLElement).click()
}

describe('Schedules', () => {
  beforeEach(() => {
    signedIn.authType = 'anonymous'
    signedIn.user = undefined
    localStorage.clear()
  })

  it('draws the schedule in front of the workflow; a click edits its settings', async () => {
    serveEditableSchedules([
      mockSchedule('Paused', 'fable-001', { enabled: false }),
    ])
    worker.use(
      http.get(API_ENDPOINTS.fable.get, () =>
        HttpResponse.json({
          blueprint_id: 'fable-001',
          version: 1,
          display_name: 'Paused',
          display_description: '',
          tags: [],
          parent_id: null,
          created_at: '2026-12-01T00:00:00+00:00',
          updated_at: '2026-12-01T00:00:00+00:00',
          builder: {
            blocks: [
              {
                instance_id: 'source1',
                plugin: { store: 'ecmwf', local: 'ecmwf-base' },
                factory: 'operationalForecastSource',
                instance: { configuration_values: {}, input_ids: {} },
              },
            ],
          },
        }),
      ),
    )
    const screen = await renderAt('/schedules/Paused')
    const node = '[data-id="__schedule__"] button'
    await expect
      .poll(() => document.querySelector(node)?.textContent)
      .toMatch(/06:00.* · disabled$/)
    document.querySelector<HTMLElement>(node)!.click()
    await expect.element(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('shows the runs to come with their base times, and options no block knows', async () => {
    serveEditableSchedules([mockSchedule('Daily', 'fable-001')])
    const submitted: Array<string> = []
    worker.use(
      http.get(API_ENDPOINTS.fable.get, () =>
        HttpResponse.json({
          blueprint_id: 'fable-001',
          version: 1,
          display_name: 'Daily',
          display_description: '',
          tags: [],
          parent_id: null,
          created_at: '2026-12-01T00:00:00+00:00',
          updated_at: '2026-12-01T00:00:00+00:00',
          builder: {
            blocks: [
              {
                instance_id: 'source1',
                plugin: { store: 'ecmwf', local: 'ecmwf-base' },
                factory: 'operationalForecastSource',
                instance: {
                  configuration_values: {
                    base_time: '${submitDatetime | floor_day}',
                    gone_option: 'old',
                  },
                  input_ids: {},
                },
              },
            ],
          },
        }),
      ),
      http.put(API_ENDPOINTS.fable.expand, async ({ request }) => {
        const { local_glyphs } = (await request.json()) as {
          local_glyphs?: Record<string, string>
        }
        const time = local_glyphs?.submitDatetime
        if (time) submitted.push(time)
        return HttpResponse.json({
          global_errors: [],
          block_errors: {},
          possible_sources: [],
          possible_expansions: {},
          configuration_restrictions: {},
          resolved_configuration_options: {
            source1: { base_time: `${time?.slice(0, 10)}T00:00:00+00:00` },
          },
          missing_glyphs: {},
          block_output_qubes: {},
        })
      }),
    )
    const screen = await renderAt('/schedules/Daily')
    const mark = (name: RegExp) => screen.getByRole('img', { name })
    await expect.element(mark(/^Next run 2026-12-23 06:00/)).toBeInTheDocument()
    await expect
      .element(mark(/^Planned run 2026-12-25 06:00/))
      .toBeInTheDocument()
    // Asked for only once it is pointed at.
    expect(submitted).toEqual([])
    const planned = mark(/^Planned run 2026-12-24 06:00/)
    // Unstyled here, so it has no size to point at.
    Object.assign((planned.element() as HTMLElement).style, {
      display: 'block',
      width: '10px',
      height: '10px',
    })
    await planned.hover()
    await expect
      .element(screen.getByText('2026-12-24 00:00 UTC'))
      .toBeInTheDocument()
    expect(submitted).toEqual(['2026-12-24T06:00:00+00:00'])
    await expect.element(screen.getByText('gone_option')).toBeInTheDocument()
  })

  it('filters by state, also when the backend does not', async () => {
    serveEditableSchedules([
      mockSchedule('Active', 'def-001'),
      mockSchedule('Paused', 'def-007', { enabled: false }),
    ])
    const screen = await renderAt('/schedules')
    await expect
      .element(screen.getByRole('link', { name: 'Paused' }))
      .toBeVisible()
    await screen.getByRole('button', { name: 'Enabled', exact: true }).click()
    await expect
      .element(screen.getByRole('link', { name: 'Paused' }))
      .not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('link', { name: 'Active' }))
      .toBeVisible()
  })

  it('opens the comparison panel of a run from its menu', async () => {
    serveEditableSchedules(replacedPair(), runsOfPair)
    for (const run_id of ['mon', 'tue']) {
      injectMockExecution({
        ...splitPlotExecution,
        run_id,
        status: 'completed',
        created_at: `2026-12-${run_id === 'mon' ? 20 : 21}T06:00:00+00:00`,
      })
    }
    const { router, ...screen } = await renderAt('/schedules/current')
    const row = screen.getByTestId('run-row-tue')
    await expect.element(row).toBeVisible()
    row.element().scrollIntoView({ block: 'center' })
    await row.getByRole('button', { name: 'More options' }).click()
    await screen
      .getByRole('menuitem', { name: 'Compare with other runs' })
      .click()
    await expect
      .poll(() => router.state.location.href)
      .toBe('/execute/tue?panel=compare')
  })

  it('compares from the newest completed run', async () => {
    serveEditableSchedules(replacedPair(), {
      current: [
        mockScheduleRun('mon', '20'),
        mockScheduleRun('tue', '21'),
        mockScheduleRun('wed', '22', { status: 'failed' }),
      ],
    })
    const screen = await renderAt('/schedules/current')
    const button = screen.getByRole('button', { name: 'Compare runs' })
    await expect
      .element(button)
      .toHaveAttribute('href', '/execute/tue?panel=compare')
    await button.hover()
    await expect
      .element(screen.getByText(/^Opens the newest completed run/))
      .toBeInTheDocument()
  })

  it('says why a single run cannot be compared', async () => {
    serveEditableSchedules(replacedPair(), {
      current: [mockScheduleRun('mon', '20')],
    })
    const screen = await renderAt('/schedules/current')
    const button = screen.getByRole('button', { name: 'Compare runs' })
    await expect.element(button).toHaveAttribute('aria-disabled', 'true')
    await button.hover()
    await expect
      .element(screen.getByText('Two completed runs are needed to compare'))
      .toBeInTheDocument()
  })

  it('lists a replaced schedule and its successor as one', async () => {
    serveEditableSchedules(replacedPair(), runsOfPair)
    const screen = await renderAt('/schedules')
    await expect
      .element(screen.getByRole('link', { name: 'Daily' }))
      .toHaveAttribute('href', '/schedules/current')
    const marks = screen.getByRole('group', { name: 'Last runs' })
    await expect
      .element(marks.getByRole('link', { name: /2026-12-20 06:00/ }))
      .toHaveAttribute('href', '/execute/mon')
    await expect
      .element(marks.getByRole('link', { name: /Workflow changed/ }))
      .toHaveAttribute('href', '/execute/tue')
    expect(screen.getByText(/__fiab/).query()).toBeNull()
    await expect.element(screen.getByText('europe')).toBeVisible()
  })

  it('opens a disabled schedule, which has no next run', async () => {
    serveEditableSchedules([
      mockSchedule('Paused', 'def-007', { enabled: false }),
    ])
    worker.use(
      http.get(API_ENDPOINTS.schedule.nextRun, () =>
        HttpResponse.json('not scheduled currently'),
      ),
    )
    const screen = await renderAt('/schedules/Paused')
    await expect
      .element(screen.getByRole('heading', { name: 'Paused' }))
      .toBeVisible()
    await expect.element(screen.getByText('Disabled')).toBeVisible()
  })

  it('opens the workflow version that the schedule runs', async () => {
    serveEditableSchedules([
      mockSchedule('Daily', 'def-007', { blueprint_version: 3 }),
    ])
    const screen = await renderAt('/schedules/Daily')
    await expect
      .element(screen.getByRole('button', { name: 'Edit workflow' }))
      .toHaveAttribute(
        'href',
        '/configure?fableId=def-007&version=3&schedule=Daily',
      )
  })

  it('names how many runs the timeline shows when not all are loaded', async () => {
    serveSchedules(replacedPair(), runsOfPair)
    worker.use(
      http.get(API_ENDPOINTS.schedule.runs, ({ request }) => {
        const id = new URL(request.url).searchParams.get('experiment_id')
        const isCurrent = id === 'current'
        return HttpResponse.json({
          runs: isCurrent
            ? [mockScheduleRun('wed', '22'), mockScheduleRun('tue', '21')]
            : [mockScheduleRun('mon', '20')],
          total: isCurrent ? 5000 : 1,
          page: 1,
          page_size: 1000,
          total_pages: 1,
        })
      }),
    )
    const screen = await renderAt('/schedules/current')
    await expect
      .element(screen.getByRole('button', { name: 'Last 2 runs' }))
      .toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'All runs' }).query()).toBeNull()
  })

  it('changes the frequency in place', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    const screen = await renderAt('/schedules/Daily')
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await screen.getByLabelText(/Skip if delayed/).fill('5')
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
    await expect
      .poll(() => schedules.map((s) => s.max_acceptable_delay_hours))
      .toEqual([5])
  })

  it('renames by a successor that keeps the history', async () => {
    const schedules = serveEditableSchedules(
      [mockSchedule('Daily', 'def-007', { tags: ['europe'] })],
      { Daily: [mockScheduleRun('mon', '20')] },
    )
    const screen = await renderAt('/schedules/Daily')
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await screen.getByRole('textbox', { name: 'Name' }).fill('Morning')
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
    await expect
      .element(screen.getByRole('heading', { name: 'Morning' }))
      .toBeVisible()
    expect(schedules).toMatchObject([
      { experiment_id: 'Daily', enabled: false },
      {
        display_name: 'Morning',
        enabled: true,
        blueprint_id: 'def-007',
        cron_expr: '0 6 * * *',
        tags: expect.arrayContaining(withReplacesTag(['europe'], 'Daily')),
      },
    ])
    await expect.element(screen.getByText(/2026-12-20 06:00/)).toBeVisible()
  })

  it('disables in the settings, in place', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    const screen = await renderAt('/schedules/Daily')
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await clickInDialog(screen.getByRole('switch', { name: 'Enabled' }))
    // Only saving disables it.
    expect(schedules[0].enabled).toBe(true)
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
    await expect
      .poll(() => schedules)
      .toMatchObject([{ experiment_id: 'Daily', enabled: false }])
  })

  it.each([
    [true, false],
    [false, true],
    [false, false],
  ])(
    'renames and keeps what the switch says (%s to %s)',
    async (before, after) => {
      const schedules = serveEditableSchedules([
        mockSchedule('Daily', 'def-007', { enabled: before }),
      ])
      const screen = await renderAt('/schedules/Daily')
      await screen.getByRole('button', { name: 'Edit settings' }).click()
      await screen.getByRole('textbox', { name: 'Name' }).fill('Morning')
      if (before !== after) {
        await clickInDialog(screen.getByRole('switch', { name: 'Enabled' }))
      }
      await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
      await expect
        .poll(() => schedules)
        .toMatchObject([
          { experiment_id: 'Daily', enabled: false },
          { display_name: 'Morning', enabled: after },
        ])
    },
  )

  it('leaves all as it was when a rename that disables fails half-way', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, async ({ request }) => {
        const { experiment_id } = (await request.clone().json()) as {
          experiment_id: string
        }
        return experiment_id === 'Daily'
          ? HttpResponse.json({ detail: 'conflict' }, { status: 409 })
          : undefined
      }),
    )
    const screen = await renderAt('/schedules/Daily')
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await screen.getByRole('textbox', { name: 'Name' }).fill('Morning')
    await clickInDialog(screen.getByRole('switch', { name: 'Enabled' }))
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
    await expect
      .element(screen.getByText('The schedule was not changed'))
      .toBeVisible()
    expect(schedules).toMatchObject([{ experiment_id: 'Daily', enabled: true }])
  })

  /** Renames the schedule on its page. */
  async function rename(screen: Awaited<ReturnType<typeof renderAt>>) {
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await screen.getByRole('textbox', { name: 'Name' }).fill('Morning')
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
  }

  it('starts no run of a schedule that is created disabled', async () => {
    const schedules = serveEditableSchedules([
      mockSchedule('Daily', 'def-007', { enabled: false }),
    ])
    await rename(await renderAt('/schedules/Daily'))
    await expect.poll(() => schedules.at(-1)?.display_name).toBe('Morning')
    const created = schedules.at(-1) as unknown as {
      first_run_override: string
    }
    expect(Date.parse(created.first_run_override)).toBeGreaterThan(
      Date.now() + 300 * 86_400_000,
    )
  })

  it('lets only one of two changes of a disabled schedule through', async () => {
    const schedules = serveEditableSchedules([
      mockSchedule('Daily', 'def-007', { enabled: false }),
    ])
    worker.use(
      // The other change gets in while this one creates its schedule.
      http.put(API_ENDPOINTS.schedule.create, () => {
        schedules[0] = { ...schedules[0], experiment_version: 2 }
        return undefined
      }),
    )
    const screen = await renderAt('/schedules/Daily')
    await rename(screen)
    await expect
      .element(screen.getByText(/changed in the meantime/))
      .toBeInTheDocument()
    expect(schedules.map((s) => s.experiment_id)).toEqual(['Daily'])
  })

  it('goes on with the new schedule when the answer about it is lost', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    worker.use(
      http.put(API_ENDPOINTS.schedule.create, async ({ request }) => {
        const body = (await request.json()) as { blueprint_id: string }
        schedules.push(mockSchedule('made', body.blueprint_id, body))
        return HttpResponse.error()
      }),
    )
    await rename(await renderAt('/schedules/Daily'))
    await expect
      .poll(() => schedules)
      .toMatchObject([
        { experiment_id: 'Daily', enabled: false },
        { experiment_id: 'made', display_name: 'Morning', enabled: true },
      ])
    await expect.poll(() => document.querySelector('form')).toBeNull()
  })

  it('leaves the schedule of another change alone when its own was never made', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    worker.use(
      // The same change from another tab gets through, this one does not.
      http.put(API_ENDPOINTS.schedule.create, () => {
        schedules[0] = {
          ...schedules[0],
          enabled: false,
          experiment_version: 2,
        }
        schedules.push(
          mockSchedule('other-tab', 'def-007', {
            display_name: 'Morning',
            tags: withReplacesTag([], 'Daily'),
          }),
        )
        return HttpResponse.error()
      }),
    )
    const screen = await renderAt('/schedules/Daily')
    await rename(screen)
    await expect
      .element(screen.getByText('The schedule was not changed'))
      .toBeInTheDocument()
    expect(schedules).toMatchObject([
      { experiment_id: 'Daily', enabled: false },
      { experiment_id: 'other-tab', enabled: true },
    ])
  })

  it('keeps the old schedule when the new one was saved without a next run', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    worker.use(
      http.put(API_ENDPOINTS.schedule.create, async ({ request }) => {
        const body = (await request.json()) as { blueprint_id: string }
        schedules.push(mockSchedule('half', body.blueprint_id, body))
        return HttpResponse.json({ detail: 'cron failure' }, { status: 500 })
      }),
      http.get(API_ENDPOINTS.schedule.nextRun, () =>
        HttpResponse.json('not scheduled currently'),
      ),
    )
    const screen = await renderAt('/schedules/Daily')
    await rename(screen)
    await expect
      .element(screen.getByText('The schedule was not changed'))
      .toBeInTheDocument()
    expect(schedules).toMatchObject([{ experiment_id: 'Daily', enabled: true }])
  })

  it('holds back the first run until the old schedule is off', async () => {
    const schedules = serveEditableSchedules([
      mockSchedule('Daily', 'def-007', { cron_expr: '*/1 * * * *' }),
    ])
    const sent: Array<string> = []
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, async ({ request }) => {
        const body = (await request.clone().json()) as {
          experiment_id: string
          enabled: boolean
        }
        sent.push(`${body.experiment_id} ${body.enabled}`)
        return undefined
      }),
    )
    const start = Date.now()
    await rename(await renderAt('/schedules/Daily'))
    await expect.poll(() => document.querySelector('form')).toBeNull()
    const created = schedules.at(-1) as unknown as {
      first_run_override: string
    }
    expect(Date.parse(created.first_run_override)).toBeGreaterThan(
      start + 100_000,
    )
    // Then its runs are planned from the next minute on.
    expect(sent).toEqual(['Daily false', 'new-1 true'])
  })

  it('says so when the run held back cannot be planned', async () => {
    const schedules = serveEditableSchedules([
      mockSchedule('Daily', 'def-007', { cron_expr: '*/1 * * * *' }),
    ])
    const warning = vi.spyOn(showToast, 'warning')
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, async ({ request }) => {
        const body = (await request.clone().json()) as { experiment_id: string }
        return body.experiment_id === 'Daily' ? undefined : HttpResponse.error()
      }),
      http.get(API_ENDPOINTS.schedule.nextRun, () =>
        HttpResponse.json(new Date(Date.now() + 86_400_000).toISOString()),
      ),
    )
    await rename(await renderAt('/schedules/Daily'))
    await expect
      .poll(() => warning.mock.calls)
      .toEqual([['The next run may be skipped', expect.any(String)]])
    // The change itself stands.
    expect(schedules).toMatchObject([
      { experiment_id: 'Daily', enabled: false },
      { display_name: 'Morning', enabled: true },
    ])
    warning.mockRestore()
  })

  it('warns when another change may have replaced the schedule first', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, () => {
        schedules[0] = {
          ...schedules[0],
          enabled: false,
          experiment_version: 2,
        }
        schedules.push(
          mockSchedule('other-tab', 'def-007', {
            tags: withReplacesTag([], 'Daily'),
          }),
        )
        return HttpResponse.error()
      }),
    )
    const screen = await renderAt('/schedules/Daily')
    await rename(screen)
    await expect
      .element(screen.getByText(/could not be completed or undone/))
      .toBeInTheDocument()
    expect(schedules).toHaveLength(3)
  })

  it('does not undo a change that someone made to the new schedule', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, () => {
        schedules[1] = { ...schedules[1], experiment_version: 2 }
        return HttpResponse.json({ detail: 'conflict' }, { status: 409 })
      }),
    )
    const screen = await renderAt('/schedules/Daily')
    await rename(screen)
    await expect
      .element(screen.getByText(/could not be completed or undone/))
      .toBeInTheDocument()
    expect(schedules).toHaveLength(2)
  })

  it('sends only what was changed', async () => {
    serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    const sent: Array<unknown> = []
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, async ({ request }) => {
        sent.push(await request.clone().json())
        return undefined
      }),
    )
    const screen = await renderAt('/schedules/Daily')
    const save = async () => {
      await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
      await expect.poll(() => document.querySelector('form')).toBeNull()
    }
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await save()
    expect(sent).toEqual([])

    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await clickInDialog(screen.getByRole('switch', { name: 'Enabled' }))
    await save()
    expect(sent).toEqual([
      { experiment_id: 'Daily', version: 1, enabled: false },
    ])
  })

  it('finds a schedule on a later page of the list', async () => {
    worker.use(
      http.get(API_ENDPOINTS.schedule.list, ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page'))
        return HttpResponse.json({
          experiments: [mockSchedule(`page-${page}`, 'def-007')],
          total: 2,
          page,
          page_size: 1,
          total_pages: 2,
        })
      }),
    )
    const screen = await renderAt('/schedules/page-2')
    await expect
      .element(screen.getByRole('heading', { name: 'page-2' }))
      .toBeVisible()
  })

  it('goes on when only the answer of the last step is lost', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, () => {
        schedules[0] = {
          ...schedules[0],
          enabled: false,
          experiment_version: 2,
        }
        return HttpResponse.error()
      }),
    )
    await rename(await renderAt('/schedules/Daily'))
    await expect
      .poll(() => schedules)
      .toMatchObject([
        { experiment_id: 'Daily', enabled: false },
        { display_name: 'Morning', enabled: true },
      ])
    await expect.poll(() => document.querySelector('form')).toBeNull()
    expect(schedules).toHaveLength(2)
  })

  it.each([
    ['someone else', { id: 'admin' }, /^This schedule belongs to someone else/],
    ['nobody known', undefined, /^The page could not check whether/],
  ])('keeps the owner when it is %s', async (_, user, reason) => {
    signedIn.authType = 'authenticated'
    signedIn.user = user
    const schedules = serveEditableSchedules([
      mockSchedule('Daily', 'def-007', { user: 'ada' }),
    ])
    const screen = await renderAt('/schedules/Daily')
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await expect.element(screen.getByText(reason)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' }).query()).toBeNull()
    await clickInDialog(screen.getByRole('switch', { name: 'Enabled' }))
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
    await expect
      .poll(() => schedules)
      .toMatchObject([{ experiment_id: 'Daily', user: 'ada', enabled: false }])
  })

  it('takes the successor back when the old schedule stays on', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, () =>
        HttpResponse.json({ detail: 'conflict' }, { status: 409 }),
      ),
    )
    const screen = await renderAt('/schedules/Daily')
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await screen.getByRole('textbox', { name: 'Name' }).fill('Morning')
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
    await expect
      .element(screen.getByText('The schedule was not changed'))
      .toBeVisible()
    expect(schedules.map((s) => s.experiment_id)).toEqual(['Daily'])
  })

  it('deletes a schedule together with the ones it took over from', async () => {
    const schedules = serveEditableSchedules(replacedPair(), runsOfPair)
    const screen = await renderAt('/schedules/current')
    await screen.getByRole('button', { name: 'Delete schedule' }).click()
    await clickInDialog(
      screen
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Delete schedule' }),
    )
    await expect.poll(() => schedules.length).toBe(0)
    await expect.element(screen.getByText('No schedules yet')).toBeVisible()
  })

  it('keeps a schedule of someone else that a tag names', async () => {
    const [old, current] = replacedPair()
    const schedules = serveEditableSchedules([
      { ...old, user: 'ada' },
      { ...current, user: 'grace' },
    ])
    const screen = await renderAt('/schedules/current')
    await screen.getByRole('button', { name: 'Delete schedule' }).click()
    await clickInDialog(
      screen
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Delete schedule' }),
    )
    await expect
      .poll(() => schedules.map((s) => s.experiment_id))
      .toEqual(['old'])
  })

  it('does not overwrite a change made while the dialog was open', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    const screen = await renderAt('/schedules/Daily')
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await screen.getByRole('textbox', { name: 'Name' }).fill('Morning')
    schedules[0] = {
      ...schedules[0],
      cron_expr: '0 12 * * *',
      experiment_version: 2,
    }
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
    await expect
      .element(screen.getByText(/changed in the meantime/))
      .toBeInTheDocument()
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Morning')
    expect(schedules.map((s) => s.cron_expr)).toEqual(['0 12 * * *'])
  })

  it('says when a failed change could not be undone', async () => {
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'def-007')])
    const fail = () => HttpResponse.json({ detail: 'down' }, { status: 500 })
    worker.use(
      http.post(API_ENDPOINTS.schedule.update, fail),
      http.post(API_ENDPOINTS.schedule.delete, fail),
    )
    const screen = await renderAt('/schedules/Daily')
    await screen.getByRole('button', { name: 'Edit settings' }).click()
    await screen.getByRole('textbox', { name: 'Name' }).fill('Morning')
    await clickInDialog(screen.getByRole('button', { name: 'Save settings' }))
    await expect
      .element(screen.getByText(/Both the old and the new schedule may be/))
      .toBeInTheDocument()
    expect(schedules).toHaveLength(2)
  })

  it('tells a failed load from a schedule that does not exist', async () => {
    worker.use(
      http.get(API_ENDPOINTS.schedule.list, () =>
        HttpResponse.json({ detail: 'down' }, { status: 500 }),
      ),
    )
    const screen = await renderAt('/schedules/Daily')
    await expect
      .element(screen.getByText(/The schedule could not be loaded/))
      .toBeVisible()
    expect(screen.getByText('Schedule not found').query()).toBeNull()
  })

  it('says when the runs could not be loaded', async () => {
    serveSchedules([mockSchedule('Daily', 'def-007')], {})
    worker.use(
      http.get(API_ENDPOINTS.schedule.runs, () =>
        HttpResponse.json({ detail: 'down' }, { status: 500 }),
      ),
    )
    const screen = await renderAt('/schedules/Daily')
    await expect
      .poll(
        () =>
          screen.getByText('The runs could not be loaded').elements().length,
      )
      .toBe(2)
    expect(screen.getByText('No runs yet').query()).toBeNull()
  })
})
