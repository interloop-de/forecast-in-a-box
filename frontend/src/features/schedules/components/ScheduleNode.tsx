/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** The schedule that starts a workflow, drawn in front of its graph. */

import { createContext, useContext } from 'react'
import { BaseEdge, Handle, Position, getSmoothStepPath } from '@xyflow/react'
import { Clock } from 'lucide-react'
import type { EdgeProps, NodeProps } from '@xyflow/react'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { ClockOff } from '@/features/schedules/components/ClockOff'
import { cn } from '@/lib/utils'

export interface GraphSchedule {
  /** When it runs. */
  label: string
  isEnabled: boolean
  /** What a click does. */
  hint: string
  onOpen: () => void
}

export const GraphScheduleContext = createContext<GraphSchedule | undefined>(
  undefined,
)

export function ScheduleNode({ data }: NodeProps) {
  const schedule = useContext(GraphScheduleContext)
  if (!schedule) return null
  const Icon = schedule.isEnabled ? Clock : ClockOff
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={schedule.onOpen}
              className="nodrag nopan flex h-8 items-center gap-1.5 rounded-md border bg-card px-2.5 text-sm font-medium whitespace-nowrap shadow-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            />
          }
        >
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className={cn(!schedule.isEnabled && 'text-muted-foreground')}>
            {schedule.label}
          </span>
        </TooltipTrigger>
        <TooltipContent>{schedule.hint}</TooltipContent>
      </Tooltip>
      <Handle
        type="source"
        position={data.direction === 'TB' ? Position.Bottom : Position.Right}
        isConnectable={false}
        className="pointer-events-none opacity-0!"
      />
    </>
  )
}

/** Dashed: it starts a block and carries no data. All lines share the part next to the schedule. */
export function ScheduleEdge({ data, ...edge }: EdgeProps) {
  const bus = typeof data?.bus === 'number' ? data.bus : undefined
  const [path] = getSmoothStepPath({
    ...edge,
    borderRadius: 8,
    ...(edge.sourcePosition === Position.Bottom
      ? { centerY: bus }
      : { centerX: bus }),
  })
  return (
    <BaseEdge
      path={path}
      style={{ strokeDasharray: '4 4', strokeWidth: 1.5 }}
    />
  )
}
