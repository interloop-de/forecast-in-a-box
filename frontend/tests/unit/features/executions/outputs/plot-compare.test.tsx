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
import { HttpResponse, delay, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { worker } from '@tests/test-extend'
import { renderWithProviders } from '@tests/utils/render'
import type {
  OutputItem,
  ViewerCompare,
} from '@/features/executions/outputs/types'
import { API_ENDPOINTS } from '@/api/endpoints'
import { imageRasterAdapter } from '@/features/executions/outputs/adapters/image'
import ImageViewer from '@/features/executions/outputs/viewers/ImageViewer'

const item = (attempt: number): OutputItem => ({
  jobId: 'job-completed-001',
  taskId: 'plot',
  attempt,
  mimeType: 'image/png',
  originalBlock: 'block-plot',
  blockName: 'Map Plot',
  isAvailable: true,
})

async function pngOfWidth(width: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, width / 2)
  canvas.getContext('2d')?.fillRect(0, 0, width, width / 2)
  return canvas.convertToBlob({ type: 'image/png' })
}

// Attempt N is N x 100 px wide; attempt 3 takes a moment.
function serveImagesPerAttempt() {
  worker.use(
    http.get(API_ENDPOINTS.job.outputContent, async ({ request }) => {
      const attempt = new URL(request.url).searchParams.get('attempt_count')
      if (attempt === '3') await delay(300)
      return new HttpResponse(await pngOfWidth(Number(attempt) * 100), {
        headers: { 'Content-Type': 'image/png' },
      })
    }),
  )
}

function compareWith(
  other: number | null,
  mode: 'side' | 'swipe' | 'flicker' = 'side',
): ViewerCompare {
  return {
    active: {
      mode,
      names: { a: 'Attempt 4', b: `Attempt ${other ?? 2}` },
      item: other === null ? null : item(other),
      note: other === null ? 'Attempt 2 did not produce this plot.' : undefined,
    },
  }
}

const viewer = (compare: ViewerCompare) => (
  <ImageViewer
    item={item(4)}
    adapter={imageRasterAdapter}
    onClose={() => {}}
    compare={compare}
  />
)

const plot = (attempt: number) =>
  document.querySelector<HTMLImageElement>(
    `[role=dialog] img[alt^="Attempt ${attempt} "]`,
  )

describe('plot comparison in the image viewer', () => {
  it('draws the other attempt as wide as the open plot', async () => {
    serveImagesPerAttempt()
    await renderWithProviders(viewer(compareWith(2)))
    await expect.poll(() => plot(4)?.naturalWidth).toBe(400)
    await expect.poll(() => plot(2)?.naturalWidth).toBe(200)
    expect(plot(2)?.width).toBe(400)
    expect(plot(2)?.height).toBe(200)
    expect(plot(2)?.style.transform).toBe(plot(4)?.style.transform)
  })

  it('asks the other run for its plot', async () => {
    const asked: Array<string> = []
    worker.use(
      http.get(API_ENDPOINTS.job.outputContent, async ({ request }) => {
        const params = new URL(request.url).searchParams
        asked.push(
          ['run_id', 'dataset_id', 'attempt_count']
            .map((key) => params.get(key))
            .join(' '),
        )
        return new HttpResponse(await pngOfWidth(100), {
          headers: { 'Content-Type': 'image/png' },
        })
      }),
    )
    const compare = compareWith(2)
    compare.active!.item = {
      ...item(2),
      jobId: 'other-run',
      taskId: 'other-plot',
    }
    await renderWithProviders(viewer(compare))
    await expect.poll(() => plot(2)?.naturalWidth).toBe(100)
    expect(asked).toContain('other-run other-plot 2')
  })

  it('says why the other attempt has no plot', async () => {
    serveImagesPerAttempt()
    const screen = await renderWithProviders(viewer(compareWith(null)))
    await expect
      .element(screen.getByText('Attempt 2 did not produce this plot.'))
      .toBeVisible()
    await expect.poll(() => plot(4)?.naturalWidth).toBe(400)
  })

  it('never shows one attempt under the name of another', async () => {
    serveImagesPerAttempt()
    function Harness() {
      const [other, setOther] = useState(2)
      return (
        <>
          <button type="button" onClick={() => setOther(3)}>
            other
          </button>
          {viewer(compareWith(other))}
        </>
      )
    }
    const screen = await renderWithProviders(<Harness />)
    await expect.poll(() => plot(2)?.naturalWidth).toBe(200)

    ;(
      screen.getByRole('button', { name: 'other' }).element() as HTMLElement
    ).click()
    // Side B is empty until attempt 3 has loaded.
    await expect.poll(() => plot(2)).toBeNull()
    expect(plot(3)).toBeNull()
    await expect.poll(() => plot(3)?.naturalWidth).toBe(300)
  })

  describe('stepping to the next plot', () => {
    // The task id is the width of the plot.
    const plotOf = (attempt: number, taskId: string) => ({
      ...item(attempt),
      taskId,
    })
    const widths = () => [plot(4), plot(2)].map((img) => img?.naturalWidth)
    const isBusy = () =>
      [plot(4), plot(2)].map((img) => img?.getAttribute('aria-busy'))

    async function step(answer: (attempt: string) => Promise<Response | null>) {
      worker.use(
        http.get(API_ENDPOINTS.job.outputContent, async ({ request }) => {
          const params = new URL(request.url).searchParams
          const task = params.get('dataset_id') ?? ''
          const other =
            task === '300' && (await answer(params.get('attempt_count') ?? ''))
          return (
            other ||
            new HttpResponse(await pngOfWidth(Number(task)), {
              headers: { 'Content-Type': 'image/png' },
            })
          )
        }),
      )
      function Harness() {
        const [task, setTask] = useState('100')
        const compare = compareWith(2)
        compare.active!.item = plotOf(2, task)
        return (
          <>
            <button type="button" onClick={() => setTask('300')}>
              step
            </button>
            <ImageViewer
              item={plotOf(4, task)}
              adapter={imageRasterAdapter}
              onClose={() => {}}
              compare={compare}
            />
          </>
        )
      }
      const screen = await renderWithProviders(<Harness />)
      await expect.poll(widths).toEqual([100, 100])
      ;(
        screen.getByRole('button', { name: 'step' }).element() as HTMLElement
      ).click()
      return screen
    }

    it('shows both new plots together', async () => {
      let open = () => {}
      const held = new Promise<void>((resolve) => (open = resolve))
      await step(async (attempt) => {
        if (attempt === '2') await held
        return null
      })
      await expect.poll(isBusy).toEqual(['true', 'true'])
      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(widths()).toEqual([100, 100])
      open()
      await expect.poll(widths).toEqual([300, 300])
      await expect.poll(isBusy).toEqual(['false', 'false'])
    })

    it('never keeps the last plot for one that failed, and offers a retry', async () => {
      let isDown = true
      const screen = await step((attempt) =>
        Promise.resolve(
          attempt === '2' && isDown
            ? HttpResponse.json(null, { status: 500 })
            : null,
        ),
      )
      await expect
        .element(screen.getByText('This plot could not be loaded.'))
        .toBeVisible()
      expect(plot(2)).toBeNull()
      await expect.poll(widths).toEqual([300, undefined])

      isDown = false
      await screen.getByRole('button', { name: 'Try again' }).click()
      await expect.poll(widths).toEqual([300, 300])
    })

    it('says when an answer is not an image', async () => {
      const screen = await step((attempt) =>
        Promise.resolve(attempt === '2' ? HttpResponse.text('no image') : null),
      )
      await expect
        .element(screen.getByText('This plot could not be loaded.'))
        .toBeVisible()
      expect(plot(2)).toBeNull()
    })
  })

  it('moves the swipe divider with the keyboard', async () => {
    serveImagesPerAttempt()
    const screen = await renderWithProviders(viewer(compareWith(2, 'swipe')))
    const divider = screen.getByRole('slider', { name: 'Comparison divider' })
    await expect.element(divider).toHaveAttribute('aria-valuenow', '50')
    ;(divider.element() as HTMLElement).focus()
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    await expect.element(divider).toHaveAttribute('aria-valuenow', '46')
    await userEvent.keyboard('{End}')
    await expect.element(divider).toHaveAttribute('aria-valuenow', '100')
    await userEvent.keyboard('{Home}{ArrowUp}')
    await expect.element(divider).toHaveAttribute('aria-valuenow', '2')
  })
})
