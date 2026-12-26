/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Lays the runs of a schedule out on a time axis of equal cells. */

import type { JobStatus } from '@/api/types/job.types'
import { parseUtc } from '@/features/executions/outputs/run-pairing'
import { slotTime } from '@/features/schedules/utils/slot-time'
import { formatInZone, zonedNaiveToInstant } from '@/lib/datetime'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
/** Runs on a lane that are still told apart easily. */
const MARKS_PER_LANE = 96
const HOURS_PER_CELL = 3

/** `day` covers 24 hours, `days` whole days, `all` every run. */
export type LaneRange = 'day' | 'days' | 'all'

export interface LaneWindow {
  /** Epoch ms of each cell's start, plus the end of the last cell. */
  bounds: Array<number>
  /** date-fns pattern that names a cell. */
  cellPattern: string
  /** Names a cell that starts on the same day as the one before. */
  sameDayPattern?: string
}

/** The last 24 hours in `timeZone`, up to the end of the current cell. */
export function hoursWindow(now: number, timeZone: string): LaneWindow {
  const today = dayStart(now, timeZone)
  const cell = HOURS_PER_CELL * HOUR_MS
  const end = today + (Math.floor((now - today) / cell) + 1) * cell
  const cells = 24 / HOURS_PER_CELL
  return {
    bounds: Array.from(
      { length: cells + 1 },
      (_, i) => end + (i - cells) * cell,
    ),
    cellPattern: 'HH:mm',
  }
}

/** The last `days` days in `timeZone`, today included. */
export function daysWindow(
  now: number,
  days: number,
  timeZone: string,
): LaneWindow {
  const today = dayStart(now, timeZone)
  return {
    bounds: Array.from({ length: days + 1 }, (_, i) =>
      // Noon keeps clear of the hour that a clock change adds or drops.
      dayStart(today + (i - days + 1) * DAY_MS + DAY_MS / 2, timeZone),
    ),
    cellPattern: 'd MMM',
  }
}

/** Cell sizes of a window around given times, in minutes and in days. */
const MINUTE_STEPS = [5, 10, 15, 30, 60, 120, 180, 360, 720]
const DAY_STEPS = [1, 2, 7, 14, 28, 56, 112, 364]
const MAX_CELLS = 8

/** The smallest window of round cells that shows `from` and `to`. */
export function spanWindow(
  from: number,
  to: number,
  timeZone: string,
): LaneWindow {
  const day = dayStart(from, timeZone)
  for (const minutes of MINUTE_STEPS) {
    const cell = (minutes * HOUR_MS) / 60
    const start = day + Math.floor((from - day) / cell) * cell
    const count = Math.floor((to - start) / cell) + 1
    if (count <= MAX_CELLS) {
      return {
        bounds: Array.from({ length: count + 1 }, (_, i) => start + i * cell),
        cellPattern: 'd MMM HH:mm',
        sameDayPattern: 'HH:mm',
      }
    }
  }
  const total = Math.floor((to - day) / DAY_MS) + 1
  const days =
    DAY_STEPS.find((step) => total <= step * MAX_CELLS) ??
    Math.ceil(total / MAX_CELLS)
  return {
    bounds: Array.from({ length: Math.ceil(total / days) + 1 }, (_, i) =>
      dayStart(day + i * days * DAY_MS + DAY_MS / 2, timeZone),
    ),
    cellPattern: 'd MMM',
  }
}

/** Runs of a history that is shown whole, and those kept beside a run in a longer one. */
const WHOLE_HISTORY = 60
const BESIDE = 24

/** Part of a long history around the given runs; null when all of it can be shown. */
export function partAround(
  /** Oldest first. */
  runs: ReadonlyArray<LaneRun & { run_id: string }>,
  runIds: ReadonlyArray<string>,
): { from: number; to: number } | null {
  if (runs.length <= WHOLE_HISTORY) return null
  const places = runs.flatMap((run, i) =>
    runIds.includes(run.run_id) ? i : [],
  )
  if (places.length === 0) return null
  const at = (i: number) =>
    parseUtc(slotTime(runs[Math.min(Math.max(0, i), runs.length - 1)]))
  return {
    from: at(places[0] - BESIDE),
    to: at(places[places.length - 1] + BESIDE),
  }
}

function dayStart(at: number, timeZone: string): number {
  const day = formatInZone(at, timeZone, 'yyyy-MM-dd')
  return zonedNaiveToInstant(`${day}T00:00:00`, timeZone).getTime()
}

/** The range in which each run of the schedules gets its own mark. */
export function defaultRange(
  cronExprs: ReadonlyArray<string>,
  days: number,
): LaneRange {
  const busiest = Math.max(0, ...cronExprs.map(slotsPerDay))
  return busiest * days > MARKS_PER_LANE ? 'day' : 'days'
}

/** Slots on a day the schedule runs. */
function slotsPerDay(cronExpr: string): number {
  const [minutes = '*', hours = '*'] = cronExpr.trim().split(/\s+/)
  return countValues(minutes, 60) * countValues(hours, 24)
}

// Values that a cron field such as `0,30`, `6-18` or `*/15` stands for.
function countValues(field: string, size: number): number {
  return field.split(',').reduce((sum, part) => {
    const [range, step = '1'] = part.split('/')
    const [from, to = from] = range.split('-').map(Number)
    const span = range === '*' ? size : to - from + 1
    return sum + Math.ceil(span / Number(step))
  }, 0)
}

/** Position on the lane in percent; null outside the window. */
export function lanePosition(window: LaneWindow, at: number): number | null {
  const start = window.bounds[0]
  const end = window.bounds[window.bounds.length - 1]
  return at < start || at >= end ? null : ((at - start) / (end - start)) * 100
}

/** Room a planned run needs to be told apart from the one before. */
const PLANNED_PX = 10

/** Places of the runs to come; those too close to the one before are left out. */
export function plannedMarks(
  window: LaneWindow,
  slots: ReadonlyArray<number>,
  width: number,
): Array<{ slot: number; left: number }> {
  const marks: Array<{ slot: number; left: number }> = []
  for (const slot of slots) {
    const left = lanePosition(window, slot)
    if (left === null) continue
    const before = marks.at(-1)
    if (!before || ((left - before.left) / 100) * width >= PLANNED_PX) {
      marks.push({ slot, left })
    }
  }
  return marks
}

interface LaneRun {
  experiment_context: string | null
  created_at: string
}

/** Pixels of a run's mark; one pixel stays free up to the next run. */
const MARK_WIDTH = { min: 3, max: 6 }

export interface LaneCell<TRun> {
  start: number
  end: number
  runs: Array<TRun>
  /** Too many runs for a mark each. */
  isDense: boolean
}

export interface LaneLayout<TRun> {
  cells: Array<LaneCell<TRun>>
  /** Pixels per mark, the same for the whole lane. */
  markWidth: number
}

/** Fits the runs, oldest first, on a lane of `width` pixels. */
export function laneLayout<TRun extends LaneRun>(
  window: LaneWindow,
  runs: ReadonlyArray<TRun>,
  width: number,
): LaneLayout<TRun> {
  const { bounds } = window
  const perMs = width / (bounds[bounds.length - 1] - bounds[0])
  let markWidth = MARK_WIDTH.max
  const cells = bounds.slice(0, -1).map((start, i) => {
    const inCell = runs.filter((run) => {
      const at = parseUtc(slotTime(run))
      return at >= start && at < bounds[i + 1]
    })
    // Without a width yet, nothing is too close.
    const pitch = width > 0 ? medianGap(inCell) * perMs : Infinity
    const isDense = pitch < MARK_WIDTH.min + 1
    if (!isDense) markWidth = Math.min(markWidth, Math.floor(pitch) - 1)
    return { start, end: bounds[i + 1], runs: inCell, isDense }
  })
  return { cells, markWidth }
}

/** The usual time between runs; two runs of one slot do not count much. */
function medianGap(runs: ReadonlyArray<LaneRun>): number {
  const times = runs.map((run) => parseUtc(slotTime(run)))
  const gaps = times.slice(1).map((at, i) => at - times[i])
  if (gaps.length === 0) return Infinity
  return gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
}

/** Pixels of a bar that share one colour. */
const SLICE_PX = MARK_WIDTH.min + 1

/** The status that colours a slice with several runs comes first. */
const SLICE_STATUSES: ReadonlyArray<JobStatus> = [
  'failed',
  'running',
  'preparing',
  'submitted',
  'stopping',
  'stopped',
  'unknown',
  'completed',
]

export interface LaneSlice {
  status: JobStatus
  /** Pixels on the lane. */
  left: number
  width: number
}

/** The runs of a dense cell, oldest first, as slices of time; a slice without a run stays empty. */
export function laneSlices<TRun extends LaneRun & { status: JobStatus }>(
  window: LaneWindow,
  cell: LaneCell<TRun>,
  width: number,
): Array<LaneSlice> {
  const { bounds } = window
  const perMs = width / (bounds[bounds.length - 1] - bounds[0])
  const toPx = (at: number) => (at - bounds[0]) * perMs
  const start = Math.round(toPx(cell.start))
  const end = Math.round(toPx(cell.end))
  const last = Math.max(0, Math.floor((end - start) / SLICE_PX) - 1)
  const statuses = new Map<number, JobStatus>()
  for (const run of cell.runs) {
    const px = toPx(parseUtc(slotTime(run))) - start
    const slice = Math.max(0, Math.min(Math.floor(px / SLICE_PX), last))
    const other = statuses.get(slice) ?? run.status
    statuses.set(
      slice,
      SLICE_STATUSES.indexOf(run.status) < SLICE_STATUSES.indexOf(other)
        ? run.status
        : other,
    )
  }
  const slices: Array<LaneSlice> = []
  let previous = -1
  for (const [slice, status] of statuses) {
    const right = (slice === last ? end : start + (slice + 1) * SLICE_PX) - 1
    const before = slices.at(-1)
    if (before?.status === status && slice === previous + 1) {
      before.width = right - before.left
    } else {
      const left = start + slice * SLICE_PX
      slices.push({ status, left, width: right - left })
    }
    previous = slice
  }
  return slices
}

/** Pixels from its middle that a mark reacts to at most. */
const MAX_REACH = 12

/** Pixels beside each mark that still belong to it, up to half way to the next one. */
export function markReach(
  /** Middle of each mark, in order. */
  middles: ReadonlyArray<number>,
  markWidth: number,
): Array<{ before: number; after: number }> {
  const beside = (gap: number) =>
    Math.max(0, Math.min(gap / 2, MAX_REACH) - markWidth / 2)
  return middles.map((at, i) => ({
    before: beside(i === 0 ? Infinity : at - middles[i - 1]),
    after: beside(i === middles.length - 1 ? Infinity : middles[i + 1] - at),
  }))
}

/** Pixels a letter below the lane takes, with a gap to the next one. */
const TAG_PX = 20

/** How far each of two letters moves away from the other to stay readable. */
export function tagShift(places: ReadonlyArray<number>): number {
  return places.length < 2
    ? 0
    : Math.max(0, (TAG_PX - Math.abs(places[1] - places[0])) / 2)
}

/** Corners of a mark; on a narrow one the usual corners would make a pill. */
export function markCorners(width: number): string {
  return width < 5 ? 'rounded-[1px]' : 'rounded-[2px]'
}

/** Runs per status, in the order the statuses first appear. */
export function countByStatus(
  runs: ReadonlyArray<{ status: JobStatus }>,
): Array<[JobStatus, number]> {
  const counts = new Map<JobStatus, number>()
  for (const { status } of runs) {
    counts.set(status, (counts.get(status) ?? 0) + 1)
  }
  return [...counts]
}
