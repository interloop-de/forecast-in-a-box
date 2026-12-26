/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { ImageOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { outputTitle } from '../dims'
import { useJobResultBlob } from '../useJobResult'
import { useInViewOnce } from './useInViewOnce'
import type { OutputAdapter, OutputItem, ThumbnailProps } from '../types'
import { cn } from '@/lib/utils'

/** Browser-rendering mime: trust the stored mime if the adapter advertises it
 * (real JPEG/WebP), else fall back to the adapter's primary mime (post-sniff
 * adapter selection guarantees that's the right bucket). */
function browserImageMime(item: OutputItem, adapter: OutputAdapter): string {
  if (adapter.id === 'image-vector') return 'image/svg+xml'
  if (adapter.mimeTypes.includes(item.mimeType)) return item.mimeType
  return adapter.mimeTypes[0] ?? 'image/png'
}

export function ImageThumbnail({
  item,
  adapter,
  fit = 'cover',
}: ThumbnailProps & {
  /** `contain` shows the whole plot in a taller frame, `cover` fills it. */
  fit?: 'cover' | 'contain'
}) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInViewOnce(ref)
  const [url, setUrl] = useState<string | null>(null)
  // Fetched once near the viewport; the full viewer reuses this blob.
  const { data, isError } = useJobResultBlob(
    item.jobId,
    item.taskId,
    inView && item.isAvailable,
    item.attempt,
  )
  const blob = data?.blob

  useEffect(() => {
    if (!blob) return
    const tagged = new Blob([blob], { type: browserImageMime(item, adapter) })
    const createdUrl = URL.createObjectURL(tagged)
    setUrl(createdUrl)
    return () => URL.revokeObjectURL(createdUrl)
  }, [adapter, blob, item])

  const frame = fit === 'contain' ? 'aspect-4/3' : 'aspect-video'
  if (isError) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-md bg-muted',
          frame,
        )}
      >
        <ImageOff className="h-8 w-8 text-muted-foreground" />
      </div>
    )
  }

  return (
    <div ref={ref} className={cn('overflow-hidden rounded-md bg-muted', frame)}>
      {url ? (
        <img
          src={url}
          alt={outputTitle(item)}
          className={cn(
            'h-full w-full',
            // Enlarged past the white margin and axis labels of a map plot.
            fit === 'contain' ? 'object-contain' : 'scale-120 object-cover',
          )}
        />
      ) : (
        <div className="h-full w-full animate-pulse bg-muted-foreground/10" />
      )}
    </div>
  )
}
