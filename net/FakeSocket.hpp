/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4; fill-column: 100 -*- */
/*
 * Copyright the Collabora Office contributors.
 *
 * SPDX-License-Identifier: MPL-2.0
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/*
 * Socket API emulation for the embedded app frontends.
 * Functions: fakeSocket* family (Socket, Poll, Listen, Connect, etc.)
 *
 * Declared in every build. The app links net/FakeSocket.cpp, which emulates the
 * socket calls in memory; every other build links net/FakeSocket-stub.cpp, whose
 * entry points fail.
 */

#pragma once

#include <cstddef>
#include <cstdint>
#include <string>

#ifndef _WIN32
#include <poll.h>
#endif

void fakeSocketSetLoggingCallback(void (*)(const std::string&));

int fakeSocketSocket();

int fakeSocketPipe2(int pipefd[2]);

void fakeSocketWaitAny(int timeoutUs);

int fakeSocketPoll(struct pollfd *fds, std::size_t nfds, std::int64_t timeoutMicroseconds);

int fakeSocketListen(int fd);

int fakeSocketConnect(int fd1, int fd2);

int fakeSocketAccept4(int fd);

int fakeSocketPeer(int fd);

ssize_t fakeSocketAvailableDataLength(int fd);

ssize_t fakeSocketRead(int fd, void *buf, size_t nbytes);

ssize_t fakeSocketWrite(int fd, const void *buf, size_t nbytes);

int fakeSocketShutdown(int fd);

int fakeSocketClose(int fd);

void fakeSocketDumpState();

inline ssize_t fakeSocketWriteQueue(int fd, const void *buf, size_t nbytes)
{
    return fakeSocketWrite(fd, buf, nbytes);
}

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
