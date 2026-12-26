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
 * RunListPage Integration Tests — the /executions page against the /run/list
 * API: rendering, status filtering, search, per-run status links.
 */

import { HttpResponse, http } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nextProvider } from 'react-i18next'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { z } from 'zod'
import {
  injectMockExecution,
  resetJobsState,
  secondGribRunExecution,
  splitPlotExecution,
} from '@tests/../mocks/data/job.data'
import { resetLensState } from '@tests/../mocks/data/lens.data'
import {
  mockSchedule,
  mockScheduleRun,
  serveSchedules,
} from '@tests/utils/schedule-mocks'
import { worker } from '@tests/test-extend'
import type { AuthContextValue } from '@/features/auth/AuthContext'
import { AuthContext } from '@/features/auth/AuthContext'
import { API_ENDPOINTS } from '@/api/endpoints'
import { RUN_WINDOW } from '@/api/hooks/useJobStatusCounts'
import { RunListPage } from '@/features/executions/components/RunListPage'
import i18n from '@/lib/i18n'
import { useUiStore } from '@/stores/uiStore'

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

// Mirrors the real /executions search schema so validateSearch matches what RunListPage reads.
const searchSchema = z.object({
  q: z.string().optional(),
  status: z
    .enum(['all', 'submitted', 'running', 'completed', 'failed', 'bookmarked'])
    .optional(),
  trigger: z.enum(['schedule', 'single']).optional(),
  group: z.enum(['none', 'date', 'schedule', 'tag']).optional(),
})

async function renderJobList(search = '') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  })

  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const authenticatedRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_authenticated',
    component: () => <Outlet />,
  })
  const executionsRoute = createRoute({
    getParentRoute: () => authenticatedRoute,
    path: '/execute',
    component: () => <Outlet />,
  })
  // Index route id `/_authenticated/execute/` — matches RunListPage's getRouteApi call.
  const listRoute = createRoute({
    getParentRoute: () => executionsRoute,
    path: '/',
    validateSearch: searchSchema,
    component: () => (
      <AuthContext.Provider value={anonymousAuth}>
        <RunListPage />
      </AuthContext.Provider>
    ),
  })

  const routeTree = rootRoute.addChildren([
    authenticatedRoute.addChildren([executionsRoute.addChildren([listRoute])]),
  ])
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/execute${search}`] }),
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

// Run-id chips truncate to runId.slice(0, 12) + "...", e.g. job-completed-001 → #job-complete...

/** Enough completed runs to spill past the first page of ten. */
function seedCompletedRuns(count: number) {
  for (let i = 0; i < count; i++) {
    const createdAt = new Date(Date.now() - (i + 1) * 60_000).toISOString()
    injectMockExecution({
      ...secondGribRunExecution,
      run_id: `job-completed-extra-${String(i + 1).padStart(2, '0')}`,
      created_at: createdAt,
      updated_at: createdAt,
    })
  }
}

describe('RunListPage Integration', () => {
  beforeEach(() => {
    localStorage.clear()
    resetJobsState()
    resetLensState()
    // No Tailwind in browser mode: the Base UI checkbox is an empty span with
    // no box, which Playwright treats as invisible. Give it one.
    if (!document.querySelector('[data-test-shim="checkbox"]')) {
      const style = document.createElement('style')
      style.setAttribute('data-test-shim', 'checkbox')
      style.textContent =
        '[data-slot="checkbox"]{display:inline-block;width:16px;height:16px}'
      document.head.appendChild(style)
    }
  })

  describe('rendering', () => {
    it('renders the page header', async () => {
      const screen = await renderJobList()
      await expect
        .element(screen.getByRole('heading', { level: 1, name: 'Runs' }))
        .toBeVisible()
    })

    it('renders the search input', async () => {
      const screen = await renderJobList()
      await expect
        .element(
          screen.getByPlaceholder('Search or filter, e.g. tag:production'),
        )
        .toBeVisible()
    })

    it('renders the status filter buttons', async () => {
      const screen = await renderJobList()
      for (const name of ['Submitted', 'Running', 'Completed', 'Failed']) {
        await expect
          .element(screen.getByRole('button', { name, exact: true }))
          .toBeVisible()
      }
    })

    it('renders runs from the API', async () => {
      const screen = await renderJobList()
      await expect
        .element(screen.getByTestId('run-row-job-completed-001'))
        .toBeVisible()
      await expect
        .element(screen.getByTestId('run-row-job-running-002'))
        .toBeVisible()
      await expect
        .element(screen.getByTestId('run-row-job-errored-003'))
        .toBeVisible()
      await expect
        .element(screen.getByTestId('run-row-job-submitted-004'))
        .toBeVisible()
    })

    it('falls back to "Untitled forecast" when the blueprint is unavailable', async () => {
      const screen = await renderJobList()
      await expect
        .element(screen.getByText('Untitled forecast').first())
        .toBeVisible()
    })
  })

  describe('status links', () => {
    it('shows the attempts of a restarted run as links to them', async () => {
      injectMockExecution({ ...splitPlotExecution, attempt_count: 7 })
      const { router, ...screen } = await renderJobList()
      const row = screen.getByTestId(`run-row-${splitPlotExecution.run_id}`)
      const chips = row.getByRole('group', { name: 'Attempts' })
      await expect.poll(() => chips.getByRole('link').elements().length).toBe(5)
      await expect.element(chips.getByText('+2')).toBeInTheDocument()
      const path = `/execute/${splitPlotExecution.run_id}`
      await expect
        .element(chips.getByRole('link', { name: 'Show attempt 6' }))
        .toHaveAttribute('href', `${path}?attempt=6`)
      // The latest attempt is what the plain address shows.
      await expect
        .element(chips.getByRole('link', { name: 'Show attempt 7' }))
        .toHaveAttribute('href', path)

      await row.getByRole('button', { name: /^7 attempts/ }).click()
      await screen.getByRole('link', { name: /^Attempt 1 / }).click()
      await expect
        .poll(() => router.state.location.search)
        .toMatchObject({ attempt: 1 })
    })

    it('links completed runs to their results', async () => {
      const screen = await renderJobList()
      await expect.element(screen.getByText('View results')).toBeVisible()
    })

    it('links failed runs to their error', async () => {
      const screen = await renderJobList()
      await expect.element(screen.getByText('View error')).toBeVisible()
    })

    it('links submitted runs to inspect', async () => {
      const screen = await renderJobList()
      await expect.element(screen.getByText('Inspect')).toBeVisible()
    })
  })

  describe('filtering', () => {
    it('filters to running runs', async () => {
      const screen = await renderJobList()
      await screen.getByRole('button', { name: 'Running', exact: true }).click()

      await expect
        .element(screen.getByTestId('run-row-job-running-002'))
        .toBeVisible()
      expect(screen.getByTestId('run-row-job-completed-001').query()).toBeNull()
    })

    it('filters to completed runs', async () => {
      const screen = await renderJobList()
      await screen
        .getByRole('button', { name: 'Completed', exact: true })
        .click()

      await expect
        .element(screen.getByTestId('run-row-job-completed-001'))
        .toBeVisible()
      expect(screen.getByTestId('run-row-job-running-002').query()).toBeNull()
    })

    it('returns to all runs when All is clicked', async () => {
      const screen = await renderJobList()
      await screen.getByRole('button', { name: 'Running', exact: true }).click()
      await expect
        .element(screen.getByTestId('run-row-job-running-002'))
        .toBeVisible()

      await screen.getByRole('button', { name: 'All', exact: true }).click()
      await expect
        .element(screen.getByTestId('run-row-job-completed-001'))
        .toBeVisible()
      await expect
        .element(screen.getByTestId('run-row-job-running-002'))
        .toBeVisible()
    })
  })

  describe('search', () => {
    it('filters runs by run id', async () => {
      const screen = await renderJobList()
      const search = screen.getByPlaceholder(
        'Search or filter, e.g. tag:production',
      )
      await search.fill('completed')
      await userEvent.keyboard('{Enter}')

      await expect
        .element(screen.getByTestId('run-row-job-completed-001'))
        .toBeVisible()
      expect(screen.getByTestId('run-row-job-running-002').query()).toBeNull()
    })
  })

  describe('across pages', () => {
    it('says so when the run window leaves older runs out', async () => {
      seedCompletedRuns(RUN_WINDOW)
      const screen = await renderJobList()
      await expect
        .element(screen.getByText(/^Showing the 300 most recent of \d+ runs\./))
        .toBeVisible()
    })

    it('a status filter spans the whole list, not the current page', async () => {
      seedCompletedRuns(12)
      const screen = await renderJobList()
      await screen
        .getByRole('button', { name: 'Completed', exact: true })
        .click()

      await expect.element(screen.getByText('Page 1 of 2')).toBeVisible()
      expect(screen.getByTestId('run-row-job-running-002').query()).toBeNull()

      await screen.getByRole('button', { name: 'Next', exact: true }).click()
      await expect.element(screen.getByText('Page 2 of 2')).toBeVisible()
      expect(screen.getByTestId('run-row-job-running-002').query()).toBeNull()
    })

    it('names the base times of the ticked runs, the newest forecast as A', async () => {
      for (const day of ['18', '19']) {
        injectMockExecution({
          ...splitPlotExecution,
          run_id: `plots-${day}`,
          status: 'completed',
          resolution: {
            source: { base_time: `2026-12-${day}T00:00:00+00:00` },
          },
        })
      }
      const { router, ...screen } = await renderJobList('?q=plots-')
      for (const day of ['18', '19']) {
        const row = screen.getByTestId(`run-row-plots-${day}`)
        await expect
          .element(row.getByText(`Base time 2026-12-${day} 00:00 UTC`))
          .toBeVisible()
        row.element().scrollIntoView({ block: 'center' })
        await row.getByRole('checkbox').click()
      }
      await expect
        .element(screen.getByText('2026-12-18 00:00', { exact: true }))
        .toBeVisible()
      await screen.getByRole('button', { name: 'Compare plots' }).click()
      await expect
        .poll(() => router.state.location.href)
        .toMatch(/^\/execute\/plots-19\?compare=plots-18&plot=map_plot/)
    })

    it('compares the plots of two runs that have none in common', async () => {
      const [[id, plot]] = Object.entries(splitPlotExecution.outputs ?? {})
      for (const block of ['map_plot', 'other_plot']) {
        injectMockExecution({
          ...splitPlotExecution,
          run_id: `plots-${block}`,
          status: 'completed',
          outputs: { [id]: { ...plot, original_block: block } },
        })
      }
      const { router, ...screen } = await renderJobList('?q=plots-')
      for (const block of ['map_plot', 'other_plot']) {
        const row = screen.getByTestId(`run-row-plots-${block}`)
        await expect.element(row).toBeVisible()
        row.element().scrollIntoView({ block: 'center' })
        await row.getByRole('checkbox').click()
      }
      await screen.getByRole('button', { name: 'Compare plots' }).click()
      await expect
        .poll(() => router.state.location.href)
        .toMatch(/^\/execute\/plots-\w+\?compare=plots-\w+&plot=map_plot/)
    })

    it('runs ticked on different pages stay selected for comparison', async () => {
      seedCompletedRuns(12)
      const screen = await renderJobList()
      await screen
        .getByRole('button', { name: 'Completed', exact: true })
        .click()
      await expect.element(screen.getByText('Page 1 of 2')).toBeVisible()

      // Seed order: the fixtures first, then the extras — 01 lands on page 1, 12 on page 2.
      const row1 = screen.getByTestId('run-row-job-completed-extra-01')
      await expect.element(row1).toBeVisible()
      // Long unstyled page: bring the row into the test viewport first.
      row1.element().scrollIntoView({ block: 'center' })
      await row1.getByRole('checkbox').click()
      await screen.getByRole('button', { name: 'Next', exact: true }).click()
      await expect.element(screen.getByText('Page 2 of 2')).toBeVisible()
      const row12 = screen.getByTestId('run-row-job-completed-extra-12')
      await expect.element(row12).toBeVisible()
      row12.element().scrollIntoView({ block: 'center' })
      await row12.getByRole('checkbox').click()

      await expect.element(screen.getByText('2 runs selected')).toBeVisible()
      // GRIB outputs only.
      const map = screen.getByRole('button', { name: 'Compare on the map' })
      await expect.element(map).toBeEnabled()
      await expect
        .element(screen.getByRole('button', { name: 'Compare plots' }))
        .toHaveAttribute('aria-disabled', 'true')
      const row11 = screen.getByTestId('run-row-job-completed-extra-11')
      // A comparison takes two runs.
      await expect
        .element(row11.getByRole('checkbox'))
        .toHaveAttribute('aria-disabled', 'true')
    })
  })

  describe('runs of a schedule', () => {
    const serve = (count: number) => {
      const ids = Array.from({ length: count }, (_, i) => `daily-${i + 1}`)
      ids.forEach((run_id, i) =>
        injectMockExecution({
          ...splitPlotExecution,
          run_id,
          blueprint_id: 'def-scheduled',
          status: i === 1 ? 'failed' : 'completed',
        }),
      )
      serveSchedules([mockSchedule('Daily', 'def-scheduled')], {
        Daily: ids.map((id, i) =>
          mockScheduleRun(id, String(i + 1).padStart(2, '0')),
        ),
      })
    }
    beforeEach(() => useUiStore.getState().reset())

    it('say how many the row leaves out, and show all once it is open', async () => {
      serve(20)
      const screen = await renderJobList()
      const row = screen.getByTestId('schedule-row-Daily')
      const last = row.getByRole('group', { name: 'Last runs' })
      await expect.element(last.getByText('+6')).toBeVisible()

      await row.getByRole('button', { name: 'Show 20 runs of Daily' }).click()
      await expect
        .element(row.getByRole('heading', { name: 'Run history' }))
        .toBeVisible()
      await expect
        .element(row.getByRole('button', { name: 'All runs' }))
        .toHaveAttribute('aria-pressed', 'true')
      const marks = row.getByRole('link', { name: /^2026-12-\d\d 06:00/ })
      // The marks of the closed row stay in place, unseen.
      await expect.poll(() => marks.elements().length).toBe(20 + 14)
    })

    it('fold into one row that opens to list them', async () => {
      serve(12)
      const screen = await renderJobList()
      const row = screen.getByTestId('schedule-row-Daily')
      await expect.element(row).toBeVisible()
      await expect
        .element(screen.getByTestId('run-row-job-completed-001'))
        .toBeVisible()
      const runs = row.getByTestId(/^run-row-/)
      expect(runs.elements()).toHaveLength(0)

      await row.getByRole('button', { name: 'Show 12 runs of Daily' }).click()
      await expect.poll(() => runs.elements().length).toBe(10)
      await row.getByRole('button', { name: 'Show 2 more' }).click()
      await expect.poll(() => runs.elements().length).toBe(12)
      await row.getByRole('button', { name: 'Hide 12 runs of Daily' }).click()
      await expect.poll(() => runs.elements().length).toBe(0)
    })

    it('are listed right away when the list is filtered', async () => {
      serve(3)
      const screen = await renderJobList('?status=failed')
      const row = screen.getByTestId('schedule-row-Daily')
      await expect.element(row.getByTestId('run-row-daily-2')).toBeVisible()
      expect(row.getByTestId(/^run-row-/).elements()).toHaveLength(1)
      await expect
        .element(row.getByRole('button', { name: 'Hide 1 run of Daily' }))
        .toBeVisible()
    })

    it('show the timing of their schedule, other runs that they are single', async () => {
      serve(1)
      const screen = await renderJobList('?group=date')
      const scheduled = screen.getByTestId('run-row-daily-1')
      await expect
        .element(scheduled.getByRole('img', { name: 'Schedule' }))
        .toBeInTheDocument()
      const single = screen.getByTestId('run-row-job-completed-001')
      await expect
        .element(single.getByRole('img', { name: 'Single run' }))
        .toBeInTheDocument()
      await expect
        .element(single.getByText('Single run', { exact: true }))
        .toBeVisible()

      await scheduled
        .getByRole('button', { name: 'Every day at 06:00 UTC' })
        .click()
      await expect.element(single).not.toBeInTheDocument()
      await expect.element(scheduled).toBeVisible()
    })

    it('and single runs can be shown on their own', async () => {
      serve(3)
      const screen = await renderJobList()
      const scheduled = screen.getByTestId('schedule-row-Daily')
      const single = screen.getByTestId('run-row-job-completed-001')
      const all = screen.getByRole('button', { name: /^All \d|^All$/ })
      await expect.element(single).toBeVisible()

      await screen.getByRole('button', { name: 'Scheduled' }).click()
      await expect.element(single).not.toBeInTheDocument()
      await expect.element(scheduled).toBeVisible()
      // Still folded, and the status counts follow.
      expect(scheduled.getByTestId(/^run-row-/).elements()).toHaveLength(0)
      await expect.element(all).toHaveTextContent('All3')
      expect(screen.router.state.location.search).toEqual({
        trigger: 'schedule',
      })

      await screen.getByRole('button', { name: 'Single', exact: true }).click()
      await expect.element(scheduled).not.toBeInTheDocument()
      await expect.element(single).toBeVisible()
    })

    it('have no sign while the schedules are unknown', async () => {
      serve(1)
      worker.use(
        http.get(API_ENDPOINTS.schedule.list, () =>
          HttpResponse.json({ detail: 'broken' }, { status: 400 }),
        ),
      )
      const screen = await renderJobList('?group=date')
      const row = screen.getByTestId('run-row-job-completed-001')
      await expect.element(row).toBeVisible()
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(row.getByRole('img', { name: 'Single run' }).query()).toBeNull()
      await expect
        .element(screen.getByRole('button', { name: 'Scheduled' }))
        .toBeDisabled()
    })

    it('are listed one by one when grouped by date', async () => {
      serve(3)
      const screen = await renderJobList('?group=date')
      await expect.element(screen.getByTestId('run-row-daily-1')).toBeVisible()
      expect(screen.getByTestId('schedule-row-Daily').elements()).toHaveLength(
        0,
      )
    })
  })
})
