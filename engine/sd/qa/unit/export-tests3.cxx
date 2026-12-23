/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4 -*- */
/*
 * This file is part of the Collabora Office project.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

#include <sal/config.h>

#include <vector>

#include "sdmodeltestbase.hxx"
#include <sdpage.hxx>
#include <sdtiledrenderingtest.hxx>

#include <comphelper/scopeguard.hxx>
#include <comphelper/sequenceashashmap.hxx>
#include <comphelper/sequence.hxx>
#include <editeng/editobj.hxx>
#include <editeng/outlobj.hxx>
#include <editeng/colritem.hxx>
#include <editeng/eeitem.hxx>
#include <osl/process.h>
#include <unotools/saveopt.hxx>

#include <svx/svdotext.hxx>
#include <svx/svdograf.hxx>
#include <svx/svdogrp.hxx>
#include <svx/svdomedia.hxx>
#include <rtl/ustring.hxx>

#include <com/sun/star/presentation/AnimationEffect.hpp>
#include <com/sun/star/drawing/BitmapMode.hpp>
#include <com/sun/star/drawing/FillStyle.hpp>
#include <com/sun/star/drawing/TextVerticalAdjust.hpp>
#include <com/sun/star/drawing/XDrawPage.hpp>
#include <com/sun/star/drawing/XDrawPagesSupplier.hpp>
#include <com/sun/star/drawing/XMasterPagesSupplier.hpp>
#include <com/sun/star/drawing/EnhancedCustomShapeAdjustmentValue.hpp>
#include <com/sun/star/beans/XPropertySet.hpp>
#include <com/sun/star/awt/XBitmap.hpp>
#include <com/sun/star/graphic/XGraphic.hpp>
#include <com/sun/star/graphic/GraphicType.hpp>
#include <com/sun/star/style/XStyleFamiliesSupplier.hpp>
#include <com/sun/star/table/BorderLine2.hpp>
#include <com/sun/star/text/WritingMode2.hpp>
#include <com/sun/star/text/XTextColumns.hpp>
#include <com/sun/star/style/NumberingType.hpp>
#include <com/sun/star/drawing/XShapes.hpp>
#include <com/sun/star/text/XTextRange.hpp>
#include <xmloff/autolayout.hxx>

#include <svx/svdotable.hxx>
#include <vcl/filter/PDFiumLibrary.hxx>

using namespace css;
using namespace css::animations;
using namespace ::cpo;

class SdExportTest3 : public SdModelTestBase
{
public:
    SdExportTest3()
        : SdModelTestBase(u"/sd/qa/unit/data/"_ustr)
    {
    }
};

CPPUNIT_TEST_FIXTURE(SdExportTest3, testEmbeddedText)
{
    createSdDrawDoc("objectwithtext.fodg");
    saveAndReload(TestFilter::ODG);

    uno::Reference<drawing::XDrawPage> xPage = getPage(0);
    uno::Reference<beans::XPropertySet> xShape(xPage->getShapeByIndex(0));
    uno::Reference<text::XText> xText(xShape, uno::UNO_QUERY);
    CPPUNIT_ASSERT(xText.is());

    uno::Reference<container::XEnumerationAccess> xEA(xShape, uno::UNO_QUERY);
    CPPUNIT_ASSERT(xEA->hasElements());
    uno::Reference<container::XEnumeration> xEnum(xEA->createEnumeration());
    uno::Reference<text::XTextContent> xTC;
    xEnum->nextElement() >>= xTC;
    CPPUNIT_ASSERT(xTC.is());

    uno::Reference<container::XEnumerationAccess> xParaEA(xTC, uno::UNO_QUERY);
    uno::Reference<container::XEnumeration> xParaEnum(xParaEA->createEnumeration());
    uno::Reference<beans::XPropertySet> xPortion(xParaEnum->nextElement(), uno::UNO_QUERY);
    CPPUNIT_ASSERT(xPortion.is());
    uno::Reference<text::XTextRange> xRange(xPortion, uno::UNO_QUERY);
    OUString type;
    xPortion->getPropertyValue(u"TextPortionType"_ustr) >>= type;
    CPPUNIT_ASSERT_EQUAL(u"Text"_ustr, type);
    CPPUNIT_ASSERT_EQUAL(u"foobar"_ustr, xRange->getString()); //tdf#112547
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTransparenText)
{
    createSdDrawDoc("transparent-text.fodg");
    saveAndReload(TestFilter::ODG);

    uno::Reference<drawing::XDrawPage> xPage = getPage(0);
    uno::Reference<beans::XPropertySet> xShape(xPage->getShapeByIndex(0));
    sal_Int16 nCharTransparence = 0;
    xShape->getPropertyValue(u"CharTransparence"_ustr) >>= nCharTransparence;

    // Without the accompanying fix in place, this test would have failed with:
    // - Expected: 75
    // - Actual  : 0
    // i.e. the 75% transparent text was turned into a "not transparent at all" text.
    CPPUNIT_ASSERT_EQUAL(static_cast<sal_Int16>(75), nCharTransparence);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testDefaultSubscripts)
{
    createSdDrawDoc("tdf80194_defaultSubscripts.fodg");
    saveAndReload(TestFilter::ODG);

    uno::Reference<drawing::XDrawPage> xPage = getPage(0);
    uno::Reference<drawing::XShape> xShape(xPage->getShapeByIndex(1));
    // Default subscripts were too large, enlarging the gap between the next line.
    // The exact size isn't important. Was 18975, now 16604.
    CPPUNIT_ASSERT(17000 > xShape->getSize().Height);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf98477)
{
    createSdImpressDoc("pptx/tdf98477grow.pptx");
    save(TestFilter::ODP);

    xmlDocUniquePtr pXmlDoc = parseExport(u"content.xml"_ustr);
    assertXPath(pXmlDoc, "//anim:animateTransform", "by", u"0.5,0.5");
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testAuthorField)
{
    createSdImpressDoc("odp/author_fixed.odp");

    saveAndReload(TestFilter::ODP);

    uno::Reference<text::XTextField> xField = getTextFieldFromPage(0, 0, 0, 0);
    CPPUNIT_ASSERT_MESSAGE("Where is the text field?", xField.is());

    uno::Reference<beans::XPropertySet> xPropSet(xField, uno::UNO_QUERY_THROW);
    bool bFixed = false;
    xPropSet->getPropertyValue(u"IsFixed"_ustr) >>= bFixed;
    CPPUNIT_ASSERT_MESSAGE("Author field is not fixed", bFixed);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf50499)
{
    createSdImpressDoc("pptx/tdf50499.pptx");

    save(TestFilter::ODP);

    xmlDocUniquePtr pXmlDoc = parseExport(u"content.xml"_ustr);
    assertXPath(pXmlDoc, "//anim:animate[1]", "from", u"(-width/2)");
    assertXPath(pXmlDoc, "//anim:animate[1]", "to", u"(x)");
    assertXPath(pXmlDoc, "//anim:animate[3]", "by", u"(height/3+width*0.1)");
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf100926)
{
    createSdImpressDoc("pptx/tdf100926_ODP.pptx");

    saveAndReload(TestFilter::ODP);

    const SdrPage* pPage = GetPage(1);
    CPPUNIT_ASSERT(pPage != nullptr);

    sdr::table::SdrTableObj* pTableObj = dynamic_cast<sdr::table::SdrTableObj*>(pPage->GetObj(0));
    CPPUNIT_ASSERT(pTableObj != nullptr);
    uno::Reference<table::XCellRange> xTable(pTableObj->getTable(), uno::UNO_QUERY_THROW);

    sal_Int32 nRotation = 0;
    uno::Reference<beans::XPropertySet> xCell(xTable->getCellByPosition(0, 0),
                                              uno::UNO_QUERY_THROW);
    xCell->getPropertyValue(u"RotateAngle"_ustr) >>= nRotation;
    CPPUNIT_ASSERT_EQUAL(sal_Int32(27000), nRotation);

    xCell.set(xTable->getCellByPosition(1, 0), uno::UNO_QUERY_THROW);
    xCell->getPropertyValue(u"RotateAngle"_ustr) >>= nRotation;
    CPPUNIT_ASSERT_EQUAL(sal_Int32(9000), nRotation);

    xCell.set(xTable->getCellByPosition(2, 0), uno::UNO_QUERY_THROW);
    xCell->getPropertyValue(u"RotateAngle"_ustr) >>= nRotation;
    CPPUNIT_ASSERT_EQUAL(sal_Int32(0), nRotation);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testPageWithTransparentBackground)
{
    createSdImpressDoc("odp/page_transparent_background.odp");

    saveAndReload(TestFilter::ODP);
    uno::Reference<drawing::XDrawPagesSupplier> xDoc(mxComponent, uno::UNO_QUERY_THROW);
    CPPUNIT_ASSERT_EQUAL_MESSAGE("There should be exactly one page", static_cast<sal_Int32>(1),
                                 xDoc->getDrawPages()->getCount());

    uno::Reference<drawing::XDrawPage> xPage(getPage(0));

    uno::Reference<beans::XPropertySet> xPropSet(xPage, uno::UNO_QUERY);
    cpo::uno::Any aAny = xPropSet->getPropertyValue(u"Background"_ustr);
    CPPUNIT_ASSERT_MESSAGE("Slide background is missing", aAny.hasValue());

    uno::Reference<beans::XPropertySet> aXBackgroundPropSet;
    aAny >>= aXBackgroundPropSet;
    sal_Int32 nTransparence;
    aAny = aXBackgroundPropSet->getPropertyValue(u"FillTransparence"_ustr);
    aAny >>= nTransparence;
    CPPUNIT_ASSERT_EQUAL_MESSAGE("Slide background transparency is wrong", sal_Int32(42),
                                 nTransparence);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTextRotation)
{
    // Save behavior depends on whether ODF strict or extended is used.
    comphelper::ScopeGuard g([]() { SetODFDefaultVersion(SvtSaveOptions::ODFVER_LATEST); });

    // The contained shape has a text rotation vert="vert" which corresponds to
    // loext:writing-mode="tb-rl90" in the graphic-properties of the style of the shape in ODF 1.3
    // extended.
    // Save to ODF 1.3 extended. Adapt 3 (=ODFVER_LATEST) to a to be ODFVER_013_EXTENDED when
    // attribute value "tb-rl90" is included in ODF strict.
    {
        createSdImpressDoc("pptx/shape-text-rotate.pptx");
        saveAndReload(TestFilter::ODP);

        uno::Reference<drawing::XDrawPage> xPage(getPage(0));
        uno::Reference<beans::XPropertySet> xPropSet(getShape(0, xPage));
        CPPUNIT_ASSERT(xPropSet.is());

        auto aWritingMode = xPropSet->getPropertyValue(u"WritingMode"_ustr).get<sal_Int16>();
        CPPUNIT_ASSERT_EQUAL(sal_Int16(text::WritingMode2::TB_RL90), aWritingMode);
    }
    // In ODF 1.3 strict the workaround to use the TextRotateAngle is used instead.
    {
        SetODFDefaultVersion(SvtSaveOptions::ODFDefaultVersion::ODFVER_013);

        createSdImpressDoc("pptx/shape-text-rotate.pptx");
        saveAndReload(TestFilter::ODP);

        uno::Reference<drawing::XDrawPage> xPage(getPage(0));
        uno::Reference<beans::XPropertySet> xPropSet(getShape(0, xPage));

        CPPUNIT_ASSERT(xPropSet.is());
        auto aGeomPropSeq = xPropSet->getPropertyValue(u"CustomShapeGeometry"_ustr)
                                .get<cpo::uno::Sequence<beans::PropertyValue>>();
        comphelper::SequenceAsHashMap aCustomShapeGeometry(aGeomPropSeq);

        auto it = aCustomShapeGeometry.find(u"TextRotateAngle"_ustr);
        CPPUNIT_ASSERT(it != aCustomShapeGeometry.end());

        CPPUNIT_ASSERT_EQUAL(double(-90),
                             aCustomShapeGeometry[u"TextRotateAngle"_ustr].get<double>());
    }
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testAnimationColorStringRoundTripPPT)
{
    // The color #333399 that the Color Over by Word effect sets the words and their fill to is the
    // same after a PPT round trip. The PPTX export writes the same string, and its test checks the
    // string itself.
    createSdImpressDoc("odp/animation-fractional-times.fodp");
    saveAndReload(TestFilter::PPT);
    save(TestFilter::ODP);
    xmlDocUniquePtr pXmlDoc = parseExport(u"content.xml"_ustr);
    for (std::string_view aAttributeName : { "color", "fill-color" })
        // Without the fix in place, this was #333300, and #993300 with only the export fixed.
        assertXPath(pXmlDoc,
                    OString::Concat("//anim:set[@smil:attributeName='") + aAttributeName + "']",
                    "to", u"#333399");
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testAnimationFractionalTimesPPT)
{
    createSdImpressDoc("odp/animation-fractional-times.fodp");
    saveAndReload(TestFilter::PPT);
    save(TestFilter::ODP);
    xmlDocUniquePtr pXmlDoc = parseExport(u"content.xml"_ustr);
    // Without the fix in place, this was 1s
    assertXPath(pXmlDoc, "//anim:animate", "dur", u"1.001s");
    // Without the fix in place, this was 1.002s
    assertXPath(pXmlDoc, "//anim:par[anim:animate]", "begin", u"1.003s");
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf115394PPT)
{
    createSdImpressDoc("ppt/tdf115394.ppt");

    // Export the document and import again for a check
    saveAndReload(TestFilter::PPT);

    double fTransitionDuration;

    // Fast
    SdXImpressDocument* pXImpressDocument = dynamic_cast<SdXImpressDocument*>(mxComponent.get());
    CPPUNIT_ASSERT(pXImpressDocument);
    SdDrawDocument* pDoc = pXImpressDocument->GetDoc();
    SdPage* pPage1 = pDoc->GetSdPage(0, PageKind::Standard);
    fTransitionDuration = pPage1->getTransitionDuration();
    CPPUNIT_ASSERT_EQUAL(0.5, fTransitionDuration);

    // Medium
    SdPage* pPage2 = pDoc->GetSdPage(1, PageKind::Standard);
    fTransitionDuration = pPage2->getTransitionDuration();
    CPPUNIT_ASSERT_EQUAL(0.75, fTransitionDuration);

    // Slow
    SdPage* pPage3 = pDoc->GetSdPage(2, PageKind::Standard);
    fTransitionDuration = pPage3->getTransitionDuration();
    CPPUNIT_ASSERT_EQUAL(1.0, fTransitionDuration);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testBulletsAsImageImpress8)
{
    createSdImpressDoc("odp/BulletsAsImage.odp");
    saveAndReload(TestFilter::ODP);

    uno::Reference<beans::XPropertySet> xShape(getShapeFromPage(0, 0));
    uno::Reference<text::XTextRange> const xParagraph(getParagraphFromShape(0, xShape));
    uno::Reference<beans::XPropertySet> xPropSet(xParagraph, uno::UNO_QUERY_THROW);

    uno::Reference<container::XIndexAccess> xLevels(
        xPropSet->getPropertyValue(u"NumberingRules"_ustr), uno::UNO_QUERY_THROW);
    cpo::uno::Sequence<beans::PropertyValue> aProperties;
    xLevels->getByIndex(0) >>= aProperties; // 1st level

    uno::Reference<awt::XBitmap> xBitmap;
    awt::Size aSize;
    sal_Int16 nNumberingType = -1;

    for (beans::PropertyValue const& rProperty : aProperties)
    {
        if (rProperty.Name == "NumberingType")
        {
            nNumberingType = rProperty.Value.get<sal_Int16>();
        }
        else if (rProperty.Name == "GraphicBitmap")
        {
            xBitmap = rProperty.Value.get<uno::Reference<awt::XBitmap>>();
        }
        else if (rProperty.Name == "GraphicSize")
        {
            aSize = rProperty.Value.get<awt::Size>();
        }
    }

    CPPUNIT_ASSERT_EQUAL(style::NumberingType::BITMAP, nNumberingType);

    // Graphic Bitmap
    CPPUNIT_ASSERT_MESSAGE("No bitmap for the bullets", xBitmap.is());
    Graphic aGraphic(uno::Reference<graphic::XGraphic>(xBitmap, uno::UNO_QUERY));
    CPPUNIT_ASSERT_EQUAL(GraphicType::Bitmap, aGraphic.GetType());
    CPPUNIT_ASSERT(aGraphic.GetSizeBytes() > o3tl::make_unsigned(0));

    CPPUNIT_ASSERT_EQUAL(tools::Long(16), aGraphic.GetSizePixel().Width());
    CPPUNIT_ASSERT_EQUAL(tools::Long(16), aGraphic.GetSizePixel().Height());

    // Graphic Size
    CPPUNIT_ASSERT_EQUAL(sal_Int32(500), aSize.Width);
    CPPUNIT_ASSERT_EQUAL(sal_Int32(500), aSize.Height);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testBulletsAsImageImpressOfficeOpenXml)
{
    createSdImpressDoc("odp/BulletsAsImage.odp");
    saveAndReload(TestFilter::PPTX);

    uno::Reference<beans::XPropertySet> xShape(getShapeFromPage(0, 0));
    uno::Reference<text::XTextRange> const xParagraph(getParagraphFromShape(0, xShape));
    uno::Reference<beans::XPropertySet> xPropSet(xParagraph, uno::UNO_QUERY_THROW);

    uno::Reference<container::XIndexAccess> xLevels(
        xPropSet->getPropertyValue(u"NumberingRules"_ustr), uno::UNO_QUERY_THROW);
    cpo::uno::Sequence<beans::PropertyValue> aProperties;
    xLevels->getByIndex(0) >>= aProperties; // 1st level

    uno::Reference<awt::XBitmap> xBitmap;
    awt::Size aSize;
    sal_Int16 nNumberingType = -1;

    for (beans::PropertyValue const& rProperty : aProperties)
    {
        if (rProperty.Name == "NumberingType")
        {
            nNumberingType = rProperty.Value.get<sal_Int16>();
        }
        else if (rProperty.Name == "GraphicBitmap")
        {
            xBitmap = rProperty.Value.get<uno::Reference<awt::XBitmap>>();
        }
        else if (rProperty.Name == "GraphicSize")
        {
            aSize = rProperty.Value.get<awt::Size>();
        }
    }

    CPPUNIT_ASSERT_EQUAL(style::NumberingType::BITMAP, nNumberingType);

    // Graphic Bitmap
    CPPUNIT_ASSERT_MESSAGE("No bitmap for the bullets", xBitmap.is());
    Graphic aGraphic(uno::Reference<graphic::XGraphic>(xBitmap, uno::UNO_QUERY));
    CPPUNIT_ASSERT_EQUAL(GraphicType::Bitmap, aGraphic.GetType());
    CPPUNIT_ASSERT(aGraphic.GetSizeBytes() > o3tl::make_unsigned(0));

    // FIXME: what happened here
    CPPUNIT_ASSERT_EQUAL(tools::Long(64), aGraphic.GetSizePixel().Width());
    CPPUNIT_ASSERT_EQUAL(tools::Long(64), aGraphic.GetSizePixel().Height());

    // Graphic Size
    // FIXME: totally wrong
    CPPUNIT_ASSERT_EQUAL(sal_Int32(790), aSize.Width);
    CPPUNIT_ASSERT_EQUAL(sal_Int32(790), aSize.Height);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testParagraphSpacingStaysPutMsPowerpoint97)
{
    createSdImpressDoc("pptx/paragraph-spacing.pptx");
    saveAndReload(TestFilter::PPT);

    uno::Reference<beans::XPropertySet> xShape(getShapeFromPage(0, 0));
    uno::Reference<beans::XPropertySet> xFirst(getParagraphFromShape(0, xShape), uno::UNO_QUERY_THROW);
    uno::Reference<beans::XPropertySet> xSecond(getParagraphFromShape(1, xShape), uno::UNO_QUERY_THROW);

    // A paragraph with no spacing above or below keeps none. Without the fix each save added
    // one of the units the format measures a spacing in, so the spacing grew every time.
    CPPUNIT_ASSERT_EQUAL(sal_Int32(0), xFirst->getPropertyValue(u"ParaTopMargin"_ustr).get<sal_Int32>());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(0), xFirst->getPropertyValue(u"ParaBottomMargin"_ustr).get<sal_Int32>());

    // Five points above and below, which is 176 hundredths of a millimetre.
    CPPUNIT_ASSERT_EQUAL(sal_Int32(176), xSecond->getPropertyValue(u"ParaTopMargin"_ustr).get<sal_Int32>());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(176), xSecond->getPropertyValue(u"ParaBottomMargin"_ustr).get<sal_Int32>());

    // Saving the same document again leaves both of them where they are.
    saveAndReload(TestFilter::PPT);
    uno::Reference<beans::XPropertySet> xShapeAgain(getShapeFromPage(0, 0));
    uno::Reference<beans::XPropertySet> xFirstAgain(getParagraphFromShape(0, xShapeAgain),
                                                    uno::UNO_QUERY_THROW);
    uno::Reference<beans::XPropertySet> xSecondAgain(getParagraphFromShape(1, xShapeAgain),
                                                     uno::UNO_QUERY_THROW);
    CPPUNIT_ASSERT_EQUAL(sal_Int32(0), xFirstAgain->getPropertyValue(u"ParaTopMargin"_ustr).get<sal_Int32>());
    CPPUNIT_ASSERT_EQUAL(sal_Int32(176), xSecondAgain->getPropertyValue(u"ParaTopMargin"_ustr).get<sal_Int32>());
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testBulletsAsImageMsPowerpoint97)
{
    createSdImpressDoc("odp/BulletsAsImage.odp");
    saveAndReload(TestFilter::PPT);

    uno::Reference<beans::XPropertySet> xShape(getShapeFromPage(0, 0));
    uno::Reference<text::XTextRange> const xParagraph(getParagraphFromShape(0, xShape));
    uno::Reference<beans::XPropertySet> xPropSet(xParagraph, uno::UNO_QUERY_THROW);

    uno::Reference<container::XIndexAccess> xLevels(
        xPropSet->getPropertyValue(u"NumberingRules"_ustr), uno::UNO_QUERY_THROW);
    cpo::uno::Sequence<beans::PropertyValue> aProperties;
    xLevels->getByIndex(0) >>= aProperties; // 1st level

    uno::Reference<awt::XBitmap> xBitmap;
    awt::Size aSize;
    sal_Int16 nNumberingType = -1;

    for (beans::PropertyValue const& rProperty : aProperties)
    {
        if (rProperty.Name == "NumberingType")
        {
            nNumberingType = rProperty.Value.get<sal_Int16>();
        }
        else if (rProperty.Name == "GraphicBitmap")
        {
            xBitmap = rProperty.Value.get<uno::Reference<awt::XBitmap>>();
        }
        else if (rProperty.Name == "GraphicSize")
        {
            aSize = rProperty.Value.get<awt::Size>();
        }
    }

    CPPUNIT_ASSERT_EQUAL(style::NumberingType::BITMAP, nNumberingType);

    // Graphic Bitmap
    CPPUNIT_ASSERT_MESSAGE("No bitmap for the bullets", xBitmap.is());
    Graphic aGraphic(uno::Reference<graphic::XGraphic>(xBitmap, uno::UNO_QUERY));
    CPPUNIT_ASSERT_EQUAL(GraphicType::Bitmap, aGraphic.GetType());
    CPPUNIT_ASSERT(aGraphic.GetSizeBytes() > o3tl::make_unsigned(0));

    CPPUNIT_ASSERT_EQUAL(tools::Long(16), aGraphic.GetSizePixel().Width());
    CPPUNIT_ASSERT_EQUAL(tools::Long(16), aGraphic.GetSizePixel().Height());

    // Graphic Size
    // seems like a conversion error
    CPPUNIT_ASSERT_EQUAL(sal_Int32(504), aSize.Width);
    CPPUNIT_ASSERT_EQUAL(sal_Int32(504), aSize.Height);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf113822)
{
    createSdImpressDoc("pptx/tdf113822underline.pptx");

    // Was unable to export iterate container (tdf#99213).
    saveAndReload(TestFilter::PPTX);
    // Was unable to import iterate container (tdf#113822).
    save(TestFilter::ODP);

    xmlDocUniquePtr pXmlDoc = parseExport(u"content.xml"_ustr);

    // IterateContainer was created as ParallelTimeContainer before, so
    // the iterate type is not set too.
    assertXPath(pXmlDoc, "//anim:iterate", "iterate-type", u"by-letter");
    // The target of the child animation nodes need to be in the iterate container.
    assertXPath(pXmlDoc, "//anim:iterate", "targetElement", u"id1");
    assertXPath(pXmlDoc, "//anim:iterate/anim:set", "attributeName", u"text-underline");
    assertXPath(pXmlDoc, "//anim:iterate/anim:set", "to", u"solid");
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf113818)
{
    createSdImpressDoc("pptx/tdf113818-swivel.pptx");
    saveAndReload(TestFilter::PPT);
    saveAndReload(TestFilter::PPTX);
    save(TestFilter::ODP);

    xmlDocUniquePtr pXmlDoc = parseExport(u"content.xml"_ustr);
    assertXPath(pXmlDoc, "//anim:animate[1]", "formula", u"width*sin(2.5*pi*$)");
    assertXPath(pXmlDoc, "//anim:animate[1]", "values", u"0;1");
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testAnimationFromMsPowerpoint97IsSaved)
{
    // The slides of this document animate their shapes, and the older binary format keeps an
    // animation in a record of its own on each shape.
    createSdImpressDoc("tdf124708.ppt");

    uno::Reference<beans::XPropertySet> xShape(getShapeFromPage(0, 1));
    CPPUNIT_ASSERT(xShape->getPropertyValue(u"Effect"_ustr).get<presentation::AnimationEffect>()
                   != presentation::AnimationEffect_NONE);

    // Saving states the animations, with no idle moment in between. Without the fix they were
    // held for a timer that a document read and saved in one go never reaches, so the save
    // stated none of them and the animations were gone for good.
    save(TestFilter::PPTX);
    xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slides/slide2.xml"_ustr);
    assertXPath(pXmlDoc, "/p:sld/p:timing", 1);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf119629)
{
    createSdImpressDoc("ppt/tdf119629.ppt");
    saveAndReload(TestFilter::PPT);
    save(TestFilter::ODP);

    xmlDocUniquePtr pXmlDoc = parseExport(u"content.xml"_ustr);

    // MSO's effect node type Click parallel node, with group node, after group node
    // were missing.
    assertXPath(pXmlDoc,
                "//draw:page"
                "/anim:par[@presentation:node-type='timing-root']"
                "/anim:seq[@presentation:node-type='main-sequence']"
                "/anim:par[@presentation:node-type='on-click']"
                "/anim:par[@presentation:node-type='with-previous']"
                "/anim:par[@presentation:node-type='on-click']"
                "/anim:animate[@anim:formula='width*sin(2.5*pi*$)']",
                1);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf141269)
{
    createSdImpressDoc("odp/tdf141269.odp");
    saveAndReload(TestFilter::PPT);

    uno::Reference<beans::XPropertySet> xShape(getShapeFromPage(0, 0), uno::UNO_SET_THROW);
    CPPUNIT_ASSERT(xShape.is());

    uno::Reference<graphic::XGraphic> xGraphic;
    xShape->getPropertyValue(u"Graphic"_ustr) >>= xGraphic;
    CPPUNIT_ASSERT(xGraphic.is());

    Graphic aGraphic(xGraphic);
    Bitmap aBitmap(aGraphic.GetBitmap());
    CPPUNIT_ASSERT_EQUAL(tools::Long(1920), aBitmap.GetSizePixel().Width());
    CPPUNIT_ASSERT_EQUAL(tools::Long(1080), aBitmap.GetSizePixel().Height());

    // Without the fix in place, this test would have failed with
    // - Expected: 240
    // - Actual  : 15
    CPPUNIT_ASSERT_EQUAL(static_cast<sal_uInt8>(0x0f), aBitmap.GetPixelColor(960, 540).GetAlpha());
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf123557)
{
    createSdImpressDoc("pptx/trigger.pptx");
    saveAndReload(TestFilter::PPTX);
    save(TestFilter::ODP);
    xmlDocUniquePtr pXmlDoc = parseExport(u"content.xml"_ustr);

    // Contains 2 interactive sequences and 3 triggered effects.
    assertXPath(pXmlDoc, "//draw:page", 1);
    assertXPath(pXmlDoc, "//draw:page/anim:par", 1);
    assertXPath(pXmlDoc,
                "//draw:page"
                "/anim:par[@presentation:node-type='timing-root']"
                "/anim:seq[@presentation:node-type='interactive-sequence']",
                2);
    assertXPath(pXmlDoc,
                "//draw:page"
                "/anim:par[@presentation:node-type='timing-root']"
                "/anim:seq[@presentation:node-type='interactive-sequence']"
                "/anim:par[@smil:begin]",
                3);
}

CPPUNIT_TEST_FIXTURE(SdExportTest3, testTdf126761)
{
    createSdImpressDoc("ppt/tdf126761.ppt");
    saveAndReload(TestFilter::ODP);
    uno::Reference<beans::XPropertySet> xShape(getShapeFromPage(0, 0));

    // Get first paragraph of the text
    uno::Reference<text::XTextRange> const xParagraph(getParagraphFromShape(0, xShape));

    // Get first run of the paragraph
    uno::Reference<text::XTextRange> xRun(getRunFromParagraph(0, xParagraph));
    uno::Reference<beans::XPropertySet> xPropSet(xRun, uno::UNO_QUERY_THROW);

    // Check character underline, to make sure it has been set correctly
    sal_uInt32 nCharUnderline;
    xPropSet->getPropertyValue(u"CharUnderline"_ustr) >>= nCharUnderline;
    CPPUNIT_ASSERT_EQUAL(sal_uInt32(1), nCharUnderline);
}

namespace
{
/// Where the extension of the second outline level sits in the markup of a master slide.
constexpr OString aSecondLevelExtensionPath
    = "/p:sldMaster/p:txStyles/p:bodyStyle/a:lvl2pPr/a:extLst/a:ext/coextml:displayLevels"_ostr;

/// Where the extension of the second paragraph of a slide sits in the markup.
constexpr OString aParagraphExtensionPath
    = "//p:txBody/a:p[2]/a:pPr/a:extLst/a:ext/coextml:displayLevels"_ostr;

/// Where the extension of the first paragraph of a slide would sit in the markup.
constexpr OString aFirstParagraphExtensionPath
    = "//p:txBody/a:p[1]/a:pPr/a:extLst/a:ext/coextml:displayLevels"_ostr;

/// Where the extension of the second level sits in the list style of a placeholder.
constexpr OString aListStyleExtensionPath
    = "//a:lstStyle/a:lvl2pPr/a:extLst/a:ext/coextml:displayLevels"_ostr;

/// Gives the second outline level of the default master the bullet nNumberingType, and makes
/// the level show nShowLevels numbers.
void setSecondOutlineLevelNumbering(const uno::Reference<lang::XComponent>& xComponent,
                                    sal_Int16 nShowLevels,
                                    sal_Int16 nNumberingType = style::NumberingType::ARABIC)
{
    uno::Reference<container::XNameAccess> xStyles(
        xComponent.queryThrow<style::XStyleFamiliesSupplier>()->getStyleFamilies()->getByName(
            u"Default"_ustr),
        uno::UNO_QUERY_THROW);
    uno::Reference<beans::XPropertySet> xOutline1(xStyles->getByName(u"outline1"_ustr),
                                                  uno::UNO_QUERY_THROW);
    uno::Reference<container::XIndexReplace> xRules(
        xOutline1->getPropertyValue(u"NumberingRules"_ustr), uno::UNO_QUERY_THROW);
    uno::Sequence<beans::PropertyValue> aLevel;
    xRules->getByIndex(1) >>= aLevel;
    for (auto& rProp : asNonConstRange(aLevel))
    {
        if (rProp.Name == "NumberingType")
            rProp.Value <<= nNumberingType;
        else if (rProp.Name == "ParentNumbering")
            rProp.Value <<= nShowLevels;
    }
    xRules->replaceByIndex(1, uno::Any(aLevel));
    xOutline1->setPropertyValue(u"NumberingRules"_ustr, uno::Any(xRules));
}

/// Returns how many numbers the second outline level of the default master shows.
sal_Int16 getSecondOutlineLevelNumbering(const uno::Reference<lang::XComponent>& xComponent)
{
    uno::Reference<container::XNameAccess> xStyles(
        xComponent.queryThrow<style::XStyleFamiliesSupplier>()->getStyleFamilies()->getByName(
            u"Default"_ustr),
        uno::UNO_QUERY_THROW);
    uno::Reference<beans::XPropertySet> xOutline1(xStyles->getByName(u"outline1"_ustr),
                                                  uno::UNO_QUERY_THROW);
    uno::Reference<container::XIndexAccess> xRules(
        xOutline1->getPropertyValue(u"NumberingRules"_ustr), uno::UNO_QUERY_THROW);
    comphelper::SequenceAsHashMap aLevel(xRules->getByIndex(1));
    return aLevel.getUnpackedValueOrDefault(u"ParentNumbering"_ustr, sal_Int16(0));
}

/// Returns the paragraph nParagraph of the first shape of the first slide that holds two.
uno::Reference<beans::XPropertySet>
getParagraph(const uno::Reference<lang::XComponent>& xComponent, sal_Int32 nParagraph)
{
    uno::Reference<drawing::XShapes> xShapes(
        xComponent.queryThrow<drawing::XDrawPagesSupplier>()->getDrawPages()->getDrawPageByIndex(
            0),
        uno::UNO_QUERY_THROW);
    for (sal_Int32 nShape = 0; nShape < xShapes->getCount(); ++nShape)
    {
        uno::Reference<container::XEnumerationAccess> xText(xShapes->getByIndex(nShape),
                                                            uno::UNO_QUERY);
        if (!xText.is())
            continue;
        std::vector<uno::Reference<beans::XPropertySet>> aParagraphs;
        uno::Reference<container::XEnumeration> xEnumeration(xText->createEnumeration());
        while (xEnumeration->hasMoreElements())
            aParagraphs.emplace_back(xEnumeration->nextElement(), uno::UNO_QUERY_THROW);
        if (aParagraphs.size() > 1)
            return aParagraphs.at(nParagraph);
    }
    CPPUNIT_FAIL("the first slide holds no shape with two paragraphs");
}

/// Puts two paragraphs in the outline placeholder of the first slide and returns the second
/// one, which stands at the second outline level.
uno::Reference<beans::XPropertySet>
addSecondLevelParagraph(const uno::Reference<lang::XComponent>& xComponent)
{
    uno::Reference<drawing::XDrawPage> xPage
        = xComponent.queryThrow<drawing::XDrawPagesSupplier>()->getDrawPages()->getDrawPageByIndex(
            0);
    xPage.queryThrow<beans::XPropertySet>()->setPropertyValue(
        u"Layout"_ustr, uno::Any(sal_Int16(AUTOLAYOUT_TITLE_CONTENT)));
    uno::Reference<drawing::XShapes> xShapes(xPage, uno::UNO_QUERY_THROW);
    xShapes->getByIndex(1).queryThrow<text::XTextRange>()->setString(u"one\ntwo"_ustr);

    uno::Reference<beans::XPropertySet> xParagraph = getParagraph(xComponent, 1);
    xParagraph->setPropertyValue(u"NumberingLevel"_ustr, uno::Any(sal_Int16(1)));
    return xParagraph;
}

/// Returns the paragraph nParagraph of the outline placeholder of the first master slide.
uno::Reference<beans::XPropertySet>
getMasterOutlineParagraph(const uno::Reference<lang::XComponent>& xComponent,
                          sal_Int32 nParagraph)
{
    uno::Reference<drawing::XShapes> xShapes(xComponent.queryThrow<drawing::XMasterPagesSupplier>()
                                                 ->getMasterPages()
                                                 ->getDrawPageByIndex(0),
                                             uno::UNO_QUERY_THROW);
    for (sal_Int32 nShape = 0; nShape < xShapes->getCount(); ++nShape)
    {
        uno::Reference<drawing::XShape> xShape(xShapes->getByIndex(nShape), uno::UNO_QUERY);
        if (!xShape.is() || xShape->getShapeType() != u"com.sun.star.presentation.OutlinerShape")
            continue;
        uno::Reference<container::XEnumerationAccess> xText(xShape, uno::UNO_QUERY_THROW);
        uno::Reference<container::XEnumeration> xEnumeration(xText->createEnumeration());
        for (sal_Int32 nIndex = 0; xEnumeration->hasMoreElements(); ++nIndex)
        {
            uno::Any aParagraph(xEnumeration->nextElement());
            if (nIndex == nParagraph)
                return uno::Reference<beans::XPropertySet>(aParagraph, uno::UNO_QUERY_THROW);
        }
    }
    CPPUNIT_FAIL("the first master slide holds no outline placeholder with that paragraph");
}

/// Gives one paragraph a numbering rule of its own, where the level nLevel shows
/// nShowNumbers numbers.
void setParagraphNumbering(const uno::Reference<beans::XPropertySet>& xParagraph, sal_Int16 nLevel,
                           sal_Int16 nShowNumbers)
{
    uno::Reference<container::XIndexReplace> xRules(
        xParagraph->getPropertyValue(u"NumberingRules"_ustr), uno::UNO_QUERY_THROW);
    uno::Sequence<beans::PropertyValue> aLevel;
    xRules->getByIndex(nLevel) >>= aLevel;
    for (auto& rProp : asNonConstRange(aLevel))
    {
        if (rProp.Name == "NumberingType")
            rProp.Value <<= sal_Int16(style::NumberingType::ARABIC);
        else if (rProp.Name == "ParentNumbering")
            rProp.Value <<= nShowNumbers;
    }
    xRules->replaceByIndex(nLevel, uno::Any(aLevel));
    xParagraph->setPropertyValue(u"NumberingRules"_ustr, uno::Any(xRules));
    xParagraph->setPropertyValue(u"NumberingLevel"_ustr, uno::Any(nLevel));
    xParagraph->setPropertyValue(u"NumberingIsNumber"_ustr, uno::Any(true));
}

/// Returns how many numbers the second level of the paragraph's own rule shows.
sal_Int16 getParagraphNumbering(const uno::Reference<beans::XPropertySet>& xParagraph)
{
    uno::Reference<container::XIndexAccess> xRules(
        xParagraph->getPropertyValue(u"NumberingRules"_ustr), uno::UNO_QUERY_THROW);
    comphelper::SequenceAsHashMap aLevel(xRules->getByIndex(1));
    return aLevel.getUnpackedValueOrDefault(u"ParentNumbering"_ustr, sal_Int16(0));
}
}

// A level keeps the count of numbers it shows over PPTX, up to the depth of a whole list.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testNumberingKeepsItsCountOverPptx)
{
    for (sal_Int16 nShowNumbers : { sal_Int16(2), sal_Int16(10) })
    {
        // Given a presentation whose second outline level reads as 1.1:
        createSdImpressDoc();
        setSecondOutlineLevelNumbering(mxComponent, nShowNumbers);

        saveAndReload(TestFilter::PPTX);

        // PPTX has no element that says how many numbers a level shows, so the level writes
        // an extension in the coext namespace.
        xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slideMasters/slideMaster1.xml"_ustr);
        assertXPath(pXmlDoc, aSecondLevelExtensionPath, "val",
                    OUString::number(nShowNumbers));

        // The reloaded level still shows the same count.
        CPPUNIT_ASSERT_EQUAL(nShowNumbers, getSecondOutlineLevelNumbering(mxComponent));
    }
}

// A level that shows only its own number does not need the extension, so none is written.
// The level comes back showing one level, which is how any file without the extension loads.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testNumberingShowsOneLevelOverPptx)
{
    createSdImpressDoc();
    setSecondOutlineLevelNumbering(mxComponent, 1);

    saveAndReload(TestFilter::PPTX);

    xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slideMasters/slideMaster1.xml"_ustr);
    assertXPath(pXmlDoc, aSecondLevelExtensionPath, 0);

    CPPUNIT_ASSERT_EQUAL(sal_Int16(1), getSecondOutlineLevelNumbering(mxComponent));
}

// A level with a character bullet writes no number, so it writes no extension either.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testBulletedLevelWritesNoNumberingExtension)
{
    createSdImpressDoc();
    setSecondOutlineLevelNumbering(mxComponent, 2, style::NumberingType::CHAR_SPECIAL);

    saveAndReload(TestFilter::PPTX);

    xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slideMasters/slideMaster1.xml"_ustr);
    assertXPath(pXmlDoc, "/p:sldMaster/p:txStyles/p:bodyStyle/a:lvl2pPr/a:buChar", 1);
    assertXPath(pXmlDoc, aSecondLevelExtensionPath, 0);
}

// A paragraph with a count of its own keeps it over PPTX, where the master slide holds
// another count.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testParagraphShowsItsOwnCountOverPptx)
{
    // Given a second-level paragraph that reads 1.1, under a master whose second level shows
    // one number:
    createSdImpressDoc();
    setParagraphNumbering(addSecondLevelParagraph(mxComponent), 1, 2);

    saveAndReload(TestFilter::PPTX);

    // The paragraph states its own count, because the master level does not hold it.
    xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slides/slide1.xml"_ustr);
    assertXPath(pXmlDoc, aParagraphExtensionPath, "val", u"2");

    CPPUNIT_ASSERT_EQUAL(sal_Int16(2), getParagraphNumbering(getParagraph(mxComponent, 1)));
}

// A paragraph that shows fewer numbers than its outline level keeps its own count over PPTX.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testParagraphShowsFewerNumbersThanItsLevelOverPptx)
{
    // Given a master whose second outline level reads 1.1, and a paragraph of that level that
    // shows its own number alone:
    createSdImpressDoc();
    setSecondOutlineLevelNumbering(mxComponent, 2);
    setParagraphNumbering(addSecondLevelParagraph(mxComponent), 1, 1);

    saveAndReload(TestFilter::PPTX);

    // The paragraph states its count of one, so the count of the master level does not reach
    // it on the way back.
    xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slides/slide1.xml"_ustr);
    assertXPath(pXmlDoc, aParagraphExtensionPath, "val", u"1");

    CPPUNIT_ASSERT_EQUAL(sal_Int16(1), getParagraphNumbering(getParagraph(mxComponent, 1)));
}

// A first-level paragraph shows one number and nothing else, so it writes no extension.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testFirstLevelParagraphWritesNoNumberingExtension)
{
    // Given a numbered paragraph that stands at the first outline level:
    createSdImpressDoc();
    addSecondLevelParagraph(mxComponent);
    setParagraphNumbering(getParagraph(mxComponent, 0), 0, 1);

    saveAndReload(TestFilter::PPTX);

    // It writes its number and leaves the count out, since the first level has no parent level
    // to count.
    xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slides/slide1.xml"_ustr);
    assertXPath(pXmlDoc, "//p:txBody/a:p[1]/a:pPr/a:buAutoNum", 1);
    assertXPath(pXmlDoc, aFirstParagraphExtensionPath, 0);
}

// The list style of a master's outline placeholder keeps the count of a level over PPTX.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testListStyleOfMasterKeepsItsCountOverPptx)
{
    // Given a master whose outline placeholder reads 1.1 on its second level:
    createSdImpressDoc();
    setParagraphNumbering(getMasterOutlineParagraph(mxComponent, 1), 1, 2);

    saveAndReload(TestFilter::PPTX);

    // The list style of the placeholder holds the count, after the default run properties of
    // the level, where the format wants the extension.
    xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slideMasters/slideMaster1.xml"_ustr);
    assertXPath(pXmlDoc, aListStyleExtensionPath, "val", u"2");
    assertXPath(pXmlDoc, "//a:lstStyle/a:lvl2pPr/a:extLst/preceding-sibling::a:defRPr", 1);

    CPPUNIT_ASSERT_EQUAL(sal_Int16(2),
                         getParagraphNumbering(getMasterOutlineParagraph(mxComponent, 1)));
}

// A level whose number is switched off writes no count, since no number shows.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testLevelWithoutANumberWritesNoNumberingExtension)
{
    // Given a master whose second outline level reads 1.1, with its number switched off:
    createSdImpressDoc();
    uno::Reference<beans::XPropertySet> xParagraph = getMasterOutlineParagraph(mxComponent, 1);
    setParagraphNumbering(xParagraph, 1, 2);
    xParagraph->setPropertyValue(u"NumberingIsNumber"_ustr, uno::Any(false));

    saveAndReload(TestFilter::PPTX);

    // The list style of the placeholder says that the level shows no bullet, and says nothing
    // about a count.
    xmlDocUniquePtr pXmlDoc = parseExport(u"ppt/slideMasters/slideMaster1.xml"_ustr);
    assertXPath(pXmlDoc, "//a:lstStyle/a:lvl2pPr/a:buNone", 1);
    assertXPath(pXmlDoc, aListStyleExtensionPath, 0);
}

// A level that shows the levels above it keeps that setting over a save and a reload.
CPPUNIT_TEST_FIXTURE(SdExportTest3, testNumberingShowsUpperLevels)
{
    // Given a presentation whose second outline level reads as 1.1:
    createSdImpressDoc();
    setSecondOutlineLevelNumbering(mxComponent, 2);

    saveAndReload(TestFilter::ODP);

    // The reloaded level still shows the level above it.
    CPPUNIT_ASSERT_EQUAL(sal_Int16(2), getSecondOutlineLevelNumbering(mxComponent));
}

CPPUNIT_PLUGIN_IMPLEMENT();

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
