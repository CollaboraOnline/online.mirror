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

#include <sal/config.h>

#include <com/sun/star/drawing/DashStyle.hpp>
#include <com/sun/star/drawing/HatchStyle.hpp>
#include <com/sun/star/lang/IllegalArgumentException.hpp>

#include <comphelper/extract.hxx>

#include <cppunit/TestAssert.h>
#include <cppunit/TestFixture.h>
#include <cppunit/extensions/HelperMacros.h>

namespace
{
CPPUNIT_TEST_FIXTURE(CppUnit::TestFixture, testTryAny2Enum)
{
    css::drawing::DashStyle eStyle = css::drawing::DashStyle_RECT;

    // The enum of the given type, and an integer up to 32 bits:
    CPPUNIT_ASSERT(cppu::tryAny2Enum(eStyle, cpo::uno::Any(css::drawing::DashStyle_ROUND)));
    CPPUNIT_ASSERT_EQUAL(css::drawing::DashStyle_ROUND, eStyle);
    CPPUNIT_ASSERT(cppu::tryAny2Enum(eStyle, cpo::uno::Any(sal_Int16(2))));
    CPPUNIT_ASSERT_EQUAL(css::drawing::DashStyle_RECTRELATIVE, eStyle);
    CPPUNIT_ASSERT(cppu::tryAny2Enum(eStyle, cpo::uno::Any(sal_Int32(3))));
    CPPUNIT_ASSERT_EQUAL(css::drawing::DashStyle_ROUNDRELATIVE, eStyle);

    // Anything else leaves the value unchanged:
    CPPUNIT_ASSERT(!cppu::tryAny2Enum(eStyle, cpo::uno::Any(sal_Int64(1))));
    CPPUNIT_ASSERT(!cppu::tryAny2Enum(eStyle, cpo::uno::Any(css::drawing::HatchStyle_SINGLE)));
    CPPUNIT_ASSERT(!cppu::tryAny2Enum(eStyle, cpo::uno::Any(u"1"_ustr)));
    CPPUNIT_ASSERT(!cppu::tryAny2Enum(eStyle, cpo::uno::Any()));
    CPPUNIT_ASSERT_EQUAL(css::drawing::DashStyle_ROUNDRELATIVE, eStyle);

    CPPUNIT_ASSERT_THROW(cppu::any2enum(eStyle, cpo::uno::Any()),
                         css::lang::IllegalArgumentException);
}
}

/* vim:set shiftwidth=4 softtabstop=4 expandtab cinoptions=b1,g0,N-s cinkeys+=0=break: */
