/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4; fill-column: 100 -*- */
/*
 * Copyright the Collabora Online contributors.
 *
 * SPDX-License-Identifier: MPL-2.0
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

#include <config.h>

#include "HttpRequest.hpp"
#include "lokassert.hpp"

#include <WopiTestServer.hpp>
#include <Log.hpp>
#include <Unit.hpp>
#include <UnitHTTP.hpp>
#include <helpers.hpp>
#include <common/Message.hpp>
#include <Poco/Net/HTTPRequest.h>
#include <Poco/Util/LayeredConfiguration.h>

#include <atomic>

using namespace std::literals;

/// From fe8a54c12115 (main): a modified document left idle while every save times out.
/// On co-25.04 the idle unload has no limit_store_failures check, so this is expected to fail.
class UnitWOPIIdleFailingSave : public WopiTestServer
{
    STATE_ENUM(Phase, Load, WaitLoadStatus, WaitModifiedStatus, WaitUnload, Done)
    _phase;

    static constexpr std::size_t LimitStoreFailures = 2;

    /// Saves that may fail on top of the limit before we call it a loop. A failed save and the
    /// wait before the next one take over half a minute, so one keeps the failing run short.
    static constexpr std::size_t ExtraFailures = 1;

    std::atomic<std::size_t> _failedSaves;

public:
    UnitWOPIIdleFailingSave()
        : WopiTestServer("UnitWOPIIdleFailingSave")
        , _phase(Phase::Load)
        , _failedSaves(0)
    {
        // A failed save and the wait before the next one take over half a minute.
        setTimeout(180s);
    }

    void configure(Poco::Util::LayeredConfiguration& config) override
    {
        WopiTestServer::configure(config);

        config.setUInt("per_document.idle_timeout_secs", 3);
        config.setUInt("per_document.limit_store_failures", LimitStoreFailures);
    }

    std::unique_ptr<http::Response>
    assertPutFileRequest(const Poco::Net::HTTPRequest& /*request*/) override
    {
        LOK_ASSERT_FAIL("Unexpected PutFile, as no save succeeds");

        return nullptr;
    }

    bool onDocumentLoaded(const std::string& message) override
    {
        TST_LOG("onDocumentLoaded: [" << message << ']');
        LOK_ASSERT_STATE(_phase, Phase::WaitLoadStatus);

        TRANSITION_STATE(_phase, Phase::WaitModifiedStatus);

        WSD_CMD("key type=input char=97 key=0");
        WSD_CMD("key type=up char=0 key=512");

        return true;
    }

    bool onDocumentModified(const std::string& message) override
    {
        TST_LOG("onDocumentModified: [" << message << ']');
        if (_phase == Phase::WaitModifiedStatus)
        {
            // The view stays connected and does nothing more, so the document goes idle.
            TRANSITION_STATE_MSG(_phase, Phase::WaitUnload,
                                 "Leaving the document idle, expecting failed saves");
        }

        return true;
    }

    bool onFilterLOKitMessage(const std::shared_ptr<Message>& message) override
    {
        if (message->contains(".uno:Save"))
        {
            // The save result never arrives, so the save times out and counts as failed. The
            // count stops once the document has unloaded.
            if (_phase != Phase::WaitUnload)
                return true;

            const std::size_t failed = ++_failedSaves;
            TST_LOG("Dropping save result #" << failed << ": [" << message->firstLine() << ']');
            if (failed > LimitStoreFailures + ExtraFailures)
            {
                failTest("Still saving the idle document after " + std::to_string(failed) +
                         " failed saves, with limit_store_failures of " +
                         std::to_string(LimitStoreFailures));
            }

            return true;
        }

        if (message->contains(".uno:ModifiedStatus") && message->tokens().size() > 1)
        {
            // Keep the document modified.
            StringVector stateTokens(StringVector::tokenize(message->tokens()[1], '='));
            if (stateTokens.size() == 2 && stateTokens.equals(0, ".uno:ModifiedStatus"))
                return !stateTokens.equals(1, "true");
        }

        return false;
    }

    bool onDataLoss(const std::string& reason) override
    {
        TST_LOG("onDataLoss: " << reason);
        LOK_ASSERT_STATE(_phase, Phase::WaitUnload);
        TRANSITION_STATE(_phase, Phase::Done);

        LOK_ASSERT_MESSAGE("Expected the saves to fail up to the limit before unloading",
                           _failedSaves >= LimitStoreFailures);
        passTest("Unloaded the idle document after " + std::to_string(_failedSaves) +
                 " failed saves");
        return failed();
    }

    void invokeWSDTest() override
    {
        switch (_phase)
        {
            case Phase::Load:
            {
                TRANSITION_STATE(_phase, Phase::WaitLoadStatus);

                TST_LOG("Load: initWebsocket");
                initWebsocket("/wopi/files/0?access_token=anything");

                WSD_CMD("load url=" + getWopiSrc());
                break;
            }
            case Phase::WaitLoadStatus:
            case Phase::WaitModifiedStatus:
            case Phase::WaitUnload:
            case Phase::Done:
                break;
        }
    }
};

UnitBase* unit_create_wsd(void) { return new UnitWOPIIdleFailingSave(); }

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
