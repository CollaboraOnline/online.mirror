/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4 -*- */
/*
 * This file is part of the Collabora Office project.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

#include <sal/config.h>

#include <cpo/uno/Reference.hxx>
#include <cpo/uri/UriReferenceFactory.hpp>
#include <cpo/uri/XVndSunStarExpandUrlReference.hpp>
#include <com/sun/star/util/theMacroExpander.hpp>
#include <comphelper/getexpandeduri.hxx>
#include <rtl/ustring.hxx>

namespace cpo::uno { class XComponentContext; }

OUString comphelper::getExpandedUri(
    cpo::uno::Reference<cpo::uno::XComponentContext> const & context,
    OUString const & uri)
{
    cpo::uno::Reference<cpo::uri::XVndSunStarExpandUrlReference> ref(
        cpo::uri::UriReferenceFactory::create(context)->parse(uri),
        cpo::uno::UNO_QUERY);
    return ref.is()
        ? ref->expand(css::util::theMacroExpander::get(context)) : uri;
}

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
