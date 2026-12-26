/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Arrow next to "Edit workflow" of a schedule: opens the workflow without the schedule. */

import { ChevronDown, FlaskConical } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ComponentProps } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface TryVariationMenuProps extends Pick<
  ComponentProps<typeof Button>,
  'variant' | 'size'
> {
  onSelect: () => void
}

export function TryVariationMenu({
  onSelect,
  ...button
}: TryVariationMenuProps) {
  const { t } = useTranslation('schedules')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            {...button}
            aria-label={t('variation.more')}
            className="px-1.5"
          />
        }
      >
        <ChevronDown className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuItem onClick={onSelect} className="items-start">
          <FlaskConical className="mt-0.5 h-4 w-4" />
          <span>
            {t('variation.try')}
            <span className="block text-muted-foreground">
              {t('variation.hint')}
            </span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
