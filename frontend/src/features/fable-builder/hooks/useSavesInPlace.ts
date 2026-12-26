/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { useFableRetrieve } from '@/api/hooks/useFable'
import { useFableBuilderStore } from '@/features/fable-builder/stores/fableBuilderStore'
import { isOneoffBlueprint } from '@/lib/system-tags'

/**
 * Whether saving updates the open workflow. The copy that a run or a schedule
 * uses, and an old version, are saved as a new workflow.
 */
export function useSavesInPlace(fableId: string | null | undefined): boolean {
  const version = useFableBuilderStore((s) => s.fableVersion)
  const scheduleId = useFableBuilderStore((s) => s.scheduleId)
  const { data, isError } = useFableRetrieve(fableId)
  if (!fableId || scheduleId !== null || isOneoffBlueprint(data?.tags))
    return false
  // Unreadable: it could be such a copy.
  if (data === undefined) return !isError
  return version === null || version >= data.version
}
