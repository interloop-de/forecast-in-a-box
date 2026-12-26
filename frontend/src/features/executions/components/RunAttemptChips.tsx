/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** A run's attempts as chips with their status; the full history in a popover. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import type { HTMLAttributes, MouseEventHandler } from 'react'
import type { JobExecutionDetail } from '@/api/types/job.types'
import { useServerTime } from '@/api/hooks/useSchedules'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { getStatusMarkClass } from '@/features/executions/utils/job-status'
import { runDuration } from '@/features/executions/utils/run-duration'
import { useRunAttempts } from '@/features/journal/data/useRunAttempts'
import { formatInZone } from '@/lib/datetime'
import { cn } from '@/lib/utils'

/** Chips shown; older attempts collapse into "+N". */
const STACK_SIZE = 5

interface RunAttemptChipsProps {
  jobId: string
  attemptCount: number
  /** The latest attempt, where the page polls it already. */
  latest?: JobExecutionDetail
  /** Attempt on screen. */
  viewed?: number
  /** Without it, an attempt opens on the run page. */
  onSelect?: (attempt: number) => void
}

export function RunAttemptChips({
  jobId,
  attemptCount,
  latest,
  viewed,
  onSelect,
}: RunAttemptChipsProps) {
  const { t } = useTranslation(['executions', 'common'])
  const { serverTimeToLocal, timeZone } = useServerTime()
  const [open, setOpen] = useState(false)
  const multiple = attemptCount > 1
  const own = latest ? [latest] : []
  const recent = useRunAttempts(
    jobId,
    attemptCount - own.length,
    multiple,
    STACK_SIZE - own.length,
  )
  const all = useRunAttempts(jobId, attemptCount - own.length, multiple && open)
  if (!multiple) return null

  const stack = [...recent.attempts, ...own]
  const byNumber = new Map(stack.map((a) => [a.attempt_count, a]))
  const hidden = Math.max(0, attemptCount - STACK_SIZE)
  // Attempts that cannot be read leave the row once the rest has loaded.
  const numbers = Array.from(
    { length: attemptCount - hidden },
    (_, i) => hidden + i + 1,
  ).filter((number) => recent.isPending || byNumber.has(number))
  // Every attempt that can still be read, once the history has loaded.
  const everything = open && !all.isPending ? [...all.attempts, ...own] : null
  // Exact only once no attempt is left unread.
  const known = everything ?? (hidden === 0 && !recent.isPending ? stack : null)
  const failed = known
    ? known.filter((a) => a.status === 'failed').length
    : null
  const missing = everything ? attemptCount - everything.length : 0
  const history = [...(everything ?? stack)].sort(
    (a, b) => b.attempt_count - a.attempt_count,
  )
  const time = (iso: string) =>
    formatInZone(serverTimeToLocal(iso), timeZone, 'yyyy-MM-dd HH:mm')
  const target = { jobId, attemptCount, onSelect }

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
      <span
        role="group"
        aria-label={t('attempts.title')}
        className="inline-flex items-center gap-1"
      >
        {hidden > 0 && (
          <span className="mr-0.5 font-mono text-xs text-muted-foreground tabular-nums">
            +{hidden}
          </span>
        )}
        {numbers.map((number) => {
          const attempt = byNumber.get(number)
          return (
            <Tooltip key={number}>
              <TooltipTrigger
                render={
                  <AttemptTarget
                    {...target}
                    number={number}
                    aria-pressed={onSelect && number === viewed}
                    aria-label={t('attempts.show', { number })}
                    className="inline-flex h-6 min-w-8 items-center justify-center gap-1.5 rounded-md border border-transparent px-1.5 text-xs font-medium text-muted-foreground tabular-nums transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none aria-pressed:border-border aria-pressed:bg-muted aria-pressed:text-foreground"
                  />
                }
              >
                <span
                  className={cn(
                    'size-2 rounded-full',
                    attempt ? getStatusMarkClass(attempt.status) : 'bg-border',
                  )}
                />
                {number}
              </TooltipTrigger>
              <TooltipContent>
                {t('attempts.attempt', { number })}
                {number === attemptCount && ` (${t('attempts.latest')})`}
                {attempt && (
                  <>
                    {' · '}
                    {t(`status.${attempt.status}`)}
                    {' · '}
                    {time(attempt.created_at)} · {runDuration(attempt, t)}
                  </>
                )}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </span>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <button
              type="button"
              className="-mx-1.5 inline-flex w-fit items-center gap-1.5 rounded-md px-1.5 py-0.5 text-sm transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            />
          }
        >
          {viewed === undefined || viewed === attemptCount ? (
            <>
              <span className="font-medium">
                {t('attempts.count', { count: attemptCount })}
              </span>
              {failed !== null && failed > 0 && (
                <span className="text-muted-foreground">
                  {t('attempts.failedCount', { count: failed })}
                </span>
              )}
            </>
          ) : (
            <span className="font-medium">
              {t('attempts.viewing', { number: viewed, total: attemptCount })}
            </span>
          )}
        </PopoverTrigger>

        <PopoverContent align="start" className="w-80 gap-1 p-2">
          <div className="px-2 pt-1 text-sm font-medium">
            {t('attempts.title')}
          </div>
          <ol className="max-h-72 overflow-y-auto">
            {history.map((attempt) => (
              <li key={attempt.attempt_count}>
                <AttemptTarget
                  {...target}
                  number={attempt.attempt_count}
                  aria-current={
                    attempt.attempt_count === viewed ? 'true' : undefined
                  }
                  onClick={() => setOpen(false)}
                  className="flex w-full gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none aria-[current]:bg-muted"
                >
                  <span
                    className={cn(
                      'mt-1.5 size-2.5 shrink-0 rounded-full',
                      getStatusMarkClass(attempt.status),
                    )}
                  />
                  <span className="min-w-0">
                    <span className="block">
                      <span className="font-medium">
                        {t('attempts.attempt', {
                          number: attempt.attempt_count,
                        })}
                      </span>
                      <span className="text-muted-foreground">
                        {' · '}
                        {t(`status.${attempt.status}`)}
                      </span>
                    </span>
                    <span className="block text-muted-foreground tabular-nums">
                      {time(attempt.created_at)} · {runDuration(attempt, t)}
                    </span>
                  </span>
                </AttemptTarget>
              </li>
            ))}
            {open && all.isPending && (
              <li className="px-2 py-1.5 text-muted-foreground">
                {t('common:loading')}
              </li>
            )}
            {missing > 0 && (
              <li className="px-2 py-1.5 text-muted-foreground">
                {t('attempts.missing', { count: missing })}
              </li>
            )}
          </ol>
        </PopoverContent>
      </Popover>
    </span>
  )
}

/** Shows an attempt: a button on the run page, elsewhere a link to it. */
function AttemptTarget({
  jobId,
  attemptCount,
  number,
  onSelect,
  onClick,
  ...props
}: Pick<RunAttemptChipsProps, 'jobId' | 'attemptCount' | 'onSelect'> & {
  number: number
  onClick?: MouseEventHandler<HTMLElement>
} & Omit<HTMLAttributes<HTMLElement>, 'onSelect' | 'onClick'>) {
  return onSelect ? (
    <button
      {...props}
      type="button"
      onClick={(event) => {
        onClick?.(event)
        onSelect(number)
      }}
    />
  ) : (
    <Link
      {...props}
      to="/execute/$jobId"
      params={{ jobId }}
      search={number === attemptCount ? {} : { attempt: number }}
      onClick={onClick}
    />
  )
}
