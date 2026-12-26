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
 * RunDetailPage Integration Tests
 *
 * Tests the execution detail page with MSW-mocked API:
 * - Renders job status header with name, status badge, progress bar
 * - Tab switching between outputs, logs, specification
 * - Error state for nonexistent jobs
 */

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HttpResponse, http } from 'msw'
import { strToU8, zipSync } from 'fflate'
import { I18nextProvider } from 'react-i18next'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import {
  getExecution,
  injectMockAttempt,
  injectMockExecution,
  mixedAvailabilityExecution,
  opaqueMimeExecution,
  resetJobsState,
  resolvedConfigExecution,
  splitPlotExecution,
} from '@tests/../mocks/data/job.data'
import { resetLensState } from '@tests/../mocks/data/lens.data'
import { worker } from '@tests/test-extend'
import {
  mockSchedule,
  mockScheduleRun,
  serveSchedules,
} from '@tests/utils/schedule-mocks'
import type { AuthContextValue } from '@/features/auth/AuthContext'
import { API_ENDPOINTS } from '@/api/endpoints'
import { AuthContext } from '@/features/auth/AuthContext'
import { RunDetailPage } from '@/features/executions/components/RunDetailPage'
import i18n from '@/lib/i18n'
import { showToast } from '@/lib/toast'

vi.mock('@/hooks/useMedia', () => ({
  useMedia: () => true,
}))

const anonymousAuth: AuthContextValue = {
  isLoading: false,
  isAuthenticated: true,
  authType: 'anonymous',
  signIn: () => {},
  signOut: () => Promise.resolve(),
}

async function renderDetailPage(jobId: string, search = '') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  })

  const rootRoute = createRootRoute({ component: () => <Outlet /> })

  // Layout route matching the _authenticated prefix used by useParams
  const authenticatedRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_authenticated',
    component: () => <Outlet />,
  })

  const detailRoute = createRoute({
    getParentRoute: () => authenticatedRoute,
    path: '/execute/$jobId',
    component: () => (
      <AuthContext.Provider value={anonymousAuth}>
        <RunDetailPage />
      </AuthContext.Provider>
    ),
  })

  const routeTree = rootRoute.addChildren([
    authenticatedRoute.addChildren([detailRoute]),
  ])
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: [`/execute/${jobId}${search}`],
    }),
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

/** The timeline that opens from a button in the plot viewer. */
const runPicker = () =>
  page
    .getByRole('dialog')
    .filter({ has: page.getByRole('group', { name: 'Time range' }) })

/** Unstyled, a mark on the timeline has no size to click on. */
async function pickRun(name: string | RegExp) {
  const mark = runPicker().getByRole('button', { name })
  await expect.element(mark).toBeInTheDocument()
  ;(mark.element() as HTMLElement).click()
}

/** A start time with the name its mark gets on a timeline. */
function hoursAgo(hours: number) {
  const at = Math.floor(Date.now() / 60_000) * 60_000 - hours * 3_600_000
  const iso = new Date(at).toISOString()
  return { iso, name: new RegExp(`^${iso.slice(0, 16).replace('T', ' ')}`) }
}

describe('RunDetailPage Integration', () => {
  beforeEach(() => {
    resetJobsState()
  })

  describe('rendering', () => {
    it('renders the job ID in the header', async () => {
      const screen = await renderDetailPage('job-completed-001')
      await expect.element(screen.getByText('job-completed-001')).toBeVisible()
    })

    it('renders status badge for completed job', async () => {
      const screen = await renderDetailPage('job-completed-001')
      await expect
        .element(screen.getByText('Completed', { exact: true }))
        .toBeVisible()
    })

    it('renders status badge for running job', async () => {
      const screen = await renderDetailPage('job-running-002')
      await expect
        .element(screen.getByText('Running', { exact: true }))
        .toBeVisible()
    })

    it('renders Untitled run when fable lookup fails', async () => {
      const screen = await renderDetailPage('job-completed-001')
      await expect.element(screen.getByText('Untitled run')).toBeVisible()
    })
  })

  describe('tabs', () => {
    it('renders tab buttons', async () => {
      const screen = await renderDetailPage('job-completed-001')

      await expect
        .element(screen.getByRole('tab', { name: 'Outputs' }))
        .toBeVisible()
      await expect.element(screen.getByText('Logs')).toBeVisible()
      await expect.element(screen.getByText('Specification')).toBeVisible()
    })

    it('defaults to outputs tab', async () => {
      const screen = await renderDetailPage('job-completed-001')
      await expect
        .element(screen.getByRole('tab', { name: 'Outputs' }))
        .toBeVisible()
    })
  })

  describe('actions', () => {
    it('renders restart button', async () => {
      const screen = await renderDetailPage('job-completed-001')
      await expect
        .element(screen.getByRole('button', { name: 'Restart' }))
        .toBeVisible()
    })

    it('renders three-dots menu', async () => {
      const screen = await renderDetailPage('job-completed-001')
      // The MoreVertical icon button should be present
      const buttons = screen.getByRole('button')
      await expect.element(buttons.first()).toBeVisible()
    })
  })

  describe('stop (ecmwf#770)', () => {
    // Unstyled browser tests: keep the dialog above Base UI's fixed backdrop.
    beforeAll(() => {
      const style = document.createElement('style')
      style.textContent =
        '[data-slot="alert-dialog-content"]{position:fixed;z-index:50}'
      document.head.appendChild(style)
    })

    async function confirmStop(
      screen: Awaited<ReturnType<typeof renderDetailPage>>,
    ) {
      await screen.getByRole('button', { name: 'Stop', exact: true }).click()
      await expect
        .element(
          screen
            .getByRole('alertdialog')
            .getByText(/Outputs produced so far are kept/),
        )
        .toBeVisible()
      await screen.getByRole('button', { name: 'Stop run' }).click()
    }

    it('stops a running run and settles on Stopped', async () => {
      const screen = await renderDetailPage('job-running-002')
      await confirmStop(screen)

      // Transparent at once: the status and the button say it is stopping.
      await expect
        .element(screen.getByText('Stopping', { exact: true }))
        .toBeVisible()
      await expect
        .element(screen.getByRole('button', { name: 'Stopping…' }))
        .toBeDisabled()

      // Settled: neutral notice, and the run can be restarted.
      await expect
        .element(screen.getByText('Stopped', { exact: true }))
        .toBeVisible()
      await expect
        .element(screen.getByText(/Outputs produced before the stop are kept/))
        .toBeVisible()
      await expect
        .element(screen.getByRole('button', { name: 'Restart' }))
        .toBeVisible()
    })

    it('keeps Stopping while the busy gateway reads it as unknown', async () => {
      const screen = await renderDetailPage('job-running-002')
      await confirmStop(screen)
      await expect
        .element(screen.getByText('Stopping', { exact: true }))
        .toBeVisible()

      // The backend answers `unknown` while the gateway executes the stop.
      const run = getExecution('job-running-002')!
      injectMockExecution({ ...run, status: 'unknown' })
      await new Promise((resolve) => setTimeout(resolve, 3500))
      await expect
        .element(screen.getByText('Stopping', { exact: true }))
        .toBeVisible()
      expect(
        screen.getByText('Unknown', { exact: true }).elements(),
      ).toHaveLength(0)

      injectMockExecution({ ...run, status: 'stopped' })
      await expect
        .element(screen.getByText('Stopped', { exact: true }))
        .toBeVisible()
    })

    it('offers no Stop on a finished run', async () => {
      const screen = await renderDetailPage('job-completed-001')
      await expect
        .element(screen.getByRole('button', { name: 'Restart' }))
        .toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Stop', exact: true }).elements(),
      ).toHaveLength(0)
    })

    it('offers no Delete on an active run', async () => {
      const screen = await renderDetailPage('job-running-002')
      await screen.getByRole('button', { name: 'More options' }).click()
      await expect
        .element(screen.getByRole('menuitem', { name: 'Edit workflow' }))
        .toBeInTheDocument()
      expect(
        screen.getByRole('menuitem', { name: 'Delete' }).elements(),
      ).toHaveLength(0)
      await userEvent.keyboard('{Escape}')
    })

    it('keeps Delete on a finished run', async () => {
      const screen = await renderDetailPage('job-completed-001')
      await screen.getByRole('button', { name: 'More options' }).click()
      await expect
        .element(screen.getByRole('menuitem', { name: 'Delete' }))
        .toBeInTheDocument()
      await userEvent.keyboard('{Escape}')
    })

    it('reports calmly when the run finished before the stop', async () => {
      const info = vi.spyOn(showToast, 'info')
      const error = vi.spyOn(showToast, 'error')
      const screen = await renderDetailPage('job-running-002')
      await screen.getByRole('button', { name: 'Stop', exact: true }).click()
      // It completes while the dialog is open: the backend answers 409.
      injectMockExecution({
        ...getExecution('job-running-002')!,
        status: 'completed',
      })
      await screen.getByRole('button', { name: 'Stop run' }).click()

      await expect
        .poll(() => info.mock.calls.flat())
        .toContain('The run had already finished.')
      expect(error).not.toHaveBeenCalled()
      await expect
        .element(screen.getByText('Completed', { exact: true }))
        .toBeVisible()
      info.mockRestore()
      error.mockRestore()
    })
  })

  describe('schedule series', () => {
    /** Three runs of one schedule; the oldest was restarted last. */
    function daily() {
      for (const id of ['mon', 'tue', 'wed']) {
        injectMockExecution({
          ...splitPlotExecution,
          run_id: id,
          status: 'completed',
        })
      }
      serveSchedules(
        [
          // Same workflow, but it never started this run.
          mockSchedule('Other', 'def-007'),
          mockSchedule('Daily', 'def-007'),
        ],
        {
          Daily: [
            mockScheduleRun('mon', '20', {
              attempt_count: 2,
              created_at: '2026-12-22T09:00:00+00:00',
            }),
            mockScheduleRun('wed', '22', {}, 3),
            mockScheduleRun('tue', '21', { status: 'failed' }),
          ],
        },
      )
    }

    it('names the schedule that started the run and steps in slot order', async () => {
      daily()
      const { router, ...screen } = await renderDetailPage(
        'wed',
        '?groupBy=param&attempt=1',
      )
      const line = screen.getByRole('group', { name: 'Runs of this schedule' })
      await expect
        .element(line.getByRole('link', { name: /^Daily · Every/ }))
        .toBeVisible()
      await expect
        .element(line.getByRole('img', { name: 'Schedule' }))
        .toBeInTheDocument()
      await expect.element(line.getByText(/started 3 min later/)).toBeVisible()
      // Tooltips open on focus by keyboard only.
      await userEvent.keyboard('{Escape}')
      ;(
        line
          .getByRole('link', { name: /^Daily · Every/ })
          .element() as HTMLElement
      ).focus()
      await expect
        .element(screen.getByText(/^Next run 2026-12-23/))
        .toBeInTheDocument()
      await expect
        .element(line.getByLabelText('Next run of this schedule'))
        .toHaveAttribute('aria-disabled', 'true')

      // Tuesday is before Wednesday, though Monday was started later.
      await line
        .getByRole('link', { name: 'Previous run of this schedule' })
        .click()
      await expect
        .poll(() => router.state.location.pathname)
        .toBe('/execute/tue')
      expect(router.state.location.search).toEqual({ groupBy: 'param' })
    })

    it('steps back to the first run and no further', async () => {
      daily()
      const { router, ...screen } = await renderDetailPage('tue')
      const line = screen.getByRole('group', { name: 'Runs of this schedule' })
      const previous = line.getByLabelText('Previous run of this schedule')
      await expect.element(previous).toHaveAttribute('href', '/execute/mon')
      await previous.click()
      await expect
        .poll(() => router.state.location.pathname)
        .toBe('/execute/mon')
      await expect.element(previous).toHaveAttribute('aria-disabled', 'true')
    })

    it('keeps the page and the timeline in place while another run opens', async () => {
      daily()
      let open = () => {}
      const held = new Promise<void>((resolve) => (open = resolve))
      worker.use(
        http.get(API_ENDPOINTS.job.get, async ({ request }) => {
          const id = new URL(request.url).searchParams.get('run_id')
          if (id === 'mon') await held
        }),
      )
      const screen = await renderDetailPage('wed')
      const line = screen.getByRole('group', { name: 'Runs of this schedule' })
      const mark = (day: string) =>
        line.getByRole('link', { name: new RegExp(`^2026-12-${day} 06:00`) })
      await expect.element(mark('22')).toHaveAttribute('aria-current', 'page')
      const order = () =>
        line
          .getByRole('link', { name: /^2026/ })
          .elements()
          .map((el) => el.getAttribute('href'))
      const before = order()

      // Unstyled, the mark has no size to click on.
      ;(mark('20').element() as HTMLElement).click()
      // Marked at once, though the page still shows Wednesday.
      await expect.element(mark('20')).toHaveAttribute('aria-current', 'page')
      await expect
        .element(screen.getByText('wed', { exact: true }))
        .toBeInTheDocument()
      expect(order()).toEqual(before)

      open()
      await expect
        .element(screen.getByText('mon', { exact: true }))
        .toBeInTheDocument()
      expect(order()).toEqual(before)
    })

    it('compares with a completed run once it is picked', async () => {
      daily()
      const { router, ...screen } = await renderDetailPage('wed')
      await screen
        .getByRole('button', { name: 'Compare with other runs' })
        .click()
      const panel = screen.getByRole('region', {
        name: 'Compare this run with',
      })
      const mark = (day: string) =>
        panel.getByRole('button', { name: new RegExp(`^2026-12-${day} 06:00`) })
      // Wednesday is on side A, and Tuesday failed.
      await expect.element(mark('22')).toHaveAttribute('aria-pressed', 'true')
      await expect.element(mark('21')).toHaveAttribute('aria-disabled', 'true')
      ;(mark('21').element() as HTMLElement).click()
      await expect.element(mark('20')).toHaveAttribute('aria-pressed', 'false')
      await expect.element(panel.getByText('No run picked yet')).toBeVisible()
      await expect
        .element(panel.getByRole('button', { name: 'Compare plots' }))
        .toHaveAttribute('aria-disabled', 'true')

      ;(mark('20').element() as HTMLElement).click()
      await expect
        .element(
          panel
            .getByRole('group', { name: 'Run B' })
            .getByText(/Scheduled for 2026-12-20 06:00/),
        )
        .toBeVisible()
      await panel.getByRole('button', { name: 'Compare plots' }).click()
      await expect
        .poll(() => router.state.location.search)
        .toMatchObject({ panel: 'compare', compare: 'mon' })
      await expect.element(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('takes another run from the timeline, and keeps the one chosen in the viewer', async () => {
      const bases = { tue: '19', wed: '20', thu: '20' }
      for (const [run_id, day] of Object.entries(bases)) {
        injectMockExecution({
          ...splitPlotExecution,
          run_id,
          status: 'completed',
          resolution: {
            source: { base_time: `2026-12-${day}T00:00:00+00:00` },
          },
        })
      }
      serveSchedules([mockSchedule('Daily', 'def-007')], {
        Daily: [
          mockScheduleRun('tue', '21'),
          mockScheduleRun('wed', '22'),
          mockScheduleRun('thu', '23'),
        ],
      })
      const { router, ...screen } = await renderDetailPage(
        'thu',
        '?panel=compare',
      )
      const panel = screen.getByRole('region', {
        name: 'Compare this run with',
      })
      const mark = (day: string) =>
        panel.getByRole('button', { name: new RegExp(`^2026-12-${day} 06:00`) })
      const isPicked = (day: string) =>
        expect.element(mark(day)).toHaveAttribute('aria-pressed', 'true')
      await expect.element(mark('22')).toBeInTheDocument()
      // Unstyled, the mark has no size to click on.
      ;(mark('22').element() as HTMLElement).click()
      await isPicked('22')
      await expect.element(mark('21')).toHaveAttribute('aria-pressed', 'false')

      await panel
        .getByRole('button', { name: 'Compare with the run before' })
        .click()
      await isPicked('21')
      await panel.getByRole('button', { name: 'Compare plots' }).click()
      // Opens on a plot that both runs have.
      await expect
        .poll(() => router.state.location.search)
        .toEqual({
          panel: 'compare',
          with: 'tue',
          compare: 'tue',
          plot: 'map_plot:4b',
        })

      // A run chosen in the viewer stays picked once it closes.
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^Run on side B/ })
        .click()
      await pickRun(/^2026-12-22 06:00/)
      await expect
        .poll(() => router.state.location.search)
        .toMatchObject({ compare: 'wed' })
      await userEvent.keyboard('{Escape}')
      await expect
        .poll(() => router.state.location.search)
        .toEqual({ panel: 'compare', with: 'wed' })
      await isPicked('22')
    })

    it('offers the completed runs of the schedule in the plot viewer', async () => {
      daily()
      const { router, ...screen } = await renderDetailPage('wed')
      await expect
        .element(screen.getByRole('group', { name: 'Runs of this schedule' }))
        .toBeVisible()
      await screen.getByRole('button', { name: 'View' }).first().click()
      await screen
        .getByRole('button', { name: 'Compare with another attempt or run' })
        .click()
      const failed = runPicker().getByRole('button', {
        name: /^2026-12-21 06:00/,
      })
      await expect.element(failed).toHaveAttribute('aria-disabled', 'true')
      await pickRun(/^2026-12-20 06:00/)
      await expect
        .poll(() => router.state.location.search)
        .toMatchObject({ compare: 'mon' })
    })

    it('edits the schedule, or a variation without it', async () => {
      daily()
      const screen = await renderDetailPage('wed')
      await expect
        .element(screen.getByRole('link', { name: /^Daily · Every/ }))
        .toBeVisible()
      await screen.getByRole('button', { name: 'Edit workflow' }).click()
      await expect
        .poll(() => screen.router.state.location.search)
        .toMatchObject({ fableId: 'def-007', schedule: 'Daily' })
      screen.router.history.back()
      await screen
        .getByRole('button', { name: 'More ways to use this workflow' })
        .click()
      await screen.getByRole('menuitem', { name: /Try a variation/ }).click()
      await expect
        .poll(() => screen.router.state.location.search)
        .toEqual({ fableId: 'def-007', version: 1 })
    })

    it('says that no schedule started the run', async () => {
      daily()
      const screen = await renderDetailPage('job-completed-001')
      await expect
        .element(screen.getByText('Single run', { exact: true }))
        .toBeVisible()
      expect(
        screen.getByRole('group', { name: 'Runs of this schedule' }).query(),
      ).toBeNull()
    })
  })

  describe('attempts', () => {
    const twoAttempts = () =>
      injectMockExecution({
        ...getExecution('job-completed-001')!,
        attempt_count: 2,
      })

    it('shows an earlier attempt from the address and locks the actions', async () => {
      twoAttempts()
      const screen = await renderDetailPage('job-completed-001', '?attempt=1')
      await expect
        .element(screen.getByRole('button', { name: 'Viewing attempt 1 of 2' }))
        .toBeVisible()
      await expect
        .element(screen.getByText('Failed', { exact: true }))
        .toBeVisible()
      await expect
        .element(screen.getByRole('button', { name: 'Restart', exact: true }))
        .toHaveAttribute('aria-disabled', 'true')
      // The failed attempt's banner offers no restart either.
      expect(
        screen.getByRole('button', { name: 'Restart run' }).query(),
      ).toBeNull()
    })

    it('switches between attempts and keeps the choice in the address', async () => {
      twoAttempts()
      const screen = await renderDetailPage('job-completed-001')
      await expect
        .element(screen.getByText('Completed', { exact: true }))
        .toBeVisible()

      await screen.getByRole('button', { name: 'Show attempt 1' }).click()
      await expect
        .element(screen.getByText('Failed', { exact: true }))
        .toBeVisible()
      expect(screen.router.state.location.search).toMatchObject({ attempt: 1 })

      await screen.getByRole('button', { name: 'Back to latest' }).click()
      await expect
        .element(screen.getByText('Completed', { exact: true }))
        .toBeVisible()
      expect(screen.router.state.location.search).not.toHaveProperty('attempt')
      await expect
        .element(screen.getByRole('button', { name: 'Restart', exact: true }))
        .toBeEnabled()
    })

    it('reads the outputs of the attempt on screen', async () => {
      twoAttempts()
      const asked: Array<string | null> = []
      const record = ({ request }: { request: Request }) => {
        const url = new URL(request.url)
        if (url.pathname.endsWith('/outputContent')) {
          asked.push(url.searchParams.get('attempt_count'))
        }
      }
      worker.events.on('request:start', record)
      try {
        const screen = await renderDetailPage('job-completed-001', '?attempt=1')
        await expect
          .element(
            screen.getByRole('button', { name: 'Viewing attempt 1 of 2' }),
          )
          .toBeVisible()
        await expect.poll(() => asked.length).toBeGreaterThan(0)
        expect(new Set(asked)).toEqual(new Set(['1']))
      } finally {
        worker.events.removeListener('request:start', record)
      }
    })
    /** Requests to `path`, as the attempt each one named. */
    function recordAttempts(path: string) {
      const asked: Array<string | null> = []
      const record = ({ request }: { request: Request }) => {
        const url = new URL(request.url)
        if (!url.pathname.endsWith(path)) return
        if (request.method === 'GET') {
          asked.push(url.searchParams.get('attempt_count'))
        } else {
          void request
            .clone()
            .json()
            .then((body: { attempt_count: number }) =>
              asked.push(String(body.attempt_count)),
            )
        }
      }
      worker.events.on('request:start', record)
      return {
        asked,
        stop: () => worker.events.removeListener('request:start', record),
      }
    }

    /** Split-plot run on attempt 2; attempt 1 failed before msl step 12. */
    function twoPlotAttempts() {
      injectMockExecution({ ...splitPlotExecution, attempt_count: 2 })
      injectMockAttempt({
        ...splitPlotExecution,
        status: 'failed',
        outputs: {
          ...splitPlotExecution.outputs,
          'map_plot:1a': {
            ...splitPlotExecution.outputs!['map_plot:1a'],
            is_available: false,
          },
        },
      })
    }

    type Screen = Awaited<ReturnType<typeof renderDetailPage>>
    /** A fact in the head of a side. */
    const shownOn = (
      screen: Pick<Screen, 'getByRole'>,
      side: 'A' | 'B',
      text: string,
    ) =>
      screen
        .getByRole('group', { name: `Side ${side}`, exact: true })
        .getByText(text, { exact: true })
    /** A thumbnail below a side. */
    const thumbnail = (
      screen: Pick<Screen, 'getByRole'>,
      side: 'A' | 'B',
      step: number,
    ) =>
      screen
        .getByRole('group', { name: `Steps of side ${side}` })
        .getByRole('navigation')
        .getByRole('button', { name: new RegExp(`step ${step}$`) })

    async function openCompare(
      screen: Awaited<ReturnType<typeof renderDetailPage>>,
    ) {
      await screen.getByRole('button', { name: 'View' }).first().click()
      await screen
        .getByRole('button', { name: 'Compare with another attempt or run' })
        .click()
      await runPicker()
        .getByRole('button', { name: 'Attempt 1', exact: true })
        .click()
    }

    it('compares a plot with the same plot of another attempt', async () => {
      twoPlotAttempts()
      const plots = recordAttempts('/outputContent')
      try {
        const screen = await renderDetailPage('job-split-007')
        await openCompare(screen)
        await expect
          .element(
            screen.getByRole('img', {
              name: 'Attempt 2 · map_plot · msl · step 0',
            }),
          )
          .toBeInTheDocument()
        await expect
          .element(
            screen.getByRole('img', {
              name: 'Attempt 1 · map_plot · msl · step 0',
            }),
          )
          .toBeInTheDocument()
        expect(new Set(plots.asked)).toEqual(new Set(['1', '2']))

        // The arrows belong to the open timeline, not to the outputs.
        await screen.getByRole('button', { name: /^Run on side B/ }).click()
        await expect.element(runPicker()).toBeVisible()
        await userEvent.keyboard('{ArrowRight}{Escape}')
        await expect.poll(() => runPicker().query()).toBeNull()
        await expect.element(shownOn(screen, 'A', 'step 0')).toBeVisible()
        // Attempt 1 has no step 12, so both sides go on to step 24.
        await userEvent.keyboard('{ArrowRight}')
        await expect.element(shownOn(screen, 'A', 'step 24')).toBeVisible()
        await expect.element(shownOn(screen, 'B', 'step 24')).toBeVisible()
      } finally {
        plots.stop()
      }
    })

    it('takes only plots for side B', async () => {
      const outputs = splitPlotExecution.outputs!
      injectMockExecution({ ...splitPlotExecution, attempt_count: 2 })
      injectMockAttempt({
        ...splitPlotExecution,
        outputs: {
          ...outputs,
          'map_plot:1a': {
            ...outputs['map_plot:1a'],
            mime_type: 'application/pdf',
          },
        },
      })
      const screen = await renderDetailPage('job-split-007')
      await openCompare(screen)
      await expect.element(thumbnail(screen, 'B', 24).first()).toBeVisible()
      expect(
        screen
          .getByRole('group', { name: 'Steps of side B' })
          .getByRole('button', { name: /msl.*step 12$/ })
          .query(),
      ).toBeNull()
    })

    it('compares an earlier attempt with what that attempt used', async () => {
      const base = (day: string) => ({
        source: { base_time: `2026-12-${day}T00:00:00+00:00` },
      })
      dayEarlierRun()
      injectMockExecution({
        ...splitPlotExecution,
        attempt_count: 2,
        resolution: base('20'),
      })
      injectMockAttempt({
        ...splitPlotExecution,
        status: 'failed',
        resolution: base('19'),
      })
      const screen = await renderDetailPage(
        'job-split-007',
        '?attempt=1&panel=compare&with=job-split-earlier',
      )
      const facts = screen.getByRole('group', { name: 'Run A' })
      await expect.element(facts.getByText('2026-12-19 00:00')).toBeVisible()
      await screen.getByRole('button', { name: 'Compare on the map' }).hover()
      await expect
        .element(screen.getByText(/^The map reads the latest attempt only/))
        .toBeInTheDocument()

      await screen.getByRole('button', { name: 'Compare plots' }).click()
      await expect
        .element(
          screen.getByRole('img', { name: /2026-12-19 .*· msl · step 0$/ }),
        )
        .toBeInTheDocument()
      await expect
        .element(
          screen.getByRole('img', { name: /2026-12-18 .*· msl · step 24$/ }),
        )
        .toBeInTheDocument()
    })

    it('flips between the two attempts in the flicker layout', async () => {
      twoPlotAttempts()
      const screen = await renderDetailPage('job-split-007')
      await openCompare(screen)
      await screen.getByRole('button', { name: 'Flicker' }).click()
      // One letter in each head, one more on the plot.
      const letters = () =>
        ['A', 'B'].map(
          (slot) =>
            screen
              .getByRole('dialog')
              .getByRole('img', { name: `Side ${slot}`, exact: true })
              .elements().length,
        )
      await expect.poll(letters).toEqual([2, 1])
      await userEvent.keyboard('f')
      await expect.poll(letters).toEqual([1, 2])
    })

    /** The split run again, issued a day earlier. */
    function dayEarlierRun() {
      const base = (day: string) => ({
        source: { base_time: `2026-12-${day}T00:00:00+00:00` },
      })
      injectMockExecution({ ...splitPlotExecution, resolution: base('19') })
      injectMockExecution({
        ...splitPlotExecution,
        run_id: 'job-split-earlier',
        created_at: hoursAgo(26).iso,
        status: 'completed',
        resolution: base('18'),
      })
    }

    it('compares with another run at the same valid time', async () => {
      dayEarlierRun()
      const screen = await renderDetailPage('job-split-007')
      await screen.getByRole('button', { name: 'View' }).first().click()
      await screen
        .getByRole('button', { name: 'Compare with another attempt or run' })
        .click()
      await pickRun(hoursAgo(26).name)
      // Step 0 of the 19th is step 24 of the 18th.
      await expect
        .element(
          // Named by its own step, not by the one on side A.
          screen.getByRole('img', { name: /2026-12-18 .*· msl · step 24$/ }),
        )
        .toBeInTheDocument()
      // Both plots show the same moment.
      const valid = screen.getByText('Valid 2026-12-19 00:00 UTC')
      await expect.poll(() => valid.elements().length).toBe(2)
      expect(screen.getByText('24 h earlier').query()).toBeNull()

      // Both move together.
      const link = screen.getByRole('button', { name: 'Link steps' })
      await expect.element(link).toHaveAttribute('aria-pressed', 'true')
      // Past msl step 12, whose counterpart was never made, to 2t.
      await userEvent.keyboard('{ArrowRight}{ArrowRight}')
      await expect.element(shownOn(screen, 'A', 'step 12')).toBeVisible()
      await expect.element(shownOn(screen, 'B', 'step 36')).toBeVisible()
      ;(thumbnail(screen, 'B', 24).element() as HTMLElement).click()
      await expect.element(shownOn(screen, 'A', 'step 0')).toBeVisible()
      await expect.element(shownOn(screen, 'B', 'step 24')).toBeVisible()

      // Side A has nothing for step 0 of the earlier run: only B goes there.
      ;(thumbnail(screen, 'B', 0).element() as HTMLElement).click()
      await expect.element(link).toHaveAttribute('aria-pressed', 'false')
      await expect.element(shownOn(screen, 'A', 'step 0')).toBeVisible()
      await expect.element(shownOn(screen, 'B', 'step 0')).toBeVisible()
      await expect
        .element(screen.getByText('Valid 2026-12-18 00:00 UTC'))
        .toBeVisible()
      await expect.element(screen.getByText('24 h earlier')).toBeVisible()
    })

    it('steps each side on its own, and links them as far apart as they are', async () => {
      dayEarlierRun()
      const { router, ...screen } = await renderDetailPage(
        'job-split-007',
        '?compare=job-split-earlier',
      )
      await expect.element(shownOn(screen, 'B', 'step 24')).toBeVisible()
      const link = screen.getByRole('button', { name: 'Link steps' })
      await link.click()
      ;(thumbnail(screen, 'B', 12).element() as HTMLElement).click()
      await expect.element(shownOn(screen, 'B', 'step 12')).toBeVisible()
      await expect.element(shownOn(screen, 'A', 'step 0')).toBeVisible()
      // The keys move the side used last, also with the focus still on the link.
      await userEvent.keyboard('{ArrowLeft}')
      await expect.element(shownOn(screen, 'B', 'step 0')).toBeVisible()
      await expect
        .poll(() => router.state.location.search)
        .toEqual({
          compare: 'job-split-earlier',
          plot: 'map_plot:4b',
          other: 'map_plot:4b',
          linked: false,
        })

      await link.click()
      await userEvent.keyboard('{ArrowRight}')
      await expect.element(shownOn(screen, 'A', 'step 12')).toBeVisible()
      await expect.element(shownOn(screen, 'B', 'step 12')).toBeVisible()
      await userEvent.keyboard('{Escape}')
      await expect.poll(() => router.state.location.search).toEqual({})
    })

    it('puts another run on side A and keeps side B', async () => {
      dayEarlierRun()
      injectMockExecution({
        ...splitPlotExecution,
        run_id: 'job-split-newer',
        created_at: hoursAgo(13).iso,
        status: 'completed',
        resolution: { source: { base_time: '2026-12-20T00:00:00+00:00' } },
      })
      const { router, ...screen } = await renderDetailPage(
        'job-split-007',
        '?compare=job-split-earlier&plot=map_plot%3A77',
      )
      await expect.element(shownOn(screen, 'B', 'step 36')).toBeVisible()
      await screen.getByRole('button', { name: /^Run on side A/ }).click()
      await pickRun(hoursAgo(13).name)
      await expect
        .poll(() => router.state.location.pathname)
        .toBe('/execute/job-split-newer')
      await expect.element(shownOn(screen, 'B', 'step 36')).toBeVisible()
      await expect
        .poll(() => router.state.location.search)
        .toMatchObject({ compare: 'job-split-earlier' })
    })

    it('says when the other run plots another parameter', async () => {
      const [[id, plot]] = Object.entries(splitPlotExecution.outputs ?? {})
      for (const [day, param] of [
        ['19', '167'],
        ['18', '151'],
      ]) {
        injectMockExecution({
          ...splitPlotExecution,
          run_id: `param-${param}`,
          status: 'completed',
          outputs: { [id]: { ...plot, dimension_kvs: [['step', '0']] } },
          resolution: {
            source: { base_time: `2026-12-${day}T00:00:00+00:00` },
            map_plot: { param },
          },
        })
      }
      const screen = await renderDetailPage('param-167?compare=param-151')
      await expect
        .element(
          screen.getByText(/shows Mean sea level pressure \[Pa\] \(msl\)/),
        )
        .toBeInTheDocument()
      // Its plot is still there to pick.
      ;(thumbnail(screen, 'B', 0).element() as HTMLElement).click()
      await expect.element(shownOn(screen, 'B', 'step 0')).toBeVisible()
    })

    it('offers the recent runs to a run that no schedule started', async () => {
      dayEarlierRun()
      injectMockExecution({
        ...splitPlotExecution,
        run_id: 'job-split-later',
        status: 'completed',
        resolution: { source: { base_time: '2026-12-19T00:00:00+00:00' } },
      })
      const { router, ...screen } = await renderDetailPage(
        'job-split-later',
        '?panel=compare',
      )
      const panel = screen.getByRole('region', {
        name: 'Compare this run with',
      })
      const mark = panel.getByRole('button', { name: hoursAgo(26).name })
      await expect.element(mark).toBeInTheDocument()
      ;(mark.element() as HTMLElement).click()
      await expect
        .element(
          panel
            .getByRole('group', { name: 'Run B' })
            .getByText('2026-12-18 00:00'),
        )
        .toBeVisible()
      await panel.getByRole('button', { name: 'Compare plots' }).click()
      await expect
        .poll(() => router.state.location.search)
        .toMatchObject({ panel: 'compare', compare: 'job-split-earlier' })
    })

    it('compares plots that the filters show, or else any', async () => {
      dayEarlierRun()
      const open = async (dims: string) => {
        const { router, ...screen } = await renderDetailPage(
          'job-split-007',
          `?panel=compare&with=job-split-earlier&dims=${dims}`,
        )
        await screen.getByRole('button', { name: 'Compare plots' }).click()
        const dialog = screen.getByRole('dialog')
        await expect.element(dialog).toBeInTheDocument()
        const { plot } = router.state.location.search as { plot?: string }
        await screen.unmount()
        return plot
      }
      // The one whose valid time the other run has as well.
      expect(await open('step%3D12')).toBe('map_plot:77')
      // No plot has this step.
      expect(await open('step%3D7')).toBe('map_plot:4b')
    })

    it('takes the run named in the address, whichever schedule it is of', async () => {
      dayEarlierRun()
      serveSchedules([mockSchedule('Daily', 'def-007')], {
        Daily: [mockScheduleRun('job-split-007', '21')],
      })
      const screen = await renderDetailPage(
        'job-split-007',
        '?panel=compare&with=job-split-earlier',
      )
      const panel = screen.getByRole('region', {
        name: 'Compare this run with',
      })
      const facts = panel.getByRole('group', { name: 'Run B' })
      await expect.element(facts.getByText('2026-12-18 00:00')).toBeVisible()
      await expect.element(facts.getByText('Started')).toBeVisible()
      await expect
        .element(panel.getByRole('button', { name: 'Compare plots' }))
        .toBeEnabled()
    })

    it('opens a comparison from the address and leaves it on close', async () => {
      dayEarlierRun()
      const screen = await renderDetailPage(
        'job-split-007',
        '?compare=job-split-earlier&plot=map_plot%3A5e',
      )
      // Valid time of step 24 is step 48 of the earlier run, which has none.
      await expect.element(shownOn(screen, 'A', 'step 24')).toBeVisible()
      await expect.element(shownOn(screen, 'B', 'step 24')).toBeVisible()
      await expect.element(screen.getByText('24 h earlier')).toBeVisible()

      await userEvent.keyboard('{Escape}')
      await expect.poll(() => screen.getByRole('dialog').query()).toBeNull()
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(screen.getByRole('dialog').query()).toBeNull()
    })

    it('opens at the same step when a base time is unknown', async () => {
      dayEarlierRun()
      injectMockExecution({
        ...splitPlotExecution,
        run_id: 'job-split-unknown',
        status: 'completed',
        resolution: null,
      })
      const screen = await renderDetailPage(
        'job-split-007',
        '?compare=job-split-unknown&plot=map_plot%3A5e',
      )
      await expect.element(shownOn(screen, 'B', 'step 24')).toBeVisible()
      expect(screen.getByText(/ h (earlier|later)$/).query()).toBeNull()
    })

    it('opens at the same step when two runs share no valid time, and stops comparing', async () => {
      dayEarlierRun()
      injectMockExecution({
        ...splitPlotExecution,
        run_id: 'job-split-week',
        status: 'completed',
        blueprint_version: splitPlotExecution.blueprint_version + 1,
        resolution: { source: { base_time: '2026-12-12T00:00:00+00:00' } },
      })
      const { router, ...screen } = await renderDetailPage(
        'job-split-007',
        '?compare=job-split-week',
      )
      const bar = screen.getByRole('group', { name: 'Comparison', exact: true })
      await expect.element(shownOn(screen, 'B', 'step 0')).toBeVisible()
      await expect.element(screen.getByText('168 h earlier')).toBeVisible()

      await bar.getByRole('button', { name: 'Stop comparing' }).click()
      await expect.poll(() => bar.query()).toBeNull()
      expect(router.state.location.search).not.toHaveProperty('compare')
      await expect.element(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('says when there is nothing to compare with', async () => {
      injectMockExecution(splitPlotExecution)
      const screen = await renderDetailPage('job-split-007')
      await screen.getByRole('button', { name: 'View' }).first().click()
      await screen
        .getByRole('button', { name: 'Compare with another attempt or run' })
        .click()
      await expect
        .element(
          screen.getByText(
            'There is no other completed run to compare with yet.',
          ),
        )
        .toBeVisible()
    })

    it('cannot stop the latest attempt from an earlier one that still runs', async () => {
      const run = getExecution('job-running-002')!
      injectMockExecution({ ...run, attempt_count: 2 })
      injectMockAttempt({ ...run, attempt_count: 1 })
      const stops = recordAttempts('/run/stop')
      try {
        const screen = await renderDetailPage('job-running-002', '?attempt=1')
        const stop = screen.getByRole('button', { name: 'Stop', exact: true })
        await expect.element(stop).toHaveAttribute('aria-disabled', 'true')
        ;(stop.element() as HTMLElement).click()
        await new Promise((resolve) => setTimeout(resolve, 300))
        expect(screen.getByRole('alertdialog').query()).toBeNull()
        expect(stops.asked).toEqual([])
      } finally {
        stops.stop()
      }
    })

    it('drops a started map server from the row when the attempt changes', async () => {
      resetLensState()
      twoAttempts()
      const screen = await renderDetailPage('job-completed-001')
      await expect
        .element(screen.getByText('job-completed-001_2'))
        .toBeVisible()
      await screen.getByRole('button', { name: /start wms server/i }).click()
      await expect
        .element(screen.getByRole('button', { name: /stop wms server/i }))
        .toBeVisible()

      await screen.getByRole('button', { name: 'Show attempt 1' }).click()
      await expect
        .element(screen.getByText('job-completed-001_1'))
        .toBeVisible()
      await expect
        .element(screen.getByRole('button', { name: /start wms server/i }))
        .toBeVisible()
      expect(
        screen.getByRole('button', { name: /stop wms server/i }).query(),
      ).toBeNull()
      // The map reads the latest attempt, so its link is off here.
      await expect
        .element(screen.getByRole('button', { name: 'Visualise' }))
        .toHaveAttribute('aria-disabled', 'true')
      resetLensState()
    })

    it('keeps a log request with the attempt it was made on', async () => {
      twoAttempts()
      const logs = recordAttempts('/run/logs')
      try {
        const screen = await renderDetailPage('job-completed-001', '?attempt=1')
        await screen.getByRole('button', { name: 'Show in logs' }).click()
        await expect.poll(() => logs.asked).toEqual(['1'])

        await screen.getByRole('tab', { name: 'Outputs' }).click()
        await screen.getByRole('button', { name: 'Back to latest' }).click()
        await expect
          .element(screen.getByText('Completed', { exact: true }))
          .toBeVisible()
        await new Promise((resolve) => setTimeout(resolve, 500))
        expect(logs.asked).toEqual(['1'])

        // Coming back does not replay the request either.
        await screen.getByRole('button', { name: 'Show attempt 1' }).click()
        await expect
          .element(screen.getByText('Failed', { exact: true }))
          .toBeVisible()
        await new Promise((resolve) => setTimeout(resolve, 500))
        expect(logs.asked).toEqual(['1'])
      } finally {
        logs.stop()
      }
    })

    it('does not ask for the latest attempt a second time', async () => {
      const run = getExecution('job-running-002')!
      injectMockExecution({ ...run, attempt_count: 2 })
      const status = recordAttempts('/run/get')
      try {
        const screen = await renderDetailPage('job-running-002')
        await expect
          .element(screen.getByRole('button', { name: 'Show attempt 1' }))
          .toBeVisible()
        expect(status.asked).not.toContain('2')
      } finally {
        status.stop()
      }
    })

    const failAttemptOne = (status: number) =>
      worker.use(
        http.get(API_ENDPOINTS.job.get, ({ request }) => {
          const attempt = new URL(request.url).searchParams.get('attempt_count')
          if (attempt !== '1') return undefined
          return HttpResponse.json({ detail: 'mock' }, { status })
        }),
      )

    it('falls back to the latest attempt when the earlier one is gone (404)', async () => {
      twoAttempts()
      failAttemptOne(404)
      const screen = await renderDetailPage('job-completed-001', '?attempt=1')
      await expect
        .element(screen.getByText('Completed', { exact: true }))
        .toBeVisible()
      expect(screen.router.state.location.search).not.toHaveProperty('attempt')
    })

    it('keeps the selected attempt and offers a retry on another failure (503)', async () => {
      twoAttempts()
      failAttemptOne(503)
      const screen = await renderDetailPage('job-completed-001', '?attempt=1')
      await expect
        .element(screen.getByText(/Attempt 1 could not be loaded/), {
          timeout: 15_000,
        })
        .toBeVisible()
      expect(screen.router.state.location.search).toMatchObject({ attempt: 1 })
      await expect
        .element(screen.getByRole('button', { name: 'Retry' }))
        .toBeVisible()
    })

    it('says that compilation is kept per run on an earlier attempt', async () => {
      twoAttempts()
      const screen = await renderDetailPage('job-completed-001', '?attempt=1')
      await screen.getByRole('tab', { name: 'Compilation' }).click()
      await expect
        .element(screen.getByText(/Compilation is stored once per run/))
        .toBeVisible()
    })
  })

  describe('error state', () => {
    it('shows error message for nonexistent job', async () => {
      const screen = await renderDetailPage('nonexistent-job-id')
      await expect
        .element(screen.getByText('The requested run could not be found.'))
        .toBeVisible()
    })

    it('shows back to executions button on error', async () => {
      const screen = await renderDetailPage('nonexistent-job-id')
      await expect.element(screen.getByText('Back to runs')).toBeVisible()
    })
  })

  describe('errored job', () => {
    it('shows error banner for errored job', async () => {
      const screen = await renderDetailPage('job-errored-003')
      await expect
        .element(screen.getByText('Failed', { exact: true }))
        .toBeVisible()
    })
  })

  describe('outputs panel', () => {
    it('says that PDF plots are not stored, only where there are any', async () => {
      const screen = await renderDetailPage('job-completed-001')
      await expect
        .element(screen.getByText(/^PDF plots are not stored/))
        .toBeVisible()
      await screen.unmount()

      injectMockExecution({ ...splitPlotExecution, status: 'completed' })
      const other = await renderDetailPage('job-split-007')
      await expect
        .element(other.getByRole('button', { name: 'View' }).first())
        .toBeVisible()
      expect(other.getByText(/^PDF plots are not stored/).query()).toBeNull()
    })

    it('shows available output count for completed job with outputs', async () => {
      const screen = await renderDetailPage('job-completed-001')
      // 4 outputs total: 3 previewable (grid) + 1 GRIB sink marker (shown in
      // the "Stored outputs" card). The header tally counts the whole run.
      await expect.element(screen.getByText(/Generated: 4/)).toBeVisible()
    })

    it('shows pending count for running job with unavailable outputs', async () => {
      const screen = await renderDetailPage('job-running-002')
      // job-running-002 has 1 unavailable output → skeleton card + pending counter.
      await expect.element(screen.getByText(/Pending: 1/)).toBeVisible()
      await expect.element(screen.getByText(/Generated: 0/)).toBeVisible()
    })

    it('adds no placeholder card when every output is a stored GRIB file', async () => {
      const running = getExecution('job-running-002')
      if (!running) throw new Error('missing seed')
      const marker = {
        mime_type: 'text/plain',
        fetchable: true,
        url_dataformat: 'gribdir' as const,
        original_block: 'block_sink_1',
        is_available: false,
      }
      injectMockExecution({
        ...running,
        run_id: 'job-grib-only-011',
        outputs: { 'task-grib-1': marker, 'task-grib-2': marker },
        completed_block_ids: [],
        planned_block_ids: ['block_source_1'],
      })
      const screen = await renderDetailPage('job-grib-only-011')

      await expect
        .element(screen.getByText('0 of 2 files written'))
        .toBeVisible()
      expect(document.querySelector('[aria-busy="true"]')).toBeNull()
    })

    it('shows no outputs message for submitted job with null outputs', async () => {
      const screen = await renderDetailPage('job-submitted-004')
      await expect
        .element(screen.getByText('No outputs available yet'))
        .toBeVisible()
    })

    it('renders only is_available outputs in a mixed payload', async () => {
      injectMockExecution(mixedAvailabilityExecution)
      const screen = await renderDetailPage('job-mixed-005')
      // job-mixed-005 has 1 available + 1 unavailable.
      await expect.element(screen.getByText(/Generated: 1/)).toBeVisible()
      // sink_available appears as both the group header and the card title;
      // .first() asserts presence without strict-mode tripping over both.
      await expect
        .element(screen.getByText('sink_available').first())
        .toBeVisible()
    })

    it('shows a sniff-promoted output through a URL mime filter', async () => {
      // Regression: an output whose wire mime is opaque (resolvable only by
      // sniffing its bytes) must still appear when the page loads with a
      // matching `?mimes=` filter already set. The sniff has to run
      // independently of the filter — otherwise the matching card is filtered
      // out of the grid before it can ever be sniffed, leaving it empty.
      injectMockExecution(opaqueMimeExecution)
      const screen = await renderDetailPage(
        'job-opaque-006',
        '?mimes=image/png',
      )
      // The mock content endpoint serves PNG bytes → sniffed to image/png →
      // matches the filter → the card renders as `<block>.<extension>`.
      await expect.element(screen.getByText('sink_opaque.png')).toBeVisible()
    })
  })

  describe('group-by control', () => {
    it('shows the control when the run spans multiple blocks', async () => {
      // job-completed-001 spans sink_temperature_map + sink_wind_map.
      const screen = await renderDetailPage('job-completed-001')
      await expect.element(screen.getByText('Group by')).toBeVisible()
    })

    it('hides the control for a single-block run', async () => {
      // job-running-002 has one output in one block — nothing to group by.
      const screen = await renderDetailPage('job-running-002')
      await expect.element(screen.getByText(/Pending: 1/)).toBeVisible()
      await expect.element(screen.getByText('Group by')).not.toBeInTheDocument()
    })
  })

  describe('split outputs (#798)', () => {
    const subtitles = (screen: Awaited<ReturnType<typeof renderDetailPage>>) =>
      screen
        .getByText(/step \d+$/)
        .elements()
        .map((el) => el.textContent)

    it('orders outputs by coordinates, keeping pending slots in place', async () => {
      injectMockExecution(splitPlotExecution)
      const screen = await renderDetailPage('job-split-007')
      await expect.element(screen.getByText('2t · step 36')).toBeVisible()
      expect(subtitles(screen)).toEqual([
        'msl · step 0',
        'msl · step 12',
        'msl · step 24',
        'map_plot · msl · step 36',
        '2t · step 0',
        '2t · step 12',
        '2t · step 24',
        '2t · step 36',
      ])
    })

    it('groups by a coordinate with full parameter names', async () => {
      injectMockExecution(splitPlotExecution)
      const screen = await renderDetailPage(
        'job-split-007',
        '?groupBy=dim:param',
      )
      await expect
        .element(screen.getByText('Mean sea level pressure [Pa] (msl)'))
        .toBeVisible()
      await expect
        .element(screen.getByText('2 metre temperature [K] (2t)'))
        .toBeVisible()
    })

    it('filters by a coordinate from its menu', async () => {
      injectMockExecution(splitPlotExecution)
      const screen = await renderDetailPage('job-split-007')
      await expect.element(screen.getByText('msl · step 0')).toBeVisible()
      await screen.getByText('Parameter: All').click()
      await screen
        .getByRole('option', { name: '2 metre temperature [K] (2t)' })
        .click()
      await expect
        .element(screen.getByText('msl · step 0'))
        .not.toBeInTheDocument()
      await expect.element(screen.getByText('2t · step 12')).toBeVisible()
    })

    it('filters steps with the day by hour checkboxes', async () => {
      injectMockExecution(splitPlotExecution)
      const screen = await renderDetailPage('job-split-007')
      await expect.element(screen.getByText('2t · step 12')).toBeVisible()
      await screen.getByText('Step: All').click()

      await screen.getByRole('checkbox', { name: '+12 h' }).click()
      // Steps 0 and 24 share the 0h row and remain.
      await expect.element(screen.getByText('Step: 0 h')).toBeVisible()
      expect(subtitles(screen)).toEqual([
        'msl · step 0',
        'msl · step 24',
        '2t · step 0',
        '2t · step 24',
      ])

      await screen.getByRole('checkbox', { name: 'All steps' }).click()
      await expect.element(screen.getByText('Step: All')).toBeVisible()
      await screen.getByRole('checkbox', { name: 'All steps' }).click()
      await expect.element(screen.getByText('Step: None')).toBeVisible()
      await expect
        .element(screen.getByText('No outputs match the current filter.'))
        .toBeVisible()

      // Unstyled, an unchecked box has no size.
      ;(
        screen.getByRole('checkbox', { name: 'Day 1' }).element() as HTMLElement
      ).click()
      await expect
        .element(screen.getByText('Step: day 1', { exact: true }))
        .toBeVisible()
      await expect
        .element(screen.getByRole('checkbox', { name: 'All steps' }))
        .toHaveAttribute('aria-checked', 'mixed')
    })

    it('restores a step filter from the URL', async () => {
      injectMockExecution(splitPlotExecution)
      const screen = await renderDetailPage('job-split-007', '?dims=step=24')
      await expect.element(screen.getByText('2t · step 24')).toBeVisible()
      expect(subtitles(screen)).toEqual(['msl · step 24', '2t · step 24'])
      await expect
        .element(screen.getByText('Step: day 1 · 0 h', { exact: true }))
        .toBeVisible()
    })

    it('steps across parameters and through time in the viewer', async () => {
      injectMockExecution(splitPlotExecution)
      const screen = await renderDetailPage('job-split-007')
      await expect.element(screen.getByText('msl · step 0')).toBeVisible()
      await screen.getByRole('button', { name: 'View' }).first().click()
      const header = (label: string) =>
        screen.getByText(`map_plot · ${label}`, { exact: true })
      await expect.element(header('msl · step 0')).toBeVisible()

      await userEvent.keyboard('{ArrowDown}')
      await expect.element(header('2t · step 0')).toBeVisible()
      await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
      await expect.element(header('2t · step 24')).toBeVisible()
      await userEvent.keyboard('{End}')
      await expect.element(header('2t · step 36')).toBeVisible()
      await userEvent.keyboard('{Home}')
      await expect.element(header('2t · step 0')).toBeVisible()

      await userEvent.keyboard(' ')
      await expect
        .element(header('2t · step 12'), { timeout: 3000 })
        .toBeVisible()
    })

    it('opens the plot in the address, which then follows the viewer', async () => {
      injectMockExecution(splitPlotExecution)
      const { router, ...screen } = await renderDetailPage(
        'job-split-007',
        '?plot=map_plot%3A5e',
      )
      await expect
        .element(
          screen.getByRole('dialog', { name: 'map_plot · msl · step 24' }),
        )
        .toBeInTheDocument()
      await userEvent.keyboard('{Home}')
      await expect
        .poll(() => router.state.location.search)
        .toEqual({ plot: 'map_plot:4b' })

      await userEvent.keyboard('{Escape}')
      await expect.poll(() => screen.getByRole('dialog').query()).toBeNull()
      expect(router.state.location.search).toEqual({})
    })

    it('keeps viewer keys working on its focused buttons and timeline', async () => {
      injectMockExecution(splitPlotExecution)
      const screen = await renderDetailPage('job-split-007')
      await expect.element(screen.getByText('msl · step 0')).toBeVisible()
      await screen.getByRole('button', { name: 'View' }).first().click()
      const header = (label: string) =>
        screen.getByText(`map_plot · ${label}`, { exact: true })
      await expect.element(header('msl · step 0')).toBeVisible()

      await screen.getByRole('button', { name: /^Play through/ }).click()
      const pause = screen.getByRole('button', { name: 'Pause' })
      await expect.element(pause).toHaveFocus()
      await userEvent.keyboard(' ')
      await expect
        .element(screen.getByRole('button', { name: /^Play through/ }))
        .toHaveAttribute('aria-pressed', 'false')

      await userEvent.keyboard('{Home}')
      await expect.element(header('msl · step 0')).toBeVisible()
      await userEvent.keyboard('{ArrowRight}')
      await expect.element(header('msl · step 12')).toBeVisible()

      // Space plays and pauses over another button, without clicking it.
      const nextParam = screen.getByRole('button', { name: 'Next Parameter' })
      ;(nextParam.element() as HTMLElement).focus()
      await userEvent.keyboard(' ')
      await expect
        .element(screen.getByRole('button', { name: 'Pause' }))
        .toBeVisible()
      await userEvent.keyboard(' ')
      await expect
        .element(screen.getByRole('button', { name: /^Play through/ }))
        .toHaveAttribute('aria-pressed', 'false')
      await userEvent.keyboard('{Home}')
      await expect.element(header('msl · step 0')).toBeVisible()

      const timeline = screen.getByRole('slider', { name: 'Forecast steps' })
      ;(timeline.element() as HTMLElement).focus()
      await userEvent.keyboard('{ArrowRight}')
      await expect.element(header('msl · step 12')).toBeVisible()
      await userEvent.keyboard('{ArrowLeft}')
      await expect.element(header('msl · step 0')).toBeVisible()
      await userEvent.keyboard('{ArrowDown}')
      await expect.element(header('2t · step 0')).toBeVisible()
      await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
      await expect.element(header('2t · step 24')).toBeVisible()
      await userEvent.keyboard('{End}')
      await expect.element(header('2t · step 36')).toBeVisible()
      // The timeline handled these keys itself.
      await expect.element(timeline).toHaveFocus()
    })
  })

  describe('validated option types on the canvas', () => {
    const block = (
      id: string,
      factory: string,
      values: Record<string, string>,
      inputs: Record<string, string> = {},
    ) => ({
      instance_id: id,
      plugin: { store: 'ecmwf', local: 'ecmwf-base' },
      factory,
      instance: { configuration_values: values, input_ids: inputs },
    })

    it('labels params a Select narrows to params, and leaves steps raw', async () => {
      worker.use(
        http.get(API_ENDPOINTS.fable.get, () =>
          HttpResponse.json({
            blueprint_id: 'select-labels',
            version: 1,
            builder: {
              blocks: [
                block('src', 'operationalForecastSource', {}),
                block(
                  'selParam',
                  'select',
                  { dimension: 'param', values: '167,151' },
                  { dataset: 'src' },
                ),
                block(
                  'selStep',
                  'select',
                  { dimension: 'step', values: '24,0,3,6' },
                  { dataset: 'selParam' },
                ),
              ],
            },
            display_name: 'Select labels',
            display_description: '',
            tags: [],
            parent_id: null,
            created_at: '2026-10-17T00:00:00+00:00',
            updated_at: '2026-10-17T00:00:00+00:00',
          }),
        ),
        http.put(API_ENDPOINTS.fable.expand, () =>
          HttpResponse.json({
            global_errors: [],
            block_errors: {},
            possible_sources: [],
            possible_expansions: {},
            configuration_restrictions: {
              selParam: { values: "list[enumClosed[param]('151','167')]" },
              selStep: { values: "list[enumClosed[str]('0','24','3','6')]" },
            },
          }),
        ),
        // Resolves any id, so a wrong lookup would show.
        http.post(API_ENDPOINTS.fable.resolveDisplay, async ({ request }) => {
          const { elements } = (await request.json()) as {
            elements: Array<{ typeName: string; value: string }>
          }
          return HttpResponse.json({
            elements: elements.map((e) => ({
              ...e,
              display: `Param ${e.value} [K] (p${e.value})`,
            })),
          })
        }),
      )
      injectMockExecution({
        ...resolvedConfigExecution,
        run_id: 'job-select-011',
        blueprint_id: 'select-labels',
        resolution: null,
      })
      const screen = await renderDetailPage('job-select-011')

      await expect.element(screen.getByText('p167, p151')).toBeVisible()
      await expect.element(screen.getByText('24,0,3,6')).toBeVisible()
      await expect.element(screen.getByText(/p24/)).not.toBeInTheDocument()
    })
  })

  describe('same-type output blocks', () => {
    const plot = (id: string, domain: string) => ({
      instance_id: id,
      plugin: { store: 'ecmwf', local: 'ecmwf-base' },
      factory: 'mapPlotSink',
      instance: {
        configuration_values: { param: '167', domain, format: 'png' },
        input_ids: { dataset: 'src' },
      },
    })
    const output = (block: string, step: string) => ({
      mime_type: 'image/png',
      display_name: `Map Plot (step=${step})`,
      dimension_kvs: [['step', step]] as Array<[string, string]>,
      original_block: block,
      is_available: true,
    })
    const twoPlotsRun = {
      ...resolvedConfigExecution,
      run_id: 'job-two-plots-012',
      blueprint_id: 'two-plots',
      outputs: {
        'plotA:0': output('plotA', '0'),
        'plotA:6': output('plotA', '6'),
        'plotB:0': output('plotB', '0'),
        'plotB:6': output('plotB', '6'),
      },
      resolution: {
        plotA: { domain: 'Malawi' },
        plotB: { domain: 'Europe' },
      },
    }

    beforeEach(() => {
      // Domains via two local glyphs.
      worker.use(
        http.get(API_ENDPOINTS.fable.get, () =>
          HttpResponse.json({
            blueprint_id: 'two-plots',
            version: 1,
            builder: {
              blocks: [
                {
                  instance_id: 'src',
                  plugin: { store: 'ecmwf', local: 'ecmwf-base' },
                  factory: 'operationalForecastSource',
                  instance: { configuration_values: {}, input_ids: {} },
                },
                plot('plotA', '${regionA}'),
                plot('plotB', '${regionB}'),
              ],
              local_glyphs: { regionA: 'Malawi', regionB: 'Europe' },
            },
            display_name: 'Two plots',
            display_description: '',
            tags: [],
            parent_id: null,
            created_at: '2026-10-25T00:00:00+00:00',
            updated_at: '2026-10-25T00:00:00+00:00',
          }),
        ),
      )
    })

    it('shows as-run settings in the subtitle and filters by them', async () => {
      injectMockExecution(twoPlotsRun)
      const screen = await renderDetailPage('job-two-plots-012')

      await expect
        .element(screen.getByText('domain Malawi · step 0'))
        .toBeVisible()
      await expect
        .element(screen.getByText('domain Europe · step 6'))
        .toBeVisible()

      await screen.getByText('Domain: All').click()
      await screen.getByRole('option', { name: 'domain Malawi' }).click()
      await expect
        .element(screen.getByText('domain Europe · step 0'))
        .not.toBeInTheDocument()
      await expect
        .element(screen.getByText('domain Malawi · step 6'))
        .toBeVisible()
    })

    it('groups by a setting from the URL', async () => {
      injectMockExecution(twoPlotsRun)
      const screen = await renderDetailPage(
        'job-two-plots-012',
        '?groupBy=dim:setting:domain',
      )
      await expect
        .element(screen.getByRole('heading', { name: 'domain Europe' }))
        .toBeVisible()
      await expect
        .element(screen.getByRole('heading', { name: 'domain Malawi' }))
        .toBeVisible()
    })

    it('adds the settings to block section headers', async () => {
      injectMockExecution(twoPlotsRun)
      const screen = await renderDetailPage(
        'job-two-plots-012',
        '?groupBy=block',
      )
      // Two mock Map Plots, hence the plugin.
      await expect
        .element(
          screen.getByRole('heading', {
            name: 'Map Plot · ecmwf-base · domain Malawi',
          }),
        )
        .toBeVisible()
    })

    it('shows glyph templates on runs without a resolution', async () => {
      injectMockExecution({
        ...twoPlotsRun,
        run_id: 'job-two-plots-013',
        resolution: null,
      })
      const screen = await renderDetailPage('job-two-plots-013')
      await expect
        .element(screen.getByText('domain ${regionA} · step 0'))
        .toBeVisible()
    })
  })

  describe('workflow version', () => {
    const blueprint = (version: number, domain: string, name: string) => ({
      blueprint_id: 'edited-later',
      version,
      builder: {
        blocks: [
          {
            instance_id: 'src',
            plugin: { store: 'ecmwf', local: 'ecmwf-base' },
            factory: 'operationalForecastSource',
            instance: { configuration_values: {}, input_ids: {} },
          },
          {
            instance_id: 'plot',
            plugin: { store: 'ecmwf', local: 'ecmwf-base' },
            factory: 'mapPlotSink',
            instance: {
              configuration_values: { param: '167', domain, format: 'png' },
              input_ids: { dataset: 'src' },
            },
          },
        ],
      },
      display_name: name,
      display_description: '',
      tags: [],
      parent_id: null,
      created_at: '2026-10-25T00:00:00+00:00',
      updated_at: '2026-10-25T00:00:00+00:00',
    })

    it('shows the workflow as run, under its latest name', async () => {
      worker.use(
        http.get(API_ENDPOINTS.fable.get, ({ request }) =>
          HttpResponse.json(
            new URL(request.url).searchParams.get('version') === '1'
              ? blueprint(1, 'Malawi', 'Plots')
              : blueprint(2, 'Kenya', 'Plots renamed'),
          ),
        ),
      )
      injectMockExecution({
        ...resolvedConfigExecution,
        run_id: 'job-edited-014',
        blueprint_id: 'edited-later',
        blueprint_version: 1,
        resolution: null,
      })
      const screen = await renderDetailPage('job-edited-014')

      await expect
        .element(screen.getByRole('heading', { name: 'Plots renamed' }))
        .toBeVisible()
      await expect.element(screen.getByText('Malawi')).toBeVisible()
      await expect.element(screen.getByText('Kenya')).not.toBeInTheDocument()
    })
  })

  describe('as-run configuration (ecmwf#640 resolution)', () => {
    it('shows resolved values instead of glyph templates on the canvas', async () => {
      injectMockExecution(resolvedConfigExecution)
      const screen = await renderDetailPage('job-resolved-009')

      // Params show by default; glyphed options show as-run values.
      await expect.element(screen.getByText('grib')).toBeVisible()
      await expect.element(screen.getByText('72 Europe')).toBeVisible()
      await expect.element(screen.getByText('mars')).toBeVisible()
      await expect
        .element(screen.getByText('${format}'))
        .not.toBeInTheDocument()
    })

    it('hides and shows block parameters with a checkbox', async () => {
      injectMockExecution(resolvedConfigExecution)
      const screen = await renderDetailPage('job-resolved-009')

      const toggle = screen.getByRole('checkbox', { name: 'Parameters' })
      await expect.element(toggle).toBeChecked()
      await expect.element(screen.getByText('grib')).toBeVisible()

      // DOM clicks: unstyled, the box is too small to hit.
      ;(toggle.element() as HTMLElement).click()
      await expect.element(toggle).not.toBeChecked()
      await expect.element(screen.getByText('grib')).not.toBeInTheDocument()

      // The whole pill toggles, not just the box.
      const pill = screen.getByText('Parameters', { exact: true })
      ;(pill.element() as HTMLElement).click()
      await expect.element(toggle).toBeChecked()
      await expect.element(screen.getByText('grib')).toBeVisible()
    })

    it('falls back to stored templates on runs without a recorded resolution', async () => {
      // Same glyphed fable, but a pre-#640 run: no resolution recorded.
      injectMockExecution({
        ...resolvedConfigExecution,
        run_id: 'job-unresolved-010',
        resolution: null,
      })
      const screen = await renderDetailPage('job-unresolved-010')

      await expect.element(screen.getByText('${format}')).toBeVisible()
    })
  })

  describe('specification tab', () => {
    it('shows the workflow JSON with line numbers and a copy button', async () => {
      injectMockExecution(resolvedConfigExecution)
      const screen = await renderDetailPage('job-resolved-009')
      await screen.getByRole('tab', { name: 'Specification' }).click()

      await expect
        .element(screen.getByText('Workflow specification'))
        .toBeVisible()
      await expect
        .element(screen.getByRole('button', { name: 'Copy specification' }))
        .toBeVisible()
      await expect
        .poll(
          () =>
            document.querySelectorAll('[data-slot="code-block-line"]').length,
        )
        .toBeGreaterThan(3)
      expect(
        document.querySelector(
          '[data-slot="code-block-content"][data-numbered]',
        ),
      ).not.toBeNull()
      // Keys and string values are coloured.
      const key = document.querySelector(
        '[data-slot="code-block-line"] span span',
      )
      expect(key?.textContent).toBe('"blocks"')
      expect(key?.className).toContain('text-blue-600')
    })
  })

  describe('logs tab', () => {
    const openLogs = async (runId: string) => {
      const screen = await renderDetailPage(runId)
      await screen.getByRole('tab', { name: 'Logs' }).click()
      await screen.getByRole('button', { name: 'View here' }).click()
      return screen
    }

    /** Counts `/run/logs` requests until `stop` is called. */
    const countLogFetches = () => {
      let fetches = 0
      const count = ({ request }: { request: Request }) => {
        if (request.url.includes('/run/logs')) fetches++
      }
      worker.events.on('request:start', count)
      return {
        get fetches() {
          return fetches
        },
        stop: () => worker.events.removeListener('request:start', count),
      }
    }

    it('offers View here and Download before fetching anything', async () => {
      const counter = countLogFetches()
      try {
        const screen = await renderDetailPage('job-completed-001')
        await screen.getByRole('tab', { name: 'Logs' }).click()
        await expect.element(screen.getByText('Run logs')).toBeVisible()
        await expect
          .element(screen.getByRole('button', { name: 'Download .zip' }))
          .toBeVisible()
        expect(counter.fetches).toBe(0)

        await screen.getByRole('button', { name: 'View here' }).click()
        await expect
          .element(screen.getByText(/^Snapshot from .+ ago\.$/))
          .toBeVisible()
        await expect
          .element(screen.getByRole('button', { name: 'Refresh' }))
          .toBeVisible()
        expect(counter.fetches).toBe(1)
      } finally {
        counter.stop()
      }
    })

    it('marks the lines new since the last snapshot after a refresh', async () => {
      const at = '2026-11-08 08:10:00,000:INFO:a:1'
      const controller = (n: number) =>
        Array.from({ length: n }, (_, i) => `${at}:step ${i + 1}`).join('\n')
      let served = 0
      worker.use(
        http.get(API_ENDPOINTS.job.logs, () => {
          served++
          const zip = zipSync({
            'job_abc.controller.logs.txt': strToU8(controller(served + 1)),
          })
          return HttpResponse.arrayBuffer(zip.slice().buffer, {
            headers: { 'Content-Type': 'application/zip' },
          })
        }),
      )
      const screen = await openLogs('job-completed-001')
      await expect.element(screen.getByText(/step 2/)).toBeVisible()
      expect(document.querySelector('[data-slot="log-note"]')).toBeNull()

      await screen.getByRole('button', { name: 'Refresh' }).click()
      await expect.element(screen.getByText(/step 3/)).toBeVisible()
      const note = document.querySelector('[data-slot="log-note"]')
      expect(note?.textContent).toMatch(/^New since /)
      // The note sits right above the new line.
      expect(
        note?.parentElement?.nextElementSibling
          ?.querySelector('[data-line]')
          ?.getAttribute('data-line'),
      ).toBe('3')
    })

    it('opens a failure from the error banner without the landing step', async () => {
      const counter = countLogFetches()
      try {
        const screen = await renderDetailPage('job-errored-003')
        await screen.getByRole('button', { name: 'Show in logs' }).click()
        await expect
          .element(screen.getByLabelText('Log file'))
          .toMatchTextContent('host_0.worker_w0')
        await expect
          .poll(() =>
            document
              .querySelector('[data-line="2"]')
              ?.getAttribute('data-variant'),
          )
          .toBe('highlighted')
        expect(counter.fetches).toBe(1)
      } finally {
        counter.stop()
      }
    })

    it('keeps a Show in logs request to its own run', async () => {
      const counter = countLogFetches()
      try {
        const screen = await renderDetailPage('job-errored-003')
        await screen.getByRole('button', { name: 'Show in logs' }).click()
        await expect
          .element(screen.getByLabelText('Log file'))
          .toMatchTextContent('host_0.worker_w0')

        // Same page, another run: its Logs tab waits for View here.
        await screen.router.navigate({
          to: '/execute/$jobId',
          params: { jobId: 'job-completed-001' },
        })
        await expect
          .element(screen.getByText('job-completed-001'))
          .toBeVisible()
        await expect
          .element(screen.getByRole('button', { name: 'View here' }))
          .toBeVisible()
        expect(counter.fetches).toBe(1)
      } finally {
        counter.stop()
      }
    })

    it('starts a new log worker on Retry after one failed to start', async () => {
      const RealWorker = Worker
      let created = 0
      // The first worker fails to load, as after an upgrade.
      function FlakyWorker(url: URL, options?: WorkerOptions) {
        created++
        if (created > 1) return new RealWorker(url, options)
        const broken = {
          onmessage: null,
          onerror: null as ((event: ErrorEvent) => void) | null,
          postMessage: () =>
            setTimeout(() =>
              broken.onerror?.(
                new ErrorEvent('error', { message: 'Worker script missing' }),
              ),
            ),
          terminate: () => {},
        }
        return broken
      }
      vi.stubGlobal('Worker', FlakyWorker)
      try {
        const screen = await renderDetailPage('job-completed-001')
        await screen.getByRole('tab', { name: 'Logs' }).click()
        await screen.getByRole('button', { name: 'View here' }).click()
        await expect
          .element(screen.getByText('Worker script missing'))
          .toBeVisible()

        await screen.getByRole('button', { name: 'Retry' }).click()
        await expect
          .element(screen.getByText(/^Snapshot from .+ ago\.$/))
          .toBeVisible()
        expect(created).toBe(2)
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('opens the run file with the most errors', async () => {
      const screen = await openLogs('job-completed-001')

      await expect
        .element(screen.getByText(/command failed with 1/))
        .toBeVisible()
      await expect
        .element(screen.getByLabelText('Log file'))
        .toMatchTextContent('host_0.worker_w0')
      // The file's own line numbers, kept through filters.
      const error = document.querySelector('[data-line="2"]')
      expect(error?.textContent).toContain(':ERROR:')
    })

    it('filters by level, keeping a traceback with its error', async () => {
      const screen = await openLogs('job-completed-001')
      await expect.element(screen.getByText(/running task plot/)).toBeVisible()

      await screen.getByLabelText('Log level').click()
      await screen.getByRole('option', { name: 'Errors only' }).click()
      await expect
        .element(screen.getByText(/RuntimeError: plot failed/))
        .toBeVisible()
      await expect
        .element(screen.getByText(/running task plot/))
        .not.toBeInTheDocument()
      expect(document.querySelector('[data-line="5"]')).not.toBeNull()
    })

    it('lists server-wide files and switches to one', async () => {
      const screen = await openLogs('job-completed-001')
      await screen.getByLabelText('Log file').click()
      await expect.element(screen.getByText('This run')).toBeVisible()
      await expect.element(screen.getByText('Server-wide')).toBeVisible()
      // Empty files are left out.
      expect(screen.getByText(/lens\.65e780a2/).elements()).toHaveLength(0)

      await screen.getByRole('option', { name: /^backend/ }).click()
      await expect
        .element(screen.getByText(/starting background compilation/))
        .toBeVisible()
    })

    it("keeps server-wide lines to the run's time until turned off", async () => {
      const screen = await openLogs('job-completed-001')
      await screen.getByLabelText('Log file').click()
      await screen.getByRole('option', { name: /^backend/ }).click()

      await expect
        .element(screen.getByText(/starting background compilation/))
        .toBeVisible()
      await expect.element(screen.getByText(/1 of 3 lines/)).toBeVisible()
      expect(
        screen.getByText(/Started server process/).elements(),
      ).toHaveLength(0)
      expect(screen.getByText(/will fetch logs/).elements()).toHaveLength(0)

      // DOM click: the unstyled checkbox is too small.
      ;(
        screen
          .getByRole('checkbox', { name: 'During run' })
          .element() as HTMLElement
      ).click()
      await expect
        .element(screen.getByText(/Started server process/))
        .toBeVisible()
      await expect.element(screen.getByText(/will fetch logs/)).toBeVisible()
    })

    it('searches all files and opens a match in its file', async () => {
      const screen = await openLogs('job-completed-001')
      await expect.element(screen.getByText(/running task plot/)).toBeVisible()
      await screen.getByPlaceholder('Filter lines...').fill('503')

      await screen.getByLabelText('Log file').click()
      await expect
        .element(screen.getByRole('option', { name: /host_0\.worker_w1/ }))
        .toMatchTextContent(/1 match/)
      await screen.getByRole('option', { name: /^All files/ }).click()

      const match = screen.getByText(/attempt 1 of 500/)
      await expect.element(match).toBeVisible()
      const marks = () =>
        [...document.querySelectorAll('mark')].map((m) => m.textContent)
      expect(marks()).toEqual(['503'])
      expect(
        document.querySelectorAll('[data-slot="log-section"]'),
      ).toHaveLength(1)

      await match.click()
      await expect
        .element(screen.getByLabelText('Log file'))
        .toMatchTextContent('host_0.worker_w1')
      await expect
        .element(screen.getByPlaceholder('Filter lines...'))
        .toHaveValue('')
      await expect.poll(marks).toEqual([])
      await expect
        .element(screen.getByText(/starting _get_initial_conditions/))
        .toBeVisible()
      expect(
        document.querySelector('[data-line="2"]')?.getAttribute('data-variant'),
      ).toBe('highlighted')
    })

    it('opens the failure from the error banner on fresh logs', async () => {
      let fetches = 0
      const count = ({ request }: { request: Request }) => {
        if (request.url.includes('/run/logs')) fetches++
      }
      worker.events.on('request:start', count)
      try {
        const screen = await openLogs('job-errored-003')
        await expect
          .element(screen.getByText(/running task plot/))
          .toBeVisible()
        await screen.getByLabelText('Log file').click()
        await screen.getByRole('option', { name: /^backend/ }).click()
        await screen.getByRole('tab', { name: 'Outputs' }).click()

        await screen.getByRole('button', { name: 'Show in logs' }).click()
        await expect
          .element(screen.getByRole('tab', { name: 'Logs' }))
          .toHaveAttribute('aria-selected', 'true')
        await expect
          .element(screen.getByLabelText('Log file'))
          .toMatchTextContent('host_0.worker_w0')
        await expect
          .poll(() =>
            document
              .querySelector('[data-line="2"]')
              ?.getAttribute('data-variant'),
          )
          .toBe('highlighted')
        expect(fetches).toBe(2)
      } finally {
        worker.events.removeListener('request:start', count)
      }
    })

    it('says so when the run files are gone after a restart', async () => {
      // No cascade job id: only server-wide files.
      const screen = await openLogs('job-submitted-004')

      await expect
        .element(screen.getByText(/log files are not on this server/))
        .toBeVisible()
      await expect
        .element(screen.getByLabelText('Log file'))
        .toMatchTextContent('backend')
    })
  })
})
