/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useUpdateNodeInternals,
} from '@xyflow/react'
import { FableEdgeComponent } from './FableEdge'
import { BlockNode } from './nodes/BlockNode'
import { BlockDragPreview } from './BlockDragPreview'
import { AddSourcePopover } from './AddSourcePopover'
import { CanvasStatus } from './CanvasStatus'
import type { BlockFactoryCatalogue } from '@/api/types/fable.types'
import type {
  Connection,
  Edge,
  EdgeTypes,
  Node,
  NodeTypes,
  OnNodesChange,
} from '@xyflow/react'
import type { NodeDimensions } from '@/features/fable-builder/utils/layout-blocks'
import type { FableNode } from './nodes/BlockNode'
import { CanvasMiniMap } from '@/components/common/CanvasMiniMap'
import { withMeasured } from '@/components/common/canvas-measured'
import { getFactory } from '@/api/types/fable.types'
import { layoutNodes } from '@/features/fable-builder/utils/layout-blocks'
import { fableToGraph } from '@/features/fable-builder/utils/fable-to-graph'
import { useFableBuilderStore } from '@/features/fable-builder/stores/fableBuilderStore'
import { useSidebarBlockDrop } from '@/features/fable-builder/hooks/useSidebarBlockDrop'
import { useMedia } from '@/hooks/useMedia'
import { useServerTime } from '@/api/hooks/useSchedules'
import { EditScheduleDialog } from '@/features/schedules/components/EditScheduleDialog'
import {
  GraphScheduleContext,
  ScheduleEdge,
  ScheduleNode,
} from '@/features/schedules/components/ScheduleNode'
import { useScheduleGroups } from '@/features/schedules/hooks/useScheduleGroups'
import {
  findGroup,
  scheduleTiming,
} from '@/features/schedules/utils/schedule-groups'
import {
  SCHEDULE_NODE_ID,
  layoutSourcesFirst,
  scheduleInFront,
} from '@/features/schedules/utils/schedule-node'
import { TOUR, tourAttr } from '@/features/tutorials/anchors'
import { cn } from '@/lib/utils'

/** Debounce for the resize relayout. */
const RESIZE_RELAYOUT_DELAY_MS = 150

function heightsOf(dims: NodeDimensions): Record<string, number> {
  return Object.fromEntries(
    Object.entries(dims).map(([id, { height }]) => [id, height]),
  )
}

interface FableGraphCanvasProps {
  catalogue: BlockFactoryCatalogue
}

const nodeTypes: NodeTypes = {
  sourceBlock: BlockNode,
  transformBlock: BlockNode,
  productBlock: BlockNode,
  sinkBlock: BlockNode,
  schedule: ScheduleNode,
}

const edgeTypes: EdgeTypes = {
  fableEdge: FableEdgeComponent,
  schedule: ScheduleEdge,
}

function FableGraphCanvasInner({ catalogue }: FableGraphCanvasProps) {
  // Must match FableBuilderPage's layout breakpoint (lg).
  const isDesktop = useMedia('(min-width: 1024px)')

  // Use individual selectors to avoid creating new objects on every render
  const fable = useFableBuilderStore((state) => state.fable)
  const layoutTrigger = useFableBuilderStore((state) => state.layoutTrigger)
  const layoutDirection = useFableBuilderStore((state) => state.layoutDirection)
  const nodesLocked = useFableBuilderStore((state) => state.nodesLocked)
  const isMiniMapOpen = useFableBuilderStore((state) => state.isMiniMapOpen)
  const fitViewTrigger = useFableBuilderStore((state) => state.fitViewTrigger)
  const connectBlocks = useFableBuilderStore((state) => state.connectBlocks)
  const selectBlock = useFableBuilderStore((state) => state.selectBlock)
  const openMobileConfig = useFableBuilderStore(
    (state) => state.openMobileConfig,
  )
  const setHoveredEdge = useFableBuilderStore((state) => state.setHoveredEdge)
  const selectedBlockId = useFableBuilderStore((state) => state.selectedBlockId)

  const { fitView, setViewport, getNodes, getNodesBounds } = useReactFlow()
  const { onDragOver, onDrop, dropMode } = useSidebarBlockDrop(catalogue)

  const [nodes, setNodes, onNodesChange] = useNodesState<FableNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])

  const { t } = useTranslation('schedules')
  const { timeZone } = useServerTime()
  const scheduleId = useFableBuilderStore((state) => state.scheduleId)
  const { groups, isPending: areSchedulesPending } = useScheduleGroups()
  const schedule = findGroup(groups, scheduleId)?.current
  const hasSchedule = schedule !== undefined
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [scheduleSize, setScheduleSize] = useState<Node['measured']>()
  // Derived from the blocks: it follows them when they are dragged.
  const front = useMemo(() => {
    if (!hasSchedule) return null
    const { width, height } = scheduleSize ?? {}
    return scheduleInFront(nodes, {
      direction: layoutDirection,
      levelOf: ({ position, measured }) =>
        layoutDirection === 'LR'
          ? position.y + (measured?.height ?? 0) / 2
          : position.x + (measured?.width ?? 0) / 2,
      size: width && height ? { width, height } : undefined,
    })
  }, [hasSchedule, nodes, layoutDirection, scheduleSize])
  const shownNodes = useMemo(
    () =>
      front
        ? [...nodes, { ...front.node, measured: scheduleSize } as FableNode]
        : nodes,
    [front, nodes, scheduleSize],
  )
  const shownEdges = useMemo(
    () => (front ? [...edges, ...front.lines] : edges),
    [front, edges],
  )
  const isScheduleUnplaced =
    scheduleId !== null &&
    (areSchedulesPending || (front !== null && !scheduleSize))
  const layoutBlocks = useCallback(
    (
      blocks: Array<FableNode>,
      links: Array<Edge>,
      dimensions: NodeDimensions,
    ) => {
      const layout = <TNode extends Node>(
        all: Array<TNode>,
        allLinks: Array<Edge>,
      ) =>
        layoutNodes(all, allLinks, { direction: layoutDirection }, dimensions)
      return hasSchedule
        ? layoutSourcesFirst(blocks, links, layout, layoutDirection)
        : layout(blocks, links)
    },
    [hasSchedule, layoutDirection],
  )

  const containerRef = useRef<HTMLDivElement>(null)
  const [sourceAnchor, setSourceAnchor] = useState<HTMLDivElement | null>(null)
  // Current selection mirrored into a ref so the layout effect can re-apply
  // it on a block-driven rebuild without depending on it (which would force a
  // full re-layout on every selection change).
  const selectedBlockIdRef = useRef(selectedBlockId)
  selectedBlockIdRef.current = selectedBlockId
  const prevBlocksRef = useRef<typeof fable.blocks | null>(null)
  const prevLayoutTriggerRef = useRef(layoutTrigger)
  const prevLayoutDirectionRef = useRef(layoutDirection)
  const prevHasScheduleRef = useRef(hasSchedule)
  const hasInitializedViewportRef = useRef<boolean>(false)
  const lastBlockCountRef = useRef<number>(0)
  // New nodes lay out at estimated sizes first — relaid out once measured.
  const [measurePending, setMeasurePending] = useState(false)
  // Full-graph replacement: additionally hidden until the measured layout.
  const [settling, setSettling] = useState(false)
  // Card heights the last layout used.
  const layoutHeightsRef = useRef<Record<string, number>>({})

  // Real node sizes, read from the DOM — neither xyflow's dimension events
  // nor its internal store deliver measurements in this controlled setup.
  const measuredDimensions = useCallback((): NodeDimensions => {
    const dims: NodeDimensions = {}
    const els =
      containerRef.current?.querySelectorAll<HTMLElement>('.react-flow__node')
    for (const el of els ?? []) {
      const id = el.getAttribute('data-id')
      if (id && el.offsetHeight > 0) {
        dims[id] = { width: el.offsetWidth, height: el.offsetHeight }
      }
    }
    return dims
  }, [])

  // Relayout with real DOM sizes once all nodes measure (frame-capped poll).
  useEffect(() => {
    if (!measurePending) return
    let cancelled = false
    let attempts = 0
    let frame = 0
    const measure = () => {
      if (cancelled) return
      const dims = measuredDimensions()
      const ready = nodes.length > 0 && nodes.every((node) => node.id in dims)
      if (!ready && attempts < 60) {
        attempts += 1
        frame = requestAnimationFrame(measure)
        return
      }
      if (ready) {
        layoutHeightsRef.current = heightsOf(dims)
        setNodes((current) => layoutBlocks(current, edges, dims))
      }
      setMeasurePending(false)
      setSettling(false)
    }
    frame = requestAnimationFrame(measure)
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [measurePending, nodes, edges, layoutBlocks, measuredDimensions, setNodes])

  useEffect(() => {
    // Use reference equality instead of JSON.stringify for change detection.
    // The Zustand store uses immutable updates, so fable.blocks reference
    // changes if and only if the blocks content changes.
    const blocksChanged = fable.blocks !== prevBlocksRef.current
    const layoutChanged =
      layoutTrigger !== prevLayoutTriggerRef.current ||
      layoutDirection !== prevLayoutDirectionRef.current ||
      hasSchedule !== prevHasScheduleRef.current

    if (!blocksChanged && !layoutChanged) return

    prevBlocksRef.current = fable.blocks
    prevLayoutTriggerRef.current = layoutTrigger
    prevLayoutDirectionRef.current = layoutDirection
    prevHasScheduleRef.current = hasSchedule

    const { nodes: newNodes, edges: newEdges } = fableToGraph(fable, catalogue)

    // Pre-render heights; the resize relayout below corrects them.
    const dimensions = measuredDimensions()
    layoutHeightsRef.current = heightsOf(dimensions)
    const layouted = layoutBlocks(newNodes, newEdges, dimensions)

    // Detect preset load: going from 0 blocks to multiple blocks
    // In this case, reset the viewport initialization to reposition the graph
    const currentBlockCount = Object.keys(fable.blocks).length
    const previousBlockCount = lastBlockCountRef.current
    if (previousBlockCount === 0 && currentBlockCount > 1) {
      hasInitializedViewportRef.current = false
    }
    lastBlockCountRef.current = currentBlockCount

    // Unmeasured nodes → post-mount relayout; full replacements also hide.
    const unmeasured = layouted.filter((node) => !(node.id in dimensions))
    const anyNew = unmeasured.length > 0
    setMeasurePending(anyNew)
    setSettling(anyNew && unmeasured.length === layouted.length)

    // Preserve the current selection — `fableToGraph` builds nodes without a
    // `selected` flag, so re-apply it here for the same-commit rebuild.
    setNodes((prev) =>
      withMeasured(
        layouted.map((node) =>
          node.id === selectedBlockIdRef.current
            ? { ...node, selected: true }
            : node,
        ),
        prev,
      ),
    )
    setEdges(newEdges)
  }, [
    fable,
    catalogue,
    layoutTrigger,
    layoutDirection,
    hasSchedule,
    layoutBlocks,
    measuredDimensions,
    setNodes,
    setEdges,
  ])

  // Re-centre cards whose height changed after layout (handles sit mid-height).
  const nodeIds = nodes.map((node) => node.id).join(',')
  useEffect(() => {
    const container = containerRef.current
    if (!container || measurePending) return
    let timer = 0
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const dims = measuredDimensions()
        const drifted = Object.entries(dims).some(([id, { height }]) => {
          const laidOut = layoutHeightsRef.current[id] as number | undefined
          return laidOut !== undefined && Math.abs(height - laidOut) > 1
        })
        if (!drifted) return
        layoutHeightsRef.current = heightsOf(dims)
        setNodes((current) => layoutBlocks(current, edges, dims))
      }, RESIZE_RELAYOUT_DELAY_MS)
    })
    container
      .querySelectorAll('.react-flow__node')
      .forEach((element) => observer.observe(element))
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [
    nodeIds,
    edges,
    layoutBlocks,
    measurePending,
    measuredDimensions,
    setNodes,
  ])

  // The handles change sides; React Flow measures them only with the card size.
  const updateNodeInternals = useUpdateNodeInternals()
  useEffect(() => {
    updateNodeInternals(getNodes().map((node) => node.id))
  }, [layoutDirection, getNodes, updateNodeInternals])

  // Position viewport once on initial load based on layout direction
  // TB: center X on desktop, left-align on mobile, near top Y
  // LR: near left X, center Y on desktop, top-align on mobile
  useEffect(() => {
    if (hasInitializedViewportRef.current) return
    if (nodes.length === 0) return
    // Bounds shift when the measured layout lands — position after it.
    if (settling || isScheduleUnplaced) return

    const container = containerRef.current
    if (!container) return

    const bounds = getNodesBounds(shownNodes)
    if (bounds.width === 0 && bounds.height === 0) return

    const containerWidth = container.clientWidth
    const containerHeight = container.clientHeight
    const padding = 20
    const isMobile = containerWidth < 600

    let x: number
    let y: number

    // Mobile centres the ENTRY node — a fanned bbox parks the first cards off-centre.
    const entry = nodes.reduce((first, node) =>
      (
        layoutDirection === 'LR'
          ? node.position.x < first.position.x
          : node.position.y < first.position.y
      )
        ? node
        : first,
    )

    if (layoutDirection === 'TB') {
      // Position near top
      y = padding - bounds.y

      if (isMobile) {
        x =
          containerWidth / 2 -
          (entry.position.x + (entry.measured?.width ?? 0) / 2)
      } else {
        // On desktop: center horizontally
        const graphCenterX = bounds.x + bounds.width / 2
        x = containerWidth / 2 - graphCenterX
      }
    } else {
      // Position near left
      x = padding - bounds.x

      if (isMobile) {
        y =
          containerHeight / 2 -
          (entry.position.y + (entry.measured?.height ?? 0) / 2)
      } else {
        // On desktop: center vertically
        const graphCenterY = bounds.y + bounds.height / 2
        y = containerHeight / 2 - graphCenterY
      }
    }

    setViewport({ x, y, zoom: 1 })
    hasInitializedViewportRef.current = true
  }, [
    nodes,
    shownNodes,
    layoutDirection,
    setViewport,
    settling,
    isScheduleUnplaced,
    getNodesBounds,
  ])

  // Respond to fit view trigger from the header
  useEffect(() => {
    if (fitViewTrigger > 0) {
      fitView({ padding: '11.5%', maxZoom: 1 })
    }
  }, [fitViewTrigger, fitView])

  // Refit only on >25% container jumps (rotation/breakpoint) — sidebar drags must not yank the viewport.
  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    let last: { w: number; h: number } | null = null
    let timer = 0
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[entries.length - 1].contentRect
      if (width === 0 || height === 0) return
      if (last === null) {
        last = { w: width, h: height }
        return
      }
      const bigChange =
        Math.abs(width - last.w) / last.w > 0.25 ||
        Math.abs(height - last.h) / last.h > 0.25
      if (!bigChange) return
      last = { w: width, h: height }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        fitView({ padding: '8.3%', maxZoom: 1, duration: 200 })
      }, 150)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [fitView])

  // Reflect the store's selected block onto React Flow's `selected` node flag.
  // BlockNode reads only that prop, so a selection change re-renders just the
  // previously- and newly-selected nodes instead of every node on the canvas.
  useEffect(() => {
    setNodes((nds) => {
      const next = nds.map((node) => {
        const shouldSelect = node.id === selectedBlockId
        return node.selected === shouldSelect
          ? node
          : { ...node, selected: shouldSelect }
      })
      return next.some((node, i) => node !== nds[i]) ? next : nds
    })
  }, [selectedBlockId, setNodes])

  const handleNodesChange = useCallback<OnNodesChange<FableNode>>(
    (changes) => {
      for (const change of changes.getForNode(SCHEDULE_NODE_ID)) {
        if (change.type === 'dimensions') setScheduleSize(change.dimensions)
      }
      changes.removeForNode(SCHEDULE_NODE_ID)
      onNodesChange(changes)
    },
    [onNodesChange],
  )

  const onConnect = useCallback(
    (connection: Connection) => {
      if (connection.source && connection.target && connection.targetHandle) {
        connectBlocks(
          connection.target,
          connection.targetHandle,
          connection.source,
        )

        // Label the optimistic edge only for multi-input targets (cf. fableToEdges).
        const targetFactory = getFactory(
          catalogue,
          fable.blocks[connection.target].factory_id,
        )
        const showLabel = (targetFactory?.inputs.length ?? 0) > 1

        setEdges((eds) =>
          addEdge(
            {
              ...connection,
              type: 'fableEdge',
              data: { inputName: connection.targetHandle, showLabel },
            },
            eds,
          ),
        )
      }
    },
    [connectBlocks, setEdges, fable, catalogue],
  )

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: FableNode) => {
      if (node.id === SCHEDULE_NODE_ID) return
      // Sheet layout: tap = configure (no docked panel to reflect selection).
      if (!isDesktop) {
        openMobileConfig(node.id)
        return
      }
      selectBlock(node.id)
    },
    [selectBlock, isDesktop, openMobileConfig],
  )

  // Hovering a wire reveals its qube-lens handle (ephemeral UI; see FableEdge).
  const onEdgeMouseEnter = useCallback(
    (_: React.MouseEvent, edge: Edge) => setHoveredEdge(edge.id),
    [setHoveredEdge],
  )
  const onEdgeMouseLeave = useCallback(
    () => setHoveredEdge(null),
    [setHoveredEdge],
  )

  const graphSchedule = schedule && {
    label: scheduleTiming(schedule, timeZone),
    isEnabled: schedule.enabled,
    hint: t('actions.editSettings'),
    onOpen: () => setSettingsOpen(true),
  }

  // Clicking empty canvas intentionally does NOT deselect the node
  // The sidebar stays with the last-selected node's config. To
  // deselect, use the X button in the ConfigPanel header.

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full"
      {...tourAttr(TOUR.configure.canvas)}
    >
      {/* Hangs the source picker off the upper third of the canvas. */}
      <div
        ref={setSourceAnchor}
        aria-hidden
        className="pointer-events-none absolute top-1/3 left-1/2 h-px w-px"
      />
      <AddSourcePopover anchor={sourceAnchor} catalogue={catalogue} />
      <GraphScheduleContext value={graphSchedule}>
        <ReactFlow
          nodes={shownNodes}
          edges={shownEdges}
          onNodesChange={handleNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={onNodeClick}
          onEdgeMouseEnter={onEdgeMouseEnter}
          onEdgeMouseLeave={onEdgeMouseLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesDraggable={!nodesLocked}
          className={cn(
            'bg-slate-50 dark:bg-slate-950',
            // Instant hide while settling; fade in once the layout is final.
            settling || isScheduleUnplaced
              ? 'opacity-0'
              : 'transition-opacity duration-150',
          )}
          // Default 0.5 floor can't fit a wide pipeline into a phone container.
          minZoom={0.1}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={24}
            size={1.5}
            color="#cbd5e1"
            className="dark:opacity-30"
          />
          <Controls
            showInteractive={false}
            position="bottom-left"
            className="bottom-2! left-2!"
          />
          {isDesktop && (
            <CanvasStatus nodeCount={nodes.length} edgeCount={edges.length} />
          )}
          {isMiniMapOpen && isDesktop && <CanvasMiniMap />}
        </ReactFlow>
      </GraphScheduleContext>
      {schedule && (
        <EditScheduleDialog
          schedule={schedule}
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
        />
      )}
      <BlockDragPreview mode={dropMode} />
    </div>
  )
}

export function FableGraphCanvas(props: FableGraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <FableGraphCanvasInner {...props} />
    </ReactFlowProvider>
  )
}
