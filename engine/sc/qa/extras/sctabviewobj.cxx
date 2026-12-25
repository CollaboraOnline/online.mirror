/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4; fill-column: 100 -*- */
/*
 * This file is part of the Collabora Office project.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

#include <test/unoapi_test.hxx>
#include <test/container/xelementaccess.hxx>
#include <test/container/xenumerationaccess.hxx>
#include <test/container/xindexaccess.hxx>
#include <test/sheet/spreadsheetviewsettings.hxx>
#include <test/sheet/xactivationbroadcaster.hxx>
#include <test/sheet/xcellrangereferrer.hxx>
#include <test/sheet/xspreadsheetview.hxx>
#include <test/sheet/xviewfreezable.hxx>
#include <test/sheet/xviewsplitable.hxx>

#include <com/sun/star/beans/XPropertySet.hpp>
#include <com/sun/star/container/XIndexAccess.hpp>
#include <com/sun/star/frame/XController.hpp>
#include <com/sun/star/frame/XModel.hpp>
#include <com/sun/star/sheet/XSpreadsheet.hpp>
#include <com/sun/star/sheet/XSpreadsheetDocument.hpp>
#include <com/sun/star/sheet/XSpreadsheetView.hpp>
#include <com/sun/star/sheet/XViewFreezable.hpp>
#include <com/sun/star/sheet/XViewPane.hpp>
#include <com/sun/star/sheet/XViewSplitable.hpp>
#include <com/sun/star/table/XColumnRowRange.hpp>
#include <com/sun/star/text/WritingMode2.hpp>
#include <cpo/uno/XInterface.hpp>

#include <cpo/uno/Reference.hxx>

#include <cppu/unotype.hxx>

using namespace css;
using namespace ::cpo;
using namespace ::cpo::uno;

namespace sc_apitest
{
class ScTabViewObj : public UnoApiTest,
                     public apitest::SpreadsheetViewSettings,
                     public apitest::XActivationBroadcaster,
                     public apitest::XCellRangeReferrer,
                     public apitest::XElementAccess,
                     public apitest::XEnumerationAccess,
                     public apitest::XIndexAccess,
                     public apitest::XSpreadsheetView,
                     public apitest::XViewFreezable,
                     public apitest::XViewSplitable
{
public:
    ScTabViewObj();

    virtual uno::Reference<cpo::uno::XInterface> init() override;
    virtual uno::Reference<cpo::uno::XInterface> getXSpreadsheet(const sal_Int16 nNumber = 0) override;

    virtual void setUp() override;

    void testSplitCellBesideHeaders();

    CPPUNIT_TEST_SUITE(ScTabViewObj);

    // SpreadsheetViewSettings
    CPPUNIT_TEST(testSpreadsheetViewSettingsProperties);

    // XActivationBroadcaster
    CPPUNIT_TEST(testAddRemoveActivationEventListener);

    // XCellRangeReferrer
    //Disabled till it's clear why it fails on some machines.
    //CPPUNIT_TEST(testGetReferredCells);

    // XElementAccess
    CPPUNIT_TEST(testGetElementType);
    CPPUNIT_TEST(testHasElements);

    // XEnumerationAccess
    CPPUNIT_TEST(testCreateEnumeration);

    // XIndexAccess
    CPPUNIT_TEST(testGetByIndex);
    CPPUNIT_TEST(testGetCount);

    // XSpreadsheetView
    CPPUNIT_TEST(testGetSetActiveSheet);

    // XViewFreezable
    CPPUNIT_TEST(testFreeze);

    // XViewSplitable
    CPPUNIT_TEST(testSplit);
    CPPUNIT_TEST(testSplitCellBesideHeaders);

    CPPUNIT_TEST_SUITE_END();
};

ScTabViewObj::ScTabViewObj()
    : UnoApiTest(u"/sc/qa/extras/testdocuments"_ustr)
    , XElementAccess(cppu::UnoType<sheet::XViewPane>::get())
    , XIndexAccess(1)
{
}

uno::Reference<cpo::uno::XInterface> ScTabViewObj::init()
{
    uno::Reference<sheet::XSpreadsheetDocument> xDoc(mxComponent, uno::UNO_QUERY_THROW);
    uno::Reference<frame::XModel> xModel(xDoc, uno::UNO_QUERY_THROW);

    setCellRange(table::CellRangeAddress(0, 0, 0, 6, 23));

    return xModel->getCurrentController();
}

uno::Reference<cpo::uno::XInterface> ScTabViewObj::getXSpreadsheet(const sal_Int16 nNumber)
{
    uno::Reference<sheet::XSpreadsheetDocument> xDoc(mxComponent, UNO_QUERY_THROW);

    uno::Reference<sheet::XSpreadsheets> xSheets(xDoc->getSheets(), UNO_SET_THROW);
    xSheets->insertNewByName(u"Sheet2"_ustr, 2);
    uno::Reference<container::XIndexAccess> xIndex(xDoc->getSheets(), UNO_QUERY_THROW);
    uno::Reference<sheet::XSpreadsheet> xSheet(xIndex->getByIndex(nNumber), UNO_QUERY_THROW);

    return xSheet;
}

void ScTabViewObj::setUp()
{
    UnoApiTest::setUp();
    loadFromURL(u"private:factory/scalc"_ustr);
}

void ScTabViewObj::testSplitCellBesideHeaders()
{
    // Given a sheet with rows lower than the column header, and columns narrower than the row
    // header:
    auto xController = init().queryThrow<frame::XController>();
    auto xView = xController.queryThrow<sheet::XSpreadsheetView>();
    auto xSheet = xView->getActiveSheet().queryThrow<table::XColumnRowRange>();
    for (sal_Int32 i = 0; i < 10; ++i)
    {
        auto xRow = xSheet->getRows()->getByIndex(i).queryThrow<beans::XPropertySet>();
        xRow->setPropertyValue(u"Height"_ustr, uno::Any(sal_Int32(300)));
        auto xColumn = xSheet->getColumns()->getByIndex(i).queryThrow<beans::XPropertySet>();
        xColumn->setPropertyValue(u"Width"_ustr, uno::Any(sal_Int32(500)));
    }
    auto xFreezable = xController.queryThrow<sheet::XViewFreezable>();
    auto xSplitable = xController.queryThrow<sheet::XViewSplitable>();

    // When freezing two columns and three rows:
    xFreezable->freezeAtPosition(2, 3);

    // Then the split is before the third column and the fourth row:
    CPPUNIT_ASSERT(xFreezable->hasFrozenPanes());
    // Without the fix, this was 4: the column header was counted as a row.
    CPPUNIT_ASSERT_EQUAL(sal_Int32(3), xSplitable->getSplitRow());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(2), xSplitable->getSplitColumn());

    // When splitting at the same place without freezing:
    const sal_Int32 nX = xSplitable->getSplitHorizontal();
    const sal_Int32 nY = xSplitable->getSplitVertical();
    xSplitable->splitAtPosition(nX, nY);

    // Then the split is before the same cell:
    CPPUNIT_ASSERT(!xFreezable->hasFrozenPanes());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(3), xSplitable->getSplitRow());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(2), xSplitable->getSplitColumn());

    // When the split is inside a cell, then that cell is before the split, too:
    xSplitable->splitAtPosition(nX + 1, nY + 1);
    CPPUNIT_ASSERT_EQUAL(sal_Int32(4), xSplitable->getSplitRow());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(3), xSplitable->getSplitColumn());

    // When all the cells beside the split are hidden, then it is before the last cell:
    const sal_Int32 nLastColumn = xSheet->getColumns()->getCount() - 1;
    const sal_Int32 nLastRow = xSheet->getRows()->getCount() - 1;
    auto xHidden = xView->getActiveSheet()->getCellRangeByPosition(4, 4, nLastColumn, nLastRow);
    auto xHiddenCells = xHidden.queryThrow<table::XColumnRowRange>();
    auto xHiddenColumns = xHiddenCells->getColumns().queryThrow<beans::XPropertySet>();
    auto xHiddenRows = xHiddenCells->getRows().queryThrow<beans::XPropertySet>();
    xHiddenColumns->setPropertyValue(u"IsVisible"_ustr, uno::Any(false));
    xHiddenRows->setPropertyValue(u"IsVisible"_ustr, uno::Any(false));
    xSplitable->splitAtPosition(nX + 100, nY + 100);
    CPPUNIT_ASSERT_EQUAL(nLastRow, xSplitable->getSplitRow());
    CPPUNIT_ASSERT_EQUAL(nLastColumn, xSplitable->getSplitColumn());

    // When splitting a right-to-left sheet at the same place from its right edge:
    auto xSheetProps = xSheet.queryThrow<beans::XPropertySet>();
    xSheetProps->setPropertyValue(u"TableLayout"_ustr, uno::Any(text::WritingMode2::RL_TB));
    xSplitable->splitAtPosition(200, nY);
    // getSplitHorizontal counts from the right here, and splitAtPosition from the left
    const sal_Int32 nLastX = xSplitable->getSplitHorizontal() + 200;
    xSplitable->splitAtPosition(nLastX - nX, nY);

    // Then the split is before the same cell:
    CPPUNIT_ASSERT_EQUAL(nX, xSplitable->getSplitHorizontal());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(3), xSplitable->getSplitRow());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(2), xSplitable->getSplitColumn());
}

CPPUNIT_TEST_SUITE_REGISTRATION(ScTabViewObj);

} // namespace sc_apitest

CPPUNIT_PLUGIN_IMPLEMENT();

/* vim:set shiftwidth=4 softtabstop=4 expandtab cinoptions=b1,g0,N-s cinkeys+=0=break: */
