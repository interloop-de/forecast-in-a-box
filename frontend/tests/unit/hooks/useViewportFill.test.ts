/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { afterEach, describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { act } from 'react'
import { useViewportFill } from '@/hooks/useViewportFill'

/** A target below a panel of 100 px, itself below 50 px of page. */
function page() {
  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;top:0;left:0'
  host.innerHTML =
    '<div style="height:50px"></div><div id="panel" style="height:100px"></div><div></div>'
  document.body.append(host)
  return host.lastElementChild as HTMLDivElement
}

describe('useViewportFill', () => {
  afterEach(() => {
    document.getElementById('panel')?.parentElement?.remove()
  })

  it.each([
    [undefined, 150],
    ['#panel', 50],
  ])('leaves out the height of %s', (ignore, above) => {
    const target = page()
    const { result } = renderHook(() =>
      useViewportFill(true, { minPx: 0, insetPx: 0, ignore }),
    )
    act(() => result.current.ref(target))
    expect(result.current.height).toBe(window.innerHeight - above)
  })
})
