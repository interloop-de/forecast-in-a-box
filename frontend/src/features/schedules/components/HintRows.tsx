/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Facts of a run in its tooltip, name and value side by side. */

import { formatInZoneWithOffset } from '@/lib/datetime'

/** A line break in a value starts a new line. */
export function HintRows({
  rows,
}: {
  rows: ReadonlyArray<ReadonlyArray<string>>
}) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tabular-nums">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** One line per base time; empty without any. */
export function baseTimeLines(
  times: ReadonlyArray<number>,
  timeZone: string,
): string {
  return times
    .map((time) =>
      formatInZoneWithOffset(new Date(time), timeZone, 'yyyy-MM-dd HH:mm'),
    )
    .join('\n')
}
