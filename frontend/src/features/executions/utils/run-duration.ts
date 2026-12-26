/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import type { TFunction } from 'i18next'
import type { JobExecutionDetail } from '@/api/types/job.types'
import { isTerminalStatus } from '@/api/types/job.types'

/** Run time in its two largest units, e.g. "2 m 24 s". */
export function runDuration(
  attempt: JobExecutionDetail,
  t: TFunction<'executions'>,
) {
  const end = isTerminalStatus(attempt.status)
    ? new Date(attempt.updated_at)
    : new Date()
  const secs = Math.max(
    0,
    Math.round((end.getTime() - new Date(attempt.created_at).getTime()) / 1000),
  )
  const [d, h, m, s] = [
    Math.floor(secs / 86400),
    Math.floor(secs / 3600) % 24,
    Math.floor(secs / 60) % 60,
    secs % 60,
  ]
  if (d) return t('attempts.duration.days', { a: d, b: h })
  if (h) return t('attempts.duration.hours', { a: h, b: m })
  if (m) return t('attempts.duration.minutes', { a: m, b: s })
  return t('attempts.duration.seconds', { a: s })
}
