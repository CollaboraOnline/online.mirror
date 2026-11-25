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

// HostUtil is only used in non-mobile apps.
#if !MOBILEAPP

#include "HostUtil.hpp"

#include <common/CommandControl.hpp>
#include <common/ConfigUtil.hpp>
#include <common/Log.hpp>
#include <common/RegexUtil.hpp>

#include <map>
#include <regex>
#include <set>
#include <string>

WopiHostList HostUtil::WopiHosts;
std::map<std::string, std::string> HostUtil::AliasHosts;
std::set<std::string> HostUtil::hostList;
std::string HostUtil::FirstHost;
bool HostUtil::WopiEnabled;
std::set<std::string> HostUtil::AllowedWSOriginList;

bool WopiHostList::Entry::matches(const std::string& host) const
{
    return RegexUtil::matchRegex(pattern, host);
}

void WopiHostList::add(const std::string& host, int port, bool allow)
{
    Entry entry;
    entry.pattern = host;
    entry.port = port;
    entry.allow = allow;
    _entries.push_back(std::move(entry));
}

void WopiHostList::allow(const std::string& host, int port)
{
    add(host, port, true);
}

void WopiHostList::deny(const std::string& host)
{
    add(host, AnyPort, false);
}

bool WopiHostList::match(const std::string& host, int port) const
{
    bool allowed = false;
    for (const Entry& entry : _entries)
    {
        if (!entry.matches(host))
            continue;
        // A blocked host is blocked on every port.
        if (!entry.allow)
            return false;
        if (port == AnyPort || entry.port == AnyPort || entry.port == port)
            allowed = true;
    }

    return allowed;
}

void HostUtil::parseWopiHost(const Poco::Util::LayeredConfiguration& conf)
{
    // Parse the WOPI settings.
    WopiHosts.clear();
    WopiEnabled = conf.getBool("storage.wopi[@allow]", false);
    if (WopiEnabled)
    {
        for (size_t i = 0;; ++i)
        {
            const std::string path = "storage.wopi.host[" + std::to_string(i) + ']';
            if (!conf.has(path))
            {
                break;
            }

            HostUtil::addWopiHost(conf.getString(path, ""), 0,
                                  conf.getBool(path + "[@allow]", false));
        }
    }
}

void HostUtil::addWopiHost(const std::string& host, int port, bool allow)
{
    if (host.empty())
        return;

    if (allow)
    {
        LOG_INF("Adding trusted WOPI host: [" << host << "] on "
                                              << (port ? "port " + std::to_string(port)
                                                       : std::string("any port")));
        WopiHosts.allow(host, port);
    }
    else
    {
        // A blocked host is blocked on every port, so that no entry allows it elsewhere.
        if (port)
            LOG_WRN("The blocked WOPI host [" << host << "] is blocked on every port, not only on "
                                              << port);
        LOG_INF("Adding blocked WOPI host: [" << host << "].");
        WopiHosts.deny(host);
    }
}

bool HostUtil::allowedWopiHost(const std::string& host)
{
    return WopiEnabled && WopiHosts.match(host);
}

bool HostUtil::allowedWopiHost(const std::string& host, int port)
{
    return WopiEnabled && WopiHosts.match(host, port);
}

bool HostUtil::allowedWopiUrl(const std::string& url)
{
    try
    {
        const Poco::URI uri(url);
        return allowedWopiHost(uri.getHost(), uri.getPort());
    }
    catch (const std::exception&)
    {
        return false;
    }
}

std::string HostUtil::parseAlias(const std::string& aliasPattern)
{
    int port = 0;
    return parseAlias(aliasPattern, port);
}

std::string HostUtil::parseAlias(const std::string& aliasPattern, int& port)
{
    port = 0;
    if (!RegexUtil::isRegexValid(aliasPattern))
    {
        return {};
    }

    // check if it is plain uri, then convert to a strict regex for this uri if needed
    // Must be a full match.
    // The group hostname captures the hostname, the group port the port without its colon.
    Poco::RegularExpression re(
        "^(https?://)?(?<hostname>([a-z0-9\\-]+)(\\.[a-z0-9\\-]+)+)(:(?<port>[0-9]{1,5}))?(/[a-z0-9\\-&?_]*)*$",
        Poco::RegularExpression::RE_CASELESS);

    std::vector<Poco::RegularExpression::Match> matches;
    if (re.match(aliasPattern, 0, matches) && matches.size() > 1)
    {
        std::string hostname;
        for (const auto& match : matches)
        {
            // A group that took no part in the match has no offset.
            if (match.offset == std::string::npos)
                continue;

            if (match.name == "hostname")
                hostname = aliasPattern.substr(match.offset, match.length);
            else if (match.name == "port")
                port = std::stoi(aliasPattern.substr(match.offset, match.length));
        }

        if (hostname.empty())
        {
            LOG_DBG("parseAlias: error could not find hostname in: " << aliasPattern);
            return {};
        }

        // make the hostname a regex matching itself
        Util::replaceAllSubStr(hostname, ".", "\\.");

        return hostname;
    }

    // A regular expression. Digits after its only colon are a port, as in aliasname.*\.com:port;
    // the colons of an IPv6 address are left alone.
    static const std::regex portRe("^([^:]+):([0-9]{1,5})$");
    std::smatch portMatches;
    if (std::regex_match(aliasPattern, portMatches, portRe) &&
        RegexUtil::isRegexValid(portMatches[1].str()))
    {
        port = std::stoi(portMatches[2].str());
        return portMatches[1].str();
    }

    return aliasPattern;
}

void HostUtil::parseAliases(Poco::Util::LayeredConfiguration& conf)
{
    WopiEnabled = conf.getBool("storage.wopi[@allow]", false);

    //set alias_groups mode to compat
    if (!conf.has("storage.wopi.alias_groups"))
    {
        conf.setString("storage.wopi.alias_groups[@mode]", "compat");
        return;
    }

    if (conf.has("storage.wopi.alias_groups.group[0]"))
    {
        // group defined in alias_groups
        if (Util::iequal(ConfigUtil::getString("storage.wopi.alias_groups[@mode]", "first"),
                         "first"))
        {
            LOG_ERR("Admins did not set the alias_groups mode to 'groups'");
            AliasHosts.clear();
            return;
        }
    }
    else if (Util::iequal(ConfigUtil::getString("storage.wopi.alias_groups[@mode]", "first"),
                          "groups"))
    {
        LOG_WRN("alias_groups mode is 'groups' but no <group> is defined; all WOPI "
                "hosts will be denied. Define at least one group, or use mode='first'.");
    }

    AliasHosts.clear();
    WopiHosts.clear();
    hostList.clear();
#if ENABLE_FEATURE_LOCK
    CommandControl::LockManager::unlockLinkMap.clear();
#endif

    for (size_t i = 0;; i++)
    {
        const std::string path = "storage.wopi.alias_groups.group[" + std::to_string(i) + ']';
        if (!conf.has(path + ".host"))
        {
            break;
        }

        const std::string uri = conf.getString(path + ".host", "");
        if (uri.empty())
        {
            continue;
        }

        const bool allow = conf.getBool(path + ".host[@allow]", false);
        const Poco::URI realUri(uri);

        try
        {
#if ENABLE_FEATURE_LOCK
            CommandControl::LockManager::mapUnlockLink(realUri.getHost(), path);
#endif
            HostUtil::hostList.insert(realUri.getHost());
            // A port counts only when it was written.
            HostUtil::addWopiHost(realUri.getHost(), realUri.getSpecifiedPort(), allow);
        }
        catch (const Poco::Exception& exc)
        {
            LOG_WRN("parseAliases: " << exc.displayText());
        }

        static bool warnedInvalidRegex = false;
        static bool warnedAboutPipe = false;
        for (size_t j = 0;; j++)
        {
            const std::string aliasPath = path + ".alias[" + std::to_string(j) + ']';
            if (!conf.has(aliasPath))
            {
                break;
            }

            auto aliasString = conf.getString(aliasPath, "");
            if (aliasString.empty())
            {
                continue;
            }

            if (!warnedAboutPipe && aliasString.find('|') != std::string::npos)
            {
                LOG_WRN(
                    "Using | to define multiple alias is deprecated, it is recommended to use an "
                    "<alias> element for each alias. If the | is part of a regex disregard.");
            }

            for (std::string& aliasPattern : Util::splitStringToVector(aliasString, '|'))
            {
                int port = 0;
                aliasPattern = parseAlias(aliasPattern, port);
                if (aliasPattern.empty())
                {
                    if (!warnedInvalidRegex)
                        LOG_WRN("parseAliases: found invalid alias pattern: [" << aliasPattern << "] for uri" << uri);
                    continue;
                }
                LOG_DBG("parseAliases: Mapped URI alias ["
                        << aliasPattern << "] to canonical URI [" << realUri.getAuthority()
                        << ']');
                AliasHosts.emplace(aliasPattern, realUri.getAuthority());
#if ENABLE_FEATURE_LOCK
                CommandControl::LockManager::mapUnlockLink(aliasPattern, path);
#endif
                HostUtil::addWopiHost(aliasPattern, port, allow);
            }
        }
        warnedInvalidRegex = true;
        warnedAboutPipe = true;
    }
}

std::string HostUtil::getNewUri(const Poco::URI& uri)
{
    if (Util::iequal(ConfigUtil::getString("storage.wopi.alias_groups[@mode]", "first"), "compat"))
    {
        return uri.getPath();
    }

    Poco::URI newUri(uri);
    const std::string value = RegexUtil::getValue(AliasHosts, newUri.getAuthority());
    if (!value.empty())
    {
        newUri.setAuthority(value);
    }
    else
    {
        // It is allowed for the host to be a regex.
        // In that case, the first who connects is treated as the 'host', and stored to the AliasHosts here
        const std::string val = RegexUtil::getValue(hostList, newUri.getHost());
        // compare incoming request's host with existing hostList , if they are not equal it is regex and we store
        // the pair in AliasHosts
        if (!val.empty() && val.compare(newUri.getHost()) != 0)
        {
            LOG_DBG("Mapped URI alias [" << val << "] to canonical URI [" << newUri.getHost()
                                         << ']');
            AliasHosts.emplace(val, newUri.getHost());
        }
    }

    if (newUri.getAuthority().empty())
    {
        return newUri.getPath();
    }

    return newUri.getScheme() + "://" + newUri.getHost() + ':' + std::to_string(newUri.getPort()) +
           newUri.getPath();
}

const Poco::URI HostUtil::getNewLockedUri(const Poco::URI& uri)
{
    Poco::URI newUri(uri);
    const std::string value = RegexUtil::getValue(AliasHosts, newUri.getAuthority());
    if (!value.empty())
    {
        newUri.setAuthority(value);
        LOG_WRN("The locked_host: " << uri.getAuthority() << " is alias of "
                                    << newUri.getAuthority() << ", Applying "
                                    << newUri.getAuthority() << " locked_host settings.");
    }

    return newUri;
}

void HostUtil::setFirstHost(const Poco::URI& uri)
{
    if (Util::iequal(ConfigUtil::getString("storage.wopi.alias_groups[@mode]", "first"), "compat"))
    {
        return;
    }

    if (WopiHosts.empty())
    {
        if (FirstHost.empty())
        {
            FirstHost = uri.getAuthority();
            addWopiHost(uri.getHost(), uri.getPort(), true);
        }
    }
    else if(!FirstHost.empty() && FirstHost != uri.getAuthority())
    {
        LOG_ERR("Only allowed host is: "
                << FirstHost
                << ", To use multiple host/aliases check alias_groups tag in configuration");
    }
}

void HostUtil::parseAllowedWSOrigins(Poco::Util::LayeredConfiguration& conf)
{
    for (size_t i = 0;; i++)
    {
        const std::string path =
            "indirection_endpoint.geolocation_setup.allowed_websocket_origins.origin[" +
            std::to_string(i) + ']';
        if (!conf.has(path))
        {
            break;
        }
        std::string origin = conf.getString(path, "");
        if (!origin.empty())
        {
            LOG_INF("Adding Origin[" << origin << "] to allowed websocket origin list");
            HostUtil::AllowedWSOriginList.insert(std::move(origin));
        }
    }
}

bool HostUtil::allowedWSOrigin(const std::string& origin)
{
    return AllowedWSOriginList.find(origin) != AllowedWSOriginList.end();
}

bool HostUtil::isWopiHostsEmpty()
{
    return WopiHosts.empty();
}

#endif // !MOBILEAPP

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
