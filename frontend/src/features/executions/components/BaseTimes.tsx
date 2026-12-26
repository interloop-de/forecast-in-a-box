/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The base times of a run, oldest first; its sources can differ. */

import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { baseTimesOf } from '../utils/run-comparison'
import type { RunWithBaseTime } from '../hooks/useRunsWithBaseTime'
import { useServerTime } from '@/api/hooks/useSchedules'
import { formatInZone } from '@/lib/datetime'

export function BaseTimes({ run }: { run: RunWithBaseTime }) {
  const { t } = useTranslation('executions')
  const { timeZone } = useServerTime()
  const times = baseTimesOf(run)
  if (times.length === 0) return t('compareRuns.unknown')
  return times.map((at, i) => (
    <Fragment key={at}>
      {i > 0 && ', '}
      <span className="whitespace-nowrap">
        {formatInZone(at, timeZone, 'yyyy-MM-dd HH:mm')}
      </span>
    </Fragment>
  ))
}
