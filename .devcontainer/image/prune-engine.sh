#!/bin/bash
# -*- Mode: sh; tab-width: 4; indent-tabs-mode: nil; fill-column: 100 -*-
#
# Copyright the Collabora Office contributors.
#
# SPDX-License-Identifier: MPL-2.0
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
#
# Shrinks a built in-tree engine to the parts that building and running online needs:
# configure --with-lo-builddir=<engine> then make and make run.
#
# Kept: the engine sources and configuration (gbuild reads its makefiles and headers), instdir
# (the run-time), and from workdir the build tools, the generated headers, the static libraries
# and the four bundled libraries online compiles and links against (POCO, zstd, libpng and
# OpenSSL). Removed: the object files, the dependency files, the unit tests, the other
# unpacked third-party sources and the downloaded tarballs. Any debug information is stripped.
#
# Usage: prune-engine.sh <engine build directory>

set -euo pipefail

ENGINE=${1:?usage: prune-engine.sh <engine build directory>}
cd "$ENGINE"
test -f config_host.mk || { echo "$ENGINE/config_host.mk not found: not a built engine" >&2; exit 1; }

KEEP_TARBALLS="poco zstd libpng openssl"

rm -rf external/tarballs
rm -rf workdir/CxxObject workdir/GenCxxObject workdir/CObject workdir/GenCObject workdir/Dep \
       workdir/CppunitTest workdir/LinkTarget/CppunitTest

for entry in workdir/UnpackedTarball/*; do
    name=$(basename "$entry")
    keep=
    for wanted in $KEEP_TARBALLS; do
        case $name in
            "$wanted"|"$wanted".*) keep=1 ;;
        esac
    done
    [ -n "$keep" ] || rm -rf "$entry"
done

# A build with debug information keeps most of its size there (5 of 6 GB of instdir in a
# CPLinux-LOKit-Dev build).
find instdir workdir/LinkTarget -type f -print0 |
    while IFS= read -r -d '' file; do
        case $file in
            *.a) strip --strip-debug "$file" ;;
            *)   if file -b "$file" | grep -q '^ELF'; then strip --strip-debug "$file"; fi ;;
        esac
    done
find workdir/UnpackedTarball -name '*.a' -exec strip --strip-debug {} +

du -sh "$ENGINE"
