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
# Builds the development image, checks that online builds and starts with it, and pushes it.
# The nightly GitHub workflow .github/workflows/devcontainer-image.yml runs it, and it runs the
# same way on any machine with Docker.
#
#   build-and-push.sh             # build main, test, push :latest and :<commit>
#   NO_PUSH=1 build-and-push.sh   # build and test only
#
# Environment:
#   IMAGE                  image name (default ghcr.io/collaboraonline/online-dev)
#   ONLINE_REPO, ONLINE_REF what to build (default: Gerrit, main)
#   WORK                   working directory (default ./devcontainer-build); WORK/ccache keeps the
#                          compiler cache and WORK/tarballs the downloaded external tarballs
#                          between runs, WORK/context/engine receives the engine
#   ENGINE_BUILD_SECONDS   passed to build-engine.sh: stop the engine build after this long
#   REUSE_ENGINE           when set, keep the engine in WORK/context/engine from an earlier run and
#                          only build and test the image

set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
IMAGE=${IMAGE:-ghcr.io/collaboraonline/online-dev}
ONLINE_REPO=${ONLINE_REPO:-https://gerrit.collaboraoffice.com/online}
ONLINE_REF=${ONLINE_REF:-main}
WORK=$(mkdir -p "${WORK:-devcontainer-build}" && cd "${WORK:-devcontainer-build}" && pwd)

if [ -n "${REUSE_ENGINE:-}" ]; then
    echo "REUSE_ENGINE is set: using the engine from an earlier run"
else
    # The engine from an earlier run belongs to the container's user, so a container removes it.
    docker run --rm -v "$WORK:/work" ubuntu:24.04 rm -rf /work/context
    mkdir -p "$WORK/context/engine" "$WORK/ccache" "$WORK/tarballs"

    docker run --rm \
        -e ONLINE_REPO="$ONLINE_REPO" -e ONLINE_REF="$ONLINE_REF" \
        -e ENGINE_BUILD_SECONDS="${ENGINE_BUILD_SECONDS:-}" \
        -v "$HERE:/scripts:ro" -v "$WORK/context/engine:/opt/engine" -v "$WORK/ccache:/ccache" \
        -v "$WORK/tarballs:/tarballs" ubuntu:24.04 bash /scripts/build-engine.sh
fi

COMMIT=$(cat "$WORK/context/engine/.online-commit")
docker build --pull -f "$HERE/Dockerfile" -t "$IMAGE:candidate" "$WORK/context"

# The test does what a contributor's dev container does: clone online at the engine's commit,
# run post-create.sh, start coolwsd and ask it whether it is ready.
# post-create.sh comes from this checkout, so the test also covers a change to it.
docker run --rm --security-opt seccomp=unconfined --user vscode \
    -v "$HERE/../post-create.sh:/tmp/post-create.sh:ro" "$IMAGE:candidate" bash -c "
    set -euo pipefail
    cd ~
    git init -q online && cd online
    git fetch -q --depth 1 '$ONLINE_REPO' $COMMIT
    git checkout -q FETCH_HEAD
    mkdir -p .devcontainer && cp /tmp/post-create.sh .devcontainer/
    .devcontainer/post-create.sh
    (make run > run.log 2>&1 &)
    for _ in \$(seq 1 120); do grep -q 'Ready to accept connections' run.log && break; sleep 2; done
    curl -skf https://localhost:9980/readyz >/dev/null || { tail -50 run.log; exit 1; }
    echo 'coolwsd is ready'
"

if [ -n "${NO_PUSH:-}" ]; then
    echo "NO_PUSH is set: tested $IMAGE:candidate, not pushed"
    exit 0
fi
docker tag "$IMAGE:candidate" "$IMAGE:${COMMIT:0:12}"
docker tag "$IMAGE:candidate" "$IMAGE:latest"
docker push "$IMAGE:${COMMIT:0:12}"
docker push "$IMAGE:latest"
