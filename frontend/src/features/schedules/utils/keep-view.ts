/*
 * (C) Copyright 2026- ECMWF and individual contributors.
 *
 * This software is licensed under the terms of the Apache Licence Version 2.0
 * which can be obtained at http://www.apache.org/licenses/LICENSE-2.0.
 * In applying this licence, ECMWF does not waive the privileges and immunities
 * granted to it by virtue of its status as an intergovernmental organisation nor
 * does it submit to any jurisdiction.
 */

/** Keeps the grouping and filters of a run page when another run opens; attempt and comparison go. */
export function keepView<TGroup>(prev: {
  mimes?: string
  dims?: string
  groupBy?: TGroup
}) {
  return { mimes: prev.mimes, dims: prev.dims, groupBy: prev.groupBy }
}
