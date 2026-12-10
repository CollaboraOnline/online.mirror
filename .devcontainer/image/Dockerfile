# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
#
# The development image of Collabora Online: Ubuntu 24.04 with the build dependencies of online
# and an engine already built in /opt/engine, so a contributor only builds online (minutes, not
# hours). .devcontainer/devcontainer.json uses it, for GitHub Codespaces and for VS Code Dev
# Containers. build-and-push.sh builds and publishes it.
#
# The build context is a directory holding engine/, the output of build-engine.sh: the pruned
# engine, .online-commit (the commit it was built from) and .runtime-packages. Online builds
# against this engine only from that same commit (see post-create.sh).

FROM mcr.microsoft.com/devcontainers/base:ubuntu-24.04
ENV DEBIAN_FRONTEND=noninteractive

COPY engine/.runtime-packages /tmp/runtime-packages

# The online build: the compiler the engine was built with, autotools, the libraries online uses
# from the system, and the tools the engine build system calls. The engine's configuration runs
# the compiler through ccache, so online's server programs, which build with the engine's build
# system, need it too.
RUN apt-get update && \
    apt-get install -y \
        build-essential ccache autoconf automake libtool pkg-config gperf \
        python3 python3-polib python3-lxml \
        libcap-dev libcap2-bin libpam-dev libssl-dev libzstd-dev libpng-dev libcppunit-dev \
        fontconfig cpio file wget curl git xz-utils bison flex patch jq uuid-runtime \
        $(cat /tmp/runtime-packages) && \
    rm -rf /var/lib/apt/lists/* /tmp/runtime-packages

# Node.js for the browser part. Online needs version 20 or later, and Ubuntu 24.04 ships 18, so it
# comes from nodejs.org: an LTS release, checked against its published checksum.
ARG NODE_VERSION=24.23.0
ARG NODE_SHA256=2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369
RUN curl -fsSLo /tmp/node.tar.xz \
        https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.xz && \
    echo "$NODE_SHA256  /tmp/node.tar.xz" | sha256sum -c - && \
    tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 --no-same-owner \
        --exclude=CHANGELOG.md --exclude=LICENSE --exclude=README.md && \
    rm /tmp/node.tar.xz && \
    node --version && npm --version

COPY --chown=1000:1000 engine /opt/engine

# Every library the engine loads must resolve in this image.
RUN ! find /opt/engine/instdir/program -type f -name '*.so' -exec ldd {} + 2>/dev/null | \
    grep 'not found'

ENV COOL_ENGINE=/opt/engine
LABEL org.opencontainers.image.source=https://github.com/CollaboraOnline/online.mirror \
      org.opencontainers.image.description="Collabora Online development image with a prebuilt engine"
