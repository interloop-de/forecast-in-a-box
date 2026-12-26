/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { useRef, useState } from 'react'
import {
  ArrowLeft,
  BrushCleaning,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Download,
  FileText,
  HelpCircle,
  MoreVertical,
  Play,
  Redo2,
  Save,
  Undo2,
  Upload,
} from 'lucide-react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ValidationStatusBadge } from './shared/ValidationStatus'
import { DraftStatus } from './DraftStatus'
import { ScheduleContextLine } from './ScheduleContextLine'
import { GraphOptionsDropdown } from './graph-mode/GraphOptionsDropdown'
import { SaveConfigPopover } from './SaveConfigPopover'
import { ConfigureHelpDialog } from './ConfigureHelpDialog'
import type { LucideIcon } from 'lucide-react'
import type { BlockFactoryCatalogue } from '@/api/types/fable.types'
import type { ScheduleGroup } from '@/features/schedules/utils/schedule-groups'
import { useSavesInPlace } from '@/features/fable-builder/hooks/useSavesInPlace'
import { useWorkflowSchedules } from '@/features/schedules/hooks/useWorkflowSchedules'
import { scheduleName } from '@/features/schedules/utils/schedule-groups'
import { getBlocksByKind } from '@/api/types/fable.types'
import { useFableBuilderStore } from '@/features/fable-builder/stores/fableBuilderStore'
import { useFableRetrieve } from '@/api/hooks/useFable'
import { stripSystemTags } from '@/lib/system-tags'
import { Badge } from '@/components/ui/badge'
import { downloadFableJson } from '@/features/fable-builder/utils/export-config'
import { useLoadWorkflowFile } from '@/features/fable-builder/hooks/useLoadWorkflowFile'
import { useUndoRedoShortcuts } from '@/features/fable-builder/hooks/useUndoRedoShortcuts'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { H1 } from '@/components/base/typography'
import { showToast } from '@/lib/toast'
import { TOUR, tourAttr } from '@/features/tutorials/anchors'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

interface FableBuilderHeaderProps {
  fableId?: string
  catalogue: BlockFactoryCatalogue
  /** Fired after a config file was parsed and applied to the store */
  onConfigLoaded?: () => void
  /** Why the last validation request failed; null when it didn't. */
  validationFailure?: string | null
}

/** Tags shown in the header before folding the rest into a +N. */
const VISIBLE_TAG_COUNT = 3

export function FableBuilderHeader({
  fableId,
  catalogue,
  onConfigLoaded,
  validationFailure = null,
}: FableBuilderHeaderProps) {
  const { t } = useTranslation('configure')
  const [savePopoverOpen, setSavePopoverOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const step = useFableBuilderStore((s) => s.step)
  const fableName = useFableBuilderStore((s) => s.fableName)
  // Fall back to a translated placeholder when the config is still unnamed.
  const scheduleId = useFableBuilderStore((s) => s.scheduleId)
  const fable = useFableBuilderStore((s) => s.fable)
  const validationState = useFableBuilderStore((s) => s.validationState)
  const storeFableId = useFableBuilderStore((s) => s.fableId)
  const { editing, variationOf, related, isKnown } = useWorkflowSchedules(
    storeFableId,
    scheduleId,
  )
  const displayName = editing
    ? scheduleName(editing.current)
    : fableName || t('page.untitledConfiguration')

  const setStep = useFableBuilderStore((s) => s.setStep)
  const loadWorkflowFile = useLoadWorkflowFile()
  const setSubmitDialogOpen = useFableBuilderStore((s) => s.setSubmitDialogOpen)
  const undo = useFableBuilderStore((s) => s.undo)
  const redo = useFableBuilderStore((s) => s.redo)
  const canUndo = useFableBuilderStore((s) => s.past.length > 0)
  const canRedo = useFableBuilderStore((s) => s.future.length > 0)

  // Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z (Ctrl+Y on Windows) only while editing —
  // the review step is read-only, undo there would be misleading.
  useUndoRedoShortcuts(step === 'edit')

  const isValid = validationState?.isValid ?? false
  const hasBlocks = Object.keys(fable.blocks).length > 0
  const savesInPlace = useSavesInPlace(storeFableId ?? fableId)
  const { data: blueprint } = useFableRetrieve(fableId ?? storeFableId)
  const tags = stripSystemTags(blueprint?.tags)
  const hiddenTagCount = Math.max(0, tags.length - VISIBLE_TAG_COUNT)
  const hasSinkBlock = getBlocksByKind(fable, catalogue, 'sink').length > 0
  const canReview = isValid && hasSinkBlock

  const scheduleLabel =
    editing || related.length > 0
      ? t('schedule.createNew')
      : t('header.runOnSchedule')

  const scheduleHint =
    editing || related.length > 0
      ? t('schedule.createNewHint')
      : t('header.runOnScheduleHint')

  const reviewTooltip = !hasBlocks
    ? t('header.reviewTooltipNoBlocks')
    : !hasSinkBlock
      ? t('header.reviewTooltipNoSink')
      : !isValid
        ? t('header.reviewTooltipInvalid')
        : undefined

  const navigate = useNavigate()
  // Routes through the fresh intent — dirty bench work parks on the shelf.
  function handleNewConfiguration(): void {
    void navigate({ to: '/configure', search: { fresh: true } })
  }

  function handleReview(): void {
    setStep('review')
  }

  function handleRunOnce(): void {
    // Skip the review page — submit straight from the canvas.
    setSubmitDialogOpen(true, 'run')
  }

  function handleSchedule(): void {
    setSubmitDialogOpen(true, 'schedule')
  }

  function handleUpdateSchedule(group: ScheduleGroup): void {
    setSubmitDialogOpen(true, 'update', group.current.experiment_id)
  }

  function handleBackToEdit(): void {
    setStep('edit')
  }

  function handleExportConfig(): void {
    try {
      downloadFableJson(fable, displayName)
    } catch (error) {
      showToast.error(
        t('header.exportFailed'),
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  function handleLoadConfig(): void {
    fileInputRef.current?.click()
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0]
    if (!file) return
    void loadWorkflowFile(file).then((loaded) => {
      if (loaded) onConfigLoaded?.()
    })

    // Reset input so same file can be loaded again
    event.target.value = ''
  }

  return (
    <>
      {/* Hidden file input for loading config */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileChange}
        className="hidden"
      />

      <header className="w-full overflow-hidden border-b border-border bg-card px-4 py-3">
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 sm:gap-4">
          {/* Left: Back button + title */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link to="/overview">
              <Button variant="ghost" size="icon" className="shrink-0">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>

            <div className="min-w-0 overflow-hidden">
              <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                <H1 className="min-w-0 truncate text-lg font-semibold">
                  {displayName}
                </H1>
              </div>
              {/* Badge height keeps the header steady. */}
              <div className="flex min-h-5 items-center gap-2 text-sm text-muted-foreground">
                {hasBlocks && (
                  <ValidationStatusBadge
                    catalogue={catalogue}
                    failure={validationFailure}
                  />
                )}
                <ScheduleContextLine
                  fableId={storeFableId}
                  isVariation={variationOf !== undefined}
                  editing={editing}
                  related={related}
                  isSingle={hasBlocks && isKnown}
                />
                <DraftStatus className="hidden sm:inline-flex" />
                {tags.length > 0 && (
                  <span className="hidden min-w-0 items-center gap-1 sm:flex">
                    {tags.slice(0, VISIBLE_TAG_COUNT).map((tag) => (
                      <Badge
                        key={tag}
                        variant="outline"
                        className="max-w-32 truncate font-normal text-muted-foreground"
                      >
                        {tag}
                      </Badge>
                    ))}
                    {hiddenTagCount > 0 && (
                      <span
                        className="text-xs"
                        title={tags.slice(VISIBLE_TAG_COUNT).join(', ')}
                      >
                        {t('header.moreTags', { count: hiddenTagCount })}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Action buttons */}
          <div className="flex shrink-0 items-center justify-end gap-2">
            {step === 'edit' ? (
              <>
                {/* Desktop: Show main buttons */}
                <div className="hidden items-center gap-2 sm:flex">
                  {/* Graph options + undo/redo. Shortcuts in useUndoRedoShortcuts. */}
                  <div className="flex items-center gap-1">
                    <GraphOptionsDropdown />
                    <Tooltip>
                      <TooltipTrigger render={<span className="inline-flex" />}>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={undo}
                          disabled={!canUndo}
                          aria-label={t('header.undo')}
                        >
                          <Undo2 className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{t('header.undo')}</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger render={<span className="inline-flex" />}>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={redo}
                          disabled={!canRedo}
                          aria-label={t('header.redo')}
                        >
                          <Redo2 className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{t('header.redo')}</TooltipContent>
                    </Tooltip>
                  </div>

                  <Tooltip>
                    <TooltipTrigger render={<span className="inline-flex" />}>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={handleNewConfiguration}
                        aria-label={t('header.newConfiguration')}
                        {...tourAttr(TOUR.configure.newConfig)}
                      >
                        <BrushCleaning className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      {t('header.newConfiguration')}
                    </TooltipContent>
                  </Tooltip>

                  {/* File: share, export, load. */}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5"
                        />
                      }
                    >
                      <FileText className="h-4 w-4" />
                      {t('header.file')}
                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="w-auto min-w-37.5"
                    >
                      <DropdownMenuItem
                        onClick={handleExportConfig}
                        disabled={!hasBlocks}
                      >
                        <Download className="mr-2 h-4 w-4 shrink-0" />
                        <span className="whitespace-nowrap">
                          {t('header.exportConfig')}
                        </span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleLoadConfig}>
                        <Upload className="mr-2 h-4 w-4 shrink-0" />
                        <span className="whitespace-nowrap">
                          {t('header.loadConfig')}
                        </span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <SaveConfigPopover
                    fableId={fableId}
                    catalogue={catalogue}
                    disabled={!hasBlocks}
                  />

                  {/* Primary runs once (skipping review); caret holds the
                      review/schedule paths. Tooltip wraps the whole group, not
                      the button: disabled buttons swallow hover, and a
                      per-button trigger would break ButtonGroup's join. */}
                  <Tooltip>
                    <TooltipTrigger render={<span className="inline-flex" />}>
                      <ButtonGroup>
                        {editing ? (
                          <Button
                            size="sm"
                            onClick={() => handleUpdateSchedule(editing)}
                            disabled={!canReview}
                            className="gap-2"
                          >
                            <Clock className="h-4 w-4" />
                            {t('schedule.apply')}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={handleRunOnce}
                            disabled={!canReview}
                            className="gap-2"
                            {...tourAttr(TOUR.configure.runOnce)}
                          >
                            <Play className="h-4 w-4" />
                            {t('header.runOnce')}
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                size="sm"
                                disabled={!canReview}
                                aria-label={t('header.submitOptions')}
                                className="px-1.5"
                              />
                            }
                          >
                            <ChevronDown className="h-4 w-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-80">
                            {editing && (
                              <SubmitMenuItem
                                icon={Play}
                                label={t('header.runOnce')}
                                hint={t('schedule.runOnceHint')}
                                onClick={handleRunOnce}
                              />
                            )}
                            <UpdateScheduleItems
                              groups={related}
                              onSelect={handleUpdateSchedule}
                            />
                            <SubmitMenuItem
                              icon={Check}
                              label={t('header.reviewFirst')}
                              hint={t('header.reviewFirstHint')}
                              onClick={handleReview}
                            />
                            <SubmitMenuItem
                              icon={CalendarPlus}
                              label={scheduleLabel}
                              hint={scheduleHint}
                              onClick={handleSchedule}
                            />
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </ButtonGroup>
                    </TooltipTrigger>
                    {reviewTooltip && (
                      <TooltipContent>{reviewTooltip}</TooltipContent>
                    )}
                  </Tooltip>
                </div>

                {/* Mobile: Dropdown menu for all actions */}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 sm:hidden"
                      />
                    }
                  >
                    <MoreVertical className="h-4 w-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72">
                    <DropdownMenuItem onClick={undo} disabled={!canUndo}>
                      <Undo2 className="mr-2 h-4 w-4 shrink-0" />
                      <span className="whitespace-nowrap">
                        {t('header.undo')}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={redo} disabled={!canRedo}>
                      <Redo2 className="mr-2 h-4 w-4 shrink-0" />
                      <span className="whitespace-nowrap">
                        {t('header.redo')}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={handleExportConfig}
                      disabled={!hasBlocks}
                    >
                      <Download className="mr-2 h-4 w-4 shrink-0" />
                      <span className="whitespace-nowrap">
                        {t('header.exportConfig')}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={handleLoadConfig}>
                      <Upload className="mr-2 h-4 w-4 shrink-0" />
                      <span className="whitespace-nowrap">
                        {t('header.loadConfig')}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={handleNewConfiguration}>
                      <BrushCleaning className="mr-2 h-4 w-4 shrink-0" />
                      <span className="whitespace-nowrap">
                        {t('header.newConfiguration')}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setSavePopoverOpen(true)}
                      disabled={!hasBlocks}
                    >
                      <Save className="mr-2 h-4 w-4 shrink-0" />
                      <span className="whitespace-nowrap">
                        {savesInPlace
                          ? t('save.triggerUpdate')
                          : t('save.triggerSave')}
                      </span>
                    </DropdownMenuItem>
                    <UpdateScheduleItems
                      groups={editing ? [editing] : related}
                      disabled={!canReview}
                      onSelect={handleUpdateSchedule}
                    />
                    <SubmitMenuItem
                      icon={Play}
                      label={t('header.runOnce')}
                      hint={
                        editing
                          ? t('schedule.runOnceHint')
                          : t('header.runOnceHint')
                      }
                      onClick={handleRunOnce}
                      disabled={!canReview}
                    />
                    <SubmitMenuItem
                      icon={Check}
                      label={t('header.reviewFirst')}
                      hint={t('header.reviewFirstHint')}
                      onClick={handleReview}
                      disabled={!canReview}
                    />
                    <SubmitMenuItem
                      icon={CalendarPlus}
                      label={scheduleLabel}
                      hint={scheduleHint}
                      onClick={handleSchedule}
                      disabled={!canReview}
                    />
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Mobile: Controlled save popover triggered from dropdown */}
                <SaveConfigPopover
                  fableId={fableId}
                  catalogue={catalogue}
                  disabled={!hasBlocks}
                  open={savePopoverOpen}
                  onOpenChange={setSavePopoverOpen}
                />

                {/* Help lives in the header so the tour entry never hides. */}
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setHelpOpen(true)}
                  title={t('help.open')}
                  aria-label={t('help.open')}
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleBackToEdit}
                  className="gap-2"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {t('header.backToEdit')}
                  </span>
                </Button>

                <Button
                  size="sm"
                  disabled={!isValid}
                  onClick={() =>
                    editing
                      ? handleUpdateSchedule(editing)
                      : setSubmitDialogOpen(true)
                  }
                  className="gap-2"
                >
                  <Check className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {editing ? t('schedule.apply') : t('header.submitJob')}
                  </span>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>
      <ConfigureHelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </>
  )
}

/** Menu entries that put the workflow on a schedule it already runs on. */
function UpdateScheduleItems({
  groups,
  disabled = false,
  onSelect,
}: {
  groups: ReadonlyArray<ScheduleGroup>
  disabled?: boolean
  onSelect: (group: ScheduleGroup) => void
}) {
  const { t } = useTranslation('configure')
  return groups.map((group) => (
    <SubmitMenuItem
      key={group.current.experiment_id}
      icon={Clock}
      label={t('schedule.applyNamed', { name: scheduleName(group.current) })}
      hint={t('schedule.applyHint')}
      disabled={disabled}
      onClick={() => onSelect(group)}
    />
  ))
}

/** Menu entry that says below its label what it does. */
function SubmitMenuItem({
  icon: Icon,
  label,
  hint,
  disabled,
  onClick,
}: {
  icon: LucideIcon
  label: string
  hint: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <DropdownMenuItem
      disabled={disabled}
      onClick={onClick}
      className="items-start"
    >
      <Icon className="mt-0.5 mr-2 h-4 w-4 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate">{label}</span>
        <span className="block text-muted-foreground">{hint}</span>
      </span>
    </DropdownMenuItem>
  )
}
