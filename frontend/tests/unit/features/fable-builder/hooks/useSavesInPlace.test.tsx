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
import { HttpResponse, http } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { worker } from '@tests/test-extend'
import type { ReactNode } from 'react'
import { API_ENDPOINTS } from '@/api/endpoints'
import { useSavesInPlace } from '@/features/fable-builder/hooks/useSavesInPlace'
import { useFableBuilderStore } from '@/features/fable-builder/stores/fableBuilderStore'

function renderSaves() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return renderHook(() => useSavesInPlace('mine'), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
}

describe('useSavesInPlace', () => {
  beforeEach(() => useFableBuilderStore.getState().reset())

  it('saves a new workflow when the open one cannot be read', async () => {
    worker.use(
      http.get(API_ENDPOINTS.fable.get, () =>
        HttpResponse.json({ detail: 'down' }, { status: 500 }),
      ),
    )
    const { result } = await renderSaves()
    await expect.poll(() => result.current).toBe(false)
  })
})
