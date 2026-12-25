/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4 -*- */
/*
 * This file is part of the Collabora Office project.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

#include <sal/config.h>

#include <algorithm>

#include <sdtiledrenderingtest.hxx>

#include <comphelper/propertysequence.hxx>
#include <comphelper/sequenceashashmap.hxx>
#include <com/sun/star/awt/FontWeight.hpp>
#include <com/sun/star/beans/XPropertySet.hpp>
#include <com/sun/star/container/XEnumerationAccess.hpp>
#include <com/sun/star/container/XIndexReplace.hpp>
#include <com/sun/star/container/XNameAccess.hpp>
#include <com/sun/star/style/NumberingType.hpp>
#include <com/sun/star/style/XStyleFamiliesSupplier.hpp>
#include <com/sun/star/table/XCellRange.hpp>
#include <com/sun/star/text/XTextRange.hpp>
#include <editeng/editeng.hxx>
#include <editeng/editview.hxx>
#include <editeng/outliner.hxx>
#include <o3tl/unit_conversion.hxx>
#include <sdpage.hxx>
#include <svx/svdotable.hxx>
#include <unomodel.hxx>
#include <ViewShell.hxx>
#include <View.hxx>
#include <DrawDocShell.hxx>
#include <vcl/keycodes.hxx>
#include <vcl/scheduler.hxx>
#include <vcl/virdev.hxx>

using namespace css;
using namespace ::cpo;

namespace
{
CPPUNIT_TEST_FIXTURE(SdTiledRenderingTest, testMergedPasteTableShape)
{
    // Load the document.
    SdXImpressDocument* pXImpressDocument = createDoc("table-shape.fodp");
    sd::ViewShell* pViewShell = pXImpressDocument->GetDocShell()->GetViewShell();
    SdPage* pActualPage = pViewShell->GetActualPage();
    SdrObject* pObject = pActualPage->GetObj(0);
    auto pTableObject = dynamic_cast<sdr::table::SdrTableObj*>(pObject);
    CPPUNIT_ASSERT(pTableObject);
    SdrView* pView = pViewShell->GetView();
    pView->MarkObj(pTableObject, pView->GetSdrPageView());

    // Create a cell selection and set the cell-level font height.
    // Go to the end of the B1 cell.
    pXImpressDocument->postKeyEvent(COKitKeyEventType::DOWN, 0, KEY_LEFT);
    pXImpressDocument->postKeyEvent(COKitKeyEventType::UP, 0, KEY_LEFT);
    // Create a B1->C1 cell selection.
    const int nShiftRight = KEY_SHIFT + KEY_RIGHT;
    pXImpressDocument->postKeyEvent(COKitKeyEventType::DOWN, 0, nShiftRight);
    pXImpressDocument->postKeyEvent(COKitKeyEventType::UP, 0, nShiftRight);
    cpo::uno::Sequence<beans::PropertyValue> aArgs = comphelper::InitPropertySequence({
        { u"FontHeight.Height"_ustr, cpo::uno::Any(static_cast<float>(12)) },
    });
    dispatchCommand(mxComponent, u".uno:FontHeight"_ustr, aArgs);

    // Build a formatted clipboard source in A1: "before" at 20pt bold. Font
    // height is outside the merged-paste character whitelist and bold is on it,
    // so after a merged paste into B1 the font height should drop to the
    // destination cell's 12pt while bold survives.
    pTableObject->setActiveCell(sdr::table::CellPos(0, 0));
    pView->SdrBeginTextEdit(pTableObject);
    EditView& rSrcEditView = pView->GetTextEditOutlinerView()->GetEditView();
    rSrcEditView.SetSelection(ESelection(0, 0, 0, 6));
    CPPUNIT_ASSERT_EQUAL(u"before"_ustr, rSrcEditView.GetSelected());
    aArgs = {};
    dispatchCommand(mxComponent, u".uno:Bold"_ustr, aArgs);
    aArgs = comphelper::InitPropertySequence({
        { u"FontHeight.Height"_ustr, cpo::uno::Any(static_cast<float>(20)) },
    });
    dispatchCommand(mxComponent, u".uno:FontHeight"_ustr, aArgs);
    rSrcEditView.SetSelection(ESelection(0, 0, 0, 6));
    aArgs = {};
    dispatchCommand(mxComponent, u".uno:Copy"_ustr, aArgs);
    pView->SdrEndTextEdit();

    // Merge-paste at the start of B1.
    pTableObject->setActiveCell(sdr::table::CellPos(1, 0));
    pView->SdrBeginTextEdit(pTableObject);
    EditView& rEditView = pView->GetTextEditOutlinerView()->GetEditView();
    rEditView.SetSelection(ESelection(0, 0, 0, 0));
    aArgs = comphelper::InitPropertySequence({
        { u"Merged"_ustr, cpo::uno::Any(true) },
    });
    dispatchCommand(mxComponent, u".uno:Paste"_ustr, aArgs);
    pView->SdrEndTextEdit();

    // B1 should now be "beforehello": "before" (pasted) at 12pt bold and
    // "hello" (original) at 12pt.
    uno::Reference<table::XCellRange> xTable = pTableObject->getTable();
    uno::Reference<text::XTextRange> xCell(xTable->getCellByPosition(1, 0), uno::UNO_QUERY);
    uno::Reference<container::XEnumerationAccess> xText(xCell->getText(), uno::UNO_QUERY);
    uno::Reference<container::XEnumerationAccess> xParagraph(
        xText->createEnumeration()->nextElement(), uno::UNO_QUERY);
    uno::Reference<container::XEnumeration> xPortions = xParagraph->createEnumeration();

    uno::Reference<text::XTextRange> xPasted(xPortions->nextElement(), uno::UNO_QUERY);
    CPPUNIT_ASSERT_EQUAL(u"before"_ustr, xPasted->getString());
    uno::Reference<beans::XPropertySet> xPastedProps(xPasted, uno::UNO_QUERY);
    int nPastedHeight = xPastedProps->getPropertyValue(u"CharHeight"_ustr).get<float>();
    // Without the merged-paste character filter firing for the whole paste,
    // this test would have failed with:
    // - Expected: 12
    // - Actual  : 20
    // i.e. "before" kept its source 20pt instead of taking the destination
    // cell's 12pt.
    CPPUNIT_ASSERT_EQUAL(12, nPastedHeight);
    float fPastedWeight = {};
    xPastedProps->getPropertyValue(u"CharWeight"_ustr) >>= fPastedWeight;
    CPPUNIT_ASSERT_EQUAL(awt::FontWeight::BOLD, fPastedWeight);

    uno::Reference<text::XTextRange> xOrig(xPortions->nextElement(), uno::UNO_QUERY);
    CPPUNIT_ASSERT_EQUAL(u"hello"_ustr, xOrig->getString());
    uno::Reference<beans::XPropertySet> xOrigProps(xOrig, uno::UNO_QUERY);
    int nOrigHeight = xOrigProps->getPropertyValue(u"CharHeight"_ustr).get<float>();
    CPPUNIT_ASSERT_EQUAL(12, nOrigHeight);
}

CPPUNIT_TEST_FIXTURE(SdTiledRenderingTest, testMergedPasteTableShapeDirectFormat)
{
    // Load the document.
    SdXImpressDocument* pXImpressDocument = createDoc("table-shape.fodp");
    sd::ViewShell* pViewShell = pXImpressDocument->GetDocShell()->GetViewShell();
    SdPage* pActualPage = pViewShell->GetActualPage();
    SdrObject* pObject = pActualPage->GetObj(0);
    auto pTableObject = dynamic_cast<sdr::table::SdrTableObj*>(pObject);
    CPPUNIT_ASSERT(pTableObject);
    SdrView* pView = pViewShell->GetView();
    pView->MarkObj(pTableObject, pView->GetSdrPageView());

    // Set 12pt as the table-level font height on B1.
    pXImpressDocument->postKeyEvent(COKitKeyEventType::DOWN, 0, KEY_LEFT);
    pXImpressDocument->postKeyEvent(COKitKeyEventType::UP, 0, KEY_LEFT);
    const int nShiftRight = KEY_SHIFT + KEY_RIGHT;
    pXImpressDocument->postKeyEvent(COKitKeyEventType::DOWN, 0, nShiftRight);
    pXImpressDocument->postKeyEvent(COKitKeyEventType::UP, 0, nShiftRight);
    cpo::uno::Sequence<beans::PropertyValue> aArgs = comphelper::InitPropertySequence({
        { u"FontHeight.Height"_ustr, cpo::uno::Any(static_cast<float>(12)) },
    });
    dispatchCommand(mxComponent, u".uno:FontHeight"_ustr, aArgs);

    // Enter text edit on B1 and promote the "llo" run to 20pt.
    pTableObject->setActiveCell(sdr::table::CellPos(1, 0));
    pView->SdrBeginTextEdit(pTableObject);
    EditView& rEditView = pView->GetTextEditOutlinerView()->GetEditView();
    rEditView.SetSelection(ESelection(0, 2, 0, 5));
    CPPUNIT_ASSERT_EQUAL(u"llo"_ustr, rEditView.GetSelected());
    aArgs = comphelper::InitPropertySequence({
        { u"FontHeight.Height"_ustr, cpo::uno::Any(static_cast<float>(20)) },
    });
    dispatchCommand(mxComponent, u".uno:FontHeight"_ustr, aArgs);

    // Copy "hello", merge-paste at the start of the cell.
    rEditView.SetSelection(ESelection(0, 0, 0, 5));
    CPPUNIT_ASSERT_EQUAL(u"hello"_ustr, rEditView.GetSelected());
    aArgs = {};
    dispatchCommand(mxComponent, u".uno:Copy"_ustr, aArgs);
    rEditView.SetSelection(ESelection(0, 0, 0, 0));
    aArgs = comphelper::InitPropertySequence({
        { u"Merged"_ustr, cpo::uno::Any(true) },
    });
    dispatchCommand(mxComponent, u".uno:Paste"_ustr, aArgs);
    pView->SdrEndTextEdit();

    // The paragraph should have two portions: "hellohe" at 12pt and "llo" at
    // 20pt, so the user's direct 20pt override on "llo" is preserved.
    uno::Reference<table::XCellRange> xTable = pTableObject->getTable();
    uno::Reference<text::XTextRange> xCell(xTable->getCellByPosition(1, 0), uno::UNO_QUERY);
    uno::Reference<container::XEnumerationAccess> xText(xCell->getText(), uno::UNO_QUERY);
    uno::Reference<container::XEnumerationAccess> xParagraph(
        xText->createEnumeration()->nextElement(), uno::UNO_QUERY);
    uno::Reference<container::XEnumeration> xPortions(xParagraph->createEnumeration());
    uno::Reference<text::XTextRange> xPortion1(xPortions->nextElement(), uno::UNO_QUERY);
    CPPUNIT_ASSERT_EQUAL(u"hellohe"_ustr, xPortion1->getString());
    uno::Reference<beans::XPropertySet> xPropertySet1(xPortion1, uno::UNO_QUERY);
    int nHeight1 = xPropertySet1->getPropertyValue(u"CharHeight"_ustr).get<float>();
    CPPUNIT_ASSERT_EQUAL(12, nHeight1);
    uno::Reference<text::XTextRange> xPortion2(xPortions->nextElement(), uno::UNO_QUERY);
    CPPUNIT_ASSERT_EQUAL(u"llo"_ustr, xPortion2->getString());
    uno::Reference<beans::XPropertySet> xPropertySet2(xPortion2, uno::UNO_QUERY);
    int nHeight2 = xPropertySet2->getPropertyValue(u"CharHeight"_ustr).get<float>();
    // Without the accompanying fix in place, this test would have failed with:
    // - Expected: 20
    // - Actual  : 12
    // i.e. the direct formatting to have a larger font size for the "llo" of "hello" got lost.
    CPPUNIT_ASSERT_EQUAL(20, nHeight2);
}

CPPUNIT_TEST_FIXTURE(SdTiledRenderingTest, testMasterOutlineStyleNumbersTheSlideText)
{
    // Given a slide with two levels of outline text that is being edited:
    loadFromURL(u"private:factory/simpress"_ustr);
    auto pXImpressDocument = dynamic_cast<SdXImpressDocument*>(mxComponent.get());
    CPPUNIT_ASSERT(pXImpressDocument);
    pXImpressDocument->initializeForTiledRendering({});
    sd::ViewShell* pViewShell = pXImpressDocument->GetDocShell()->GetViewShell();
    SdPage* pPage = pViewShell->GetActualPage();
    pPage->SetAutoLayout(AUTOLAYOUT_TITLE_CONTENT, true);
    SdrObject* pOutline = pPage->GetObj(1);
    CPPUNIT_ASSERT(pOutline);
    SdrView* pView = pViewShell->GetView();
    pView->MarkObj(pOutline, pView->GetSdrPageView());
    auto typeKey = [pXImpressDocument](int nChar, int nKey) {
        pXImpressDocument->postKeyEvent(COKitKeyEventType::DOWN, nChar, nKey);
        pXImpressDocument->postKeyEvent(COKitKeyEventType::UP, nChar, nKey);
        Scheduler::ProcessEventsToIdle();
    };
    typeKey('a', 0);
    typeKey(0, KEY_RETURN);
    typeKey(0, KEY_TAB);
    typeKey('b', 0);
    CPPUNIT_ASSERT(pView->IsTextEdit());
    SdTestViewCallback aView;
    Scheduler::ProcessEventsToIdle();
    aView.m_aInvalidations.clear();

    // When the first two levels of the outline style of the master get numbers:
    auto xStyles = mxComponent.queryThrow<style::XStyleFamiliesSupplier>()
                       ->getStyleFamilies()
                       ->getByName(u"Default"_ustr)
                       .queryThrow<container::XNameAccess>();
    auto xOutline1 = xStyles->getByName(u"outline1"_ustr).queryThrow<beans::XPropertySet>();
    auto xRules = xOutline1->getPropertyValue(u"NumberingRules"_ustr)
                      .queryThrow<container::XIndexReplace>();
    for (sal_Int16 nLevel = 0; nLevel < 2; ++nLevel)
    {
        comphelper::SequenceAsHashMap aLevel(xRules->getByIndex(nLevel));
        aLevel[u"NumberingType"_ustr] <<= style::NumberingType::ARABIC;
        aLevel[u"ParentNumbering"_ustr] <<= sal_Int16(nLevel + 1);
        xRules->replaceByIndex(nLevel, uno::Any(aLevel.getAsConstPropertyValueList()));
    }
    xOutline1->setPropertyValue(u"NumberingRules"_ustr, uno::Any(xRules));
    Scheduler::ProcessEventsToIdle();

    // Then the view is asked to repaint the whole text:
    tools::Rectangle aTextArea
        = o3tl::convert(pOutline->GetSnapRect(), o3tl::Length::mm100, o3tl::Length::twip);
    aTextArea.shrink(15); // rounding tolerance
    CPPUNIT_ASSERT(std::ranges::any_of(aView.m_aInvalidations, [&aTextArea](const auto& rArea) {
        return rArea.Contains(aTextArea);
    }));

    // And the repainted text has the numbers of both levels:
    ScopedVclPtrInstance<VirtualDevice> pDevice(DeviceFormat::WITHOUT_ALPHA);
    pDevice->SetOutputSizePixel(Size(256, 256));
    const Size aSlide = pXImpressDocument->getDocumentSize();
    pXImpressDocument->paintTile(*pDevice, 256, 256, 0, 0, aSlide.Width(), aSlide.Height());
    const EditEngine& rEditEngine = pView->GetTextEditOutlinerView()->GetOutliner().GetEditEngine();
    CPPUNIT_ASSERT_EQUAL(u"1"_ustr, rEditEngine.GetBulletText(0));
    CPPUNIT_ASSERT_EQUAL(u"1.1"_ustr, rEditEngine.GetBulletText(1));
}
}

CPPUNIT_PLUGIN_IMPLEMENT();

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
