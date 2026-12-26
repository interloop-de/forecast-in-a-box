/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { useState } from 'react'
import { HttpResponse, http } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { worker } from '@tests/test-extend'
import { renderWithRouter } from '@tests/utils/render'
import {
  mockSchedule,
  serveEditableSchedules,
} from '@tests/utils/schedule-mocks'
import type { Locator } from 'vitest/browser'
import { API_ENDPOINTS } from '@/api/endpoints'
import { FableBuilderPage } from '@/features/fable-builder/components/FableBuilderPage'
import { useFableBuilderStore } from '@/features/fable-builder/stores/fableBuilderStore'
import { ONEOFF_TAG, withReplacesTag } from '@/lib/system-tags'

vi.mock('@/hooks/useMedia', () => ({ useMedia: () => true }))
vi.mock('@/features/fable-builder/hooks/useURLStateSync', () => ({
  useURLStateSync: () => ({ loadedFromURL: false }),
}))
vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({ authType: 'anonymous', isAuthenticated: true }),
}))
vi.mock('@/hooks/useUser', () => ({
  useUser: () => ({ data: { id: 'anonymous', is_superuser: true } }),
}))

const plugin = { store: 'ecmwf', local: 'ecmwf-base' }
/** Wire format: a list of routable blocks. */
const builder = {
  blocks: [
    {
      instance_id: 'source1',
      plugin,
      factory: 'operationalForecastSource',
      instance: {
        configuration_values: {
          source: 'mars',
          forecast: 'aifs-ens',
          base_time: '2026-01-01T00:00:00',
        },
        input_ids: {},
      },
    },
    {
      instance_id: 'sink1',
      plugin,
      factory: 'zarrSink',
      instance: {
        configuration_values: { path: '/tmp/output.zarr' },
        input_ids: { dataset: 'source1' },
      },
    },
  ],
}

/** Blueprint `copy` is the hidden copy of `mine` that a schedule runs. */
function serveWorkflows() {
  const saved: Array<Record<string, unknown>> = []
  worker.use(
    http.get(API_ENDPOINTS.fable.get, ({ request }) => {
      const params = new URL(request.url).searchParams
      const id = params.get('blueprint_id')
      const isCopy = id === 'copy'
      return HttpResponse.json({
        blueprint_id: id,
        version: Number(params.get('version') ?? 2),
        builder,
        display_name: isCopy ? 'Daily' : 'My workflow',
        display_description: '',
        tags: isCopy ? [{ key: ONEOFF_TAG, value: '' }] : [],
        parent_id: isCopy ? 'mine' : null,
        created_at: '2026-12-01T00:00:00+00:00',
        updated_at: '2026-12-01T00:00:00+00:00',
      })
    }),
    http.post(API_ENDPOINTS.fable.create, async ({ request }) => {
      saved.push((await request.json()) as Record<string, unknown>)
      return HttpResponse.json({ blueprint_id: 'created', version: 1 })
    }),
  )
  return saved
}

/** Dialogs are unstyled here: their overlay would take a real click. */
async function clickInDialog(button: Locator) {
  await expect.element(button).toBeInTheDocument()
  ;(button.element() as HTMLElement).click()
}

describe('Schedules in the builder', () => {
  beforeEach(() => {
    localStorage.clear()
    useFableBuilderStore.getState().reset()
  })

  it('changes the settings from the schedule in the graph, not the open workflow', async () => {
    serveWorkflows()
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'copy')])
    const screen = await renderWithRouter(
      <FableBuilderPage fableId="copy" version={1} scheduleId="Daily" />,
    )
    const node = '[data-id="__schedule__"] button'
    await expect
      .poll(() => document.querySelector(node)?.textContent)
      .toMatch(/06:00/)
    await expect
      .element(screen.getByText('2 blocks', { exact: false }))
      .toBeInTheDocument()
    useFableBuilderStore
      .getState()
      .updateBlockConfig('source1', 'forecast', 'ifs')

    document.querySelector<HTMLElement>(node)!.click()
    const dialog = screen.getByRole('alertdialog')
    await expect
      .element(dialog.getByText('The workflow stays the same.'))
      .toBeInTheDocument()
    await dialog.getByLabelText('Name').fill('Renamed')
    await clickInDialog(dialog.getByRole('button', { name: 'Save settings' }))
    await expect.poll(() => schedules.at(-1)?.display_name).toBe('Renamed')
    // Still there, and still to be applied.
    expect(
      useFableBuilderStore.getState().fable.blocks.source1.configuration_values
        .forecast,
    ).toBe('ifs')
    await expect
      .element(screen.getByRole('button', { name: 'Apply to schedule' }))
      .toBeEnabled()
    await expect.poll(() => document.querySelector(node)).not.toBeNull()
  })

  it('says that a schedule is edited and puts the workflow on it', async () => {
    const saved = serveWorkflows()
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'copy')])
    const screen = await renderWithRouter(
      <FableBuilderPage fableId="copy" version={1} scheduleId="Daily" />,
    )
    await expect
      .element(
        screen.getByRole('link', {
          name: /^Editing the workflow of this schedule/,
        }),
      )
      .toHaveAttribute('href', '/schedules/Daily')

    useFableBuilderStore
      .getState()
      .updateBlockConfig('source1', 'forecast', 'ifs')
    await screen.getByRole('button', { name: 'Apply to schedule' }).click()
    const dialog = screen.getByRole('alertdialog')
    await expect
      .element(dialog.getByText(/Earlier runs keep theirs/))
      .toBeVisible()
    // The settings stay, so they are folded away.
    await expect
      .element(dialog.getByRole('button', { name: /^Schedule settings/ }))
      .toHaveAttribute('aria-expanded', 'false')
    await clickInDialog(
      dialog.getByRole('button', { name: 'Advanced: run environment' }),
    )
    await dialog.getByLabelText('Hosts').fill('3')
    await clickInDialog(
      dialog.getByRole('button', { name: 'Apply to schedule' }),
    )

    await expect
      .poll(() => schedules)
      .toMatchObject([
        { experiment_id: 'Daily', enabled: false },
        {
          blueprint_id: 'created',
          blueprint_version: 1,
          display_name: 'Daily',
          tags: expect.arrayContaining(withReplacesTag([], 'Daily')),
        },
      ])
    // Back in the builder, the schedule is edited with its new workflow.
    await expect
      .poll(() => useFableBuilderStore.getState())
      .toMatchObject({
        fableId: 'created',
        scheduleId: 'new-1',
        fable: { environment: { hosts: 3 } },
      })
    expect(saved).toMatchObject([
      { parent_id: 'copy', tags: [{ key: ONEOFF_TAG }] },
    ])
  })

  it('offers the schedules that run a copy of the workflow', async () => {
    serveWorkflows()
    serveEditableSchedules([
      mockSchedule('Daily', 'copy'),
      mockSchedule('Other', 'other'),
    ])
    const screen = await renderWithRouter(<FableBuilderPage fableId="mine" />)
    await expect
      .element(screen.getByRole('link', { name: 'Runs on schedule Daily' }))
      .toBeVisible()
    // The workflow is not a schedule: running it once stays the main action.
    await expect
      .element(screen.getByRole('button', { name: 'Run once' }))
      .toBeVisible()
    await screen.getByRole('button', { name: 'More submit options' }).click()
    await expect
      .element(screen.getByRole('menuitem', { name: /^Create new schedule/ }))
      .toBeVisible()
    await screen
      .getByRole('menuitem', { name: /^Apply to schedule Daily/ })
      .click()
    await expect
      .element(screen.getByRole('alertdialog').getByText(/Earlier runs/))
      .toBeVisible()
  })

  it('keeps the schedule when the workflow is applied unchanged', async () => {
    const saved = serveWorkflows()
    const schedules = serveEditableSchedules([mockSchedule('Daily', 'copy')])
    const screen = await renderWithRouter(
      <FableBuilderPage fableId="copy" version={1} scheduleId="Daily" />,
    )
    await screen.getByRole('button', { name: 'Apply to schedule' }).click()
    await clickInDialog(
      screen
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Apply to schedule' }),
    )
    await expect.poll(() => screen.getByRole('alertdialog').query()).toBeNull()
    expect(schedules).toMatchObject([
      { experiment_id: 'Daily', enabled: true, experiment_version: 1 },
    ])
    expect(saved).toEqual([])
  })

  it('shows the check again when the same workflow is opened twice', async () => {
    serveWorkflows()
    serveEditableSchedules([mockSchedule('Daily', 'copy')])
    function Reopen() {
      const [visit, setVisit] = useState(1)
      return (
        <>
          <button onClick={() => setVisit(visit + 1)}>Visit {visit}</button>
          <FableBuilderPage
            key={visit}
            fableId="copy"
            version={1}
            scheduleId="Daily"
          />
        </>
      )
    }
    const screen = await renderWithRouter(<Reopen />)
    const checked = () =>
      useFableBuilderStore.getState().validationState !== null
    await expect.poll(checked).toBe(true)
    await screen.getByRole('button', { name: 'Visit 1' }).click()
    await expect
      .element(screen.getByRole('button', { name: 'Visit 2' }))
      .toBeVisible()
    // Longer than the pause before a check.
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(checked()).toBe(true)
  })

  it('says so when an earlier workflow is put back on the schedule', async () => {
    serveWorkflows()
    serveEditableSchedules([
      mockSchedule('Old', 'copy', { enabled: false }),
      mockSchedule('Daily', 'newer', {
        created_at: '2026-12-22T09:00:00+00:00',
        tags: withReplacesTag([], 'Old'),
      }),
    ])
    const screen = await renderWithRouter(
      <FableBuilderPage fableId="copy" version={1} scheduleId="Daily" />,
    )
    await expect
      .element(
        screen.getByRole('link', {
          name: /^Editing the workflow of this schedule · starting from the workflow used until 22 Dec 09:00/,
        }),
      )
      .toBeVisible()
  })

  it('still knows the schedule after a variation has run', async () => {
    serveWorkflows()
    // `copy` was made from the workflow that the schedule runs.
    serveEditableSchedules([mockSchedule('Daily', 'mine')])
    const screen = await renderWithRouter(
      <FableBuilderPage fableId="copy" version={1} />,
    )
    await expect
      .element(
        screen.getByRole('link', {
          name: 'Single run · variation of schedule Daily',
        }),
      )
      .toBeVisible()
  })

  it('says that a workflow without a schedule is a single run', async () => {
    serveWorkflows()
    serveEditableSchedules([mockSchedule('Daily', 'other')])
    const screen = await renderWithRouter(
      <FableBuilderPage fableId="copy" version={1} />,
    )
    await expect
      .element(screen.getByText('Single run', { exact: true }))
      .toBeVisible()
  })

  it('opens a variation that runs once', async () => {
    serveWorkflows()
    serveEditableSchedules([mockSchedule('Daily', 'copy', { enabled: false })])
    const screen = await renderWithRouter(
      <FableBuilderPage fableId="copy" version={1} />,
    )
    await expect
      .element(
        screen.getByRole('link', {
          name: 'Single run · variation of schedule Daily',
        }),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Run once' }))
      .toBeVisible()
  })

  it('saves the copy of a schedule as a workflow of its own', async () => {
    const saved = serveWorkflows()
    serveEditableSchedules([mockSchedule('Daily', 'copy')])
    const screen = await renderWithRouter(
      <FableBuilderPage fableId="copy" version={1} scheduleId="Daily" />,
    )
    await screen.getByRole('button', { name: 'Save workflow' }).click()
    await screen.getByRole('button', { name: 'Save', exact: true }).click()
    await expect.poll(() => saved).toMatchObject([{ parent_id: 'copy' }])
    // The builder still edits the schedule.
    await expect
      .element(
        screen.getByRole('link', {
          name: /^Editing the workflow of this schedule/,
        }),
      )
      .toBeVisible()
  })
})
