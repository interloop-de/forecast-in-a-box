/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

import { createLucideIcon } from 'lucide-react'

/** The crossed-out clock of a disabled schedule; Lucide has none. */
export const ClockOff = createLucideIcon('ClockOff', [
  ['path', { d: 'M14 6v4l3 1.5', key: 'hands' }],
  ['path', { d: 'M4.93 4.93a10 10 0 0 0 14.14 14.14', key: 'lower' }],
  ['path', { d: 'M8.7 2.56A10 10 0 0 1 21.44 15.3', key: 'upper' }],
  ['path', { d: 'm2 2 20 20', key: 'slash' }],
])
