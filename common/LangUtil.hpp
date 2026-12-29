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

#pragma once

#include <cstddef>
#include <string>
#include <string_view>
#include <vector>

namespace LangUtil
{
    inline bool isRtlLanguage(std::string_view language)
    {
        // Compare only the language code, so that "arn" doesn't count as "ar".
        static constexpr std::string_view letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
        const std::string_view code = language.substr(0, language.find_first_not_of(letters));

        if (code == "ar" ||
            code == "arc" ||
            code == "dv" ||
            code == "fa" ||
            code == "ha" ||
            code == "he" ||
            code == "khw" ||
            code == "ks" ||
            code == "ku" ||
            code == "ps" ||
            code == "ur" ||
            code == "yi")
            return true;

        return false;
    }

    /// True if the language range matches the BCP 47 language tag: the tag is the range, or it
    /// is the range, a hyphen, and more subtags. So the range fi matches fi and fi-FI, and zh-Hans
    /// matches zh-Hans-CN and not zh-CN. This is the basic filtering of RFC 4647. The case of the
    /// letters makes no difference. An empty range matches nothing.
    constexpr bool matchesLanguageRange(std::string_view tag, std::string_view range)
    {
        const auto lower = [](char c) {
            return c >= 'A' && c <= 'Z' ? static_cast<char>(c - 'A' + 'a') : c;
        };

        if (range.empty() || tag.size() < range.size())
            return false;
        for (std::size_t i = 0; i < range.size(); ++i)
        {
            if (lower(tag[i]) != lower(range[i]))
                return false;
        }
        return tag.size() == range.size() || tag[range.size()] == '-';
    }

    /// The first of the preferred language tags that one of the available language ranges
    /// matches, spelled as it is in preferred, or an empty string when none matches.
    inline std::string firstAvailableLanguage(const std::vector<std::string>& preferred,
                                              const std::vector<std::string>& available)
    {
        for (const std::string& tag : preferred)
        {
            for (const std::string& range : available)
            {
                if (matchesLanguageRange(tag, range))
                    return tag;
            }
        }
        return std::string();
    }
}

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
