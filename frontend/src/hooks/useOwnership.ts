/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { useAuth } from '@/features/auth/AuthContext'
import { useUser } from '@/hooks/useUser'

/** Owner of everything that was made without a sign-in. */
export const PASSTHROUGH_USER_ID = 'user'

/** `unknown` until the signed-in user is read, and when that fails. */
export type Ownership = 'own' | 'other' | 'unknown'

/** Tells whether something belongs to the user; without a sign-in all does. */
export function useOwnership() {
  const { authType } = useAuth()
  const { data: user, isLoading } = useUser()
  const ownershipOf = (owner: string): Ownership => {
    if (authType === 'anonymous' || owner === PASSTHROUGH_USER_ID) return 'own'
    if (!user) return 'unknown'
    return user.id === owner ? 'own' : 'other'
  }
  return { ownershipOf, isLoading }
}
