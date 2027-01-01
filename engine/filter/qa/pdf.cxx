/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4 -*- */
/*
 * This file is part of the Collabora Office project.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

#include <test/unoapi_test.hxx>

#include <algorithm>
#include <cmath>
#include <limits>
#include <vector>
#include <utility>
#include <string_view>

#include <com/sun/star/document/XExporter.hpp>
#include <com/sun/star/document/XFilter.hpp>
#include <cpo/xml/crypto/SEInitializer.hpp>
#include <com/sun/star/drawing/XDrawPageSupplier.hpp>
#include <com/sun/star/beans/XPropertySet.hpp>
#include <com/sun/star/graphic/XGraphic.hpp>

#include <comphelper/kit.hxx>
#include <comphelper/propertyvalue.hxx>
#include <tools/stream.hxx>
#include <unotools/streamwrap.hxx>
#include <vcl/pdf/PDFAnnotationSubType.hxx>
#include <vcl/filter/PDFiumLibrary.hxx>
#include <vcl/ITiledRenderable.hxx>
#include <tools/helpers.hxx>

using namespace ::com::sun::star;
using namespace ::cpo;

namespace
{
/// Covers filter/source/pdf/ fixes.
std::vector<basegfx::B2DRectangle> findTextBoxes(vcl::pdf::PDFiumTextPage& rTextPage,
                                                 double fPageHeight, const OUString& rNeedle)
{
    std::vector<basegfx::B2DRectangle> aResult;
    const sal_Int32 nNeedleLength = rNeedle.getLength();
    for (sal_Int32 nStart = 0; nStart + nNeedleLength <= rTextPage.countChars(); ++nStart)
    {
        bool bFound = true;
        for (sal_Int32 nOffset = 0; nOffset < nNeedleLength; ++nOffset)
        {
            if (rTextPage.getUnicode(nStart + nOffset) != rNeedle[nOffset])
            {
                bFound = false;
                break;
            }
        }
        if (!bFound)
            continue;

        basegfx::B2DRectangle aBox = rTextPage.getCharBox(nStart, fPageHeight);
        for (sal_Int32 nOffset = 1; nOffset < nNeedleLength; ++nOffset)
        {
            const basegfx::B2DRectangle aCharBox
                = rTextPage.getCharBox(nStart + nOffset, fPageHeight);
            aBox.expand(basegfx::B2DPoint(aCharBox.getMinX(), aCharBox.getMinY()));
            aBox.expand(basegfx::B2DPoint(aCharBox.getMaxX(), aCharBox.getMaxY()));
        }
        aResult.push_back(aBox);
        nStart += nNeedleLength - 1;
    }
    return aResult;
}

// Page boxes are unchanged; allow one twip of point-coordinate rounding.
constexpr double fPageSizePointTolerance = 0.05;
struct PdfRectangleInfo
{
    OUString aLabel;
    basegfx::B2DRectangle aRect;
};

struct PdfPageGeometry
{
    double fWidth = 0.0;
    double fHeight = 0.0;
    std::vector<PdfRectangleInfo> aAnnotations;
    std::vector<PdfRectangleInfo> aLinks;
};

basegfx::B2DRectangle mapRectangleToMarginPage(const basegfx::B2DRectangle& rRect,
                                               double fPageHeight)
{
    static constexpr double fScale = 0.75;
    const double fYOffset = fPageHeight / 8.0;

    // PDFium uses a bottom-left origin; scale both rectangle corners from the page origin.
    return basegfx::B2DRectangle(rRect.getMinX() * fScale, rRect.getMinY() * fScale + fYOffset,
                                 rRect.getMaxX() * fScale, rRect.getMaxY() * fScale + fYOffset);
}

double rectangleDifference(const basegfx::B2DRectangle& rExpected,
                           const basegfx::B2DRectangle& rActual)
{
    return std::abs(rExpected.getMinX() - rActual.getMinX())
           + std::abs(rExpected.getMinY() - rActual.getMinY())
           + std::abs(rExpected.getMaxX() - rActual.getMaxX())
           + std::abs(rExpected.getMaxY() - rActual.getMaxY());
}

void assertMarginRectanglesMatch(const std::vector<PdfRectangleInfo>& rNoMargin,
                                 const std::vector<PdfRectangleInfo>& rMargin, double fPageHeight,
                                 double fPageExtent, int nPage, const char* pKind,
                                 bool bVerticalFirst = false)
{
    CPPUNIT_ASSERT_EQUAL(rNoMargin.size(), rMargin.size());
    std::vector<bool> aMatched(rNoMargin.size(), false);

    for (const PdfRectangleInfo& rMarginRect : rMargin)
    {
        size_t nBest = rNoMargin.size();
        double fBestDifference = std::numeric_limits<double>::max();

        for (size_t i = 0; i < rNoMargin.size(); ++i)
        {
            if (aMatched[i] || rNoMargin[i].aLabel != rMarginRect.aLabel)
                continue;

            const basegfx::B2DRectangle aExpected
                = mapRectangleToMarginPage(rNoMargin[i].aRect, fPageHeight);
            const double fDifference = rectangleDifference(aExpected, rMarginRect.aRect);
            if (fDifference < fBestDifference)
            {
                fBestDifference = fDifference;
                nBest = i;
            }
        }

        OString aLabel = rMarginRect.aLabel.toUtf8();
        OString aMatchMessage = OString::Concat("No matching no-margin ") + pKind
                                + " rectangle for page " + OString::number(nPage + 1) + ": "
                                + aLabel;
        CPPUNIT_ASSERT_MESSAGE(aMatchMessage.getStr(), nBest < rNoMargin.size());
        aMatched[nBest] = true;

        const basegfx::B2DRectangle aExpectedRect
            = mapRectangleToMarginPage(rNoMargin[nBest].aRect, fPageHeight);
        const double aExpectedCoordinates[] = { aExpectedRect.getMinX(), aExpectedRect.getMaxY(),
                                                aExpectedRect.getMaxX(), aExpectedRect.getMinY() };
        const double aActualCoordinates[]
            = { rMarginRect.aRect.getMinX(), rMarginRect.aRect.getMaxY(),
                rMarginRect.aRect.getMaxX(), rMarginRect.aRect.getMinY() };
        // MapSwRectToPDFRect truncates scaled positions and sizes to twips; vertical
        // centering adds less than another twip. Bound PDFium's float conversion separately.
        static constexpr double fTwipPoint = 0.05;
        const double fPdfiumFloatError = std::numeric_limits<float>::epsilon() * fPageExtent;
        const double aCoordinateTolerances[] = {
            fTwipPoint + fPdfiumFloatError, // left: position
            2.0 * fTwipPoint + fPdfiumFloatError, // top: position and center offset
            2.0 * fTwipPoint + fPdfiumFloatError, // right: position and width
            3.0 * fTwipPoint + fPdfiumFloatError, // bottom: position, center offset, and height
        };
        static constexpr const char* aCoordinateNames[] = { "left", "top", "right", "bottom" };
        static constexpr size_t aHorizontalFirstOrder[] = { 0, 1, 2, 3 };
        static constexpr size_t aVerticalFirstOrder[] = { 1, 0, 3, 2 };
        const size_t* pCoordinateOrder
            = bVerticalFirst ? aVerticalFirstOrder : aHorizontalFirstOrder;

        for (size_t i = 0; i < SAL_N_ELEMENTS(aCoordinateNames); ++i)
        {
            const size_t nCoordinate = pCoordinateOrder[i];
            OString aMessage = OString::Concat("Page ") + OString::number(nPage + 1) + " " + pKind
                               + " rectangle for " + aLabel + " has incorrect "
                               + aCoordinateNames[nCoordinate] + ": expected "
                               + OString::number(aExpectedCoordinates[nCoordinate]) + ", tolerance "
                               + OString::number(aCoordinateTolerances[nCoordinate]) + ", got "
                               + OString::number(aActualCoordinates[nCoordinate]);
            CPPUNIT_ASSERT_MESSAGE(aMessage.getStr(), std::abs(aExpectedCoordinates[nCoordinate]
                                                               - aActualCoordinates[nCoordinate])
                                                          <= aCoordinateTolerances[nCoordinate]);
        }
    }
}

class Test : public UnoApiTest
{
public:
    Test()
        : UnoApiTest(u"/filter/qa/data/"_ustr)
    {
    }

    void setUp() override;
    void doTestCommentsInMargin(bool commentsInMarginEnabled);
    void doTestTdf168679(bool bInMargins);
    std::vector<PdfPageGeometry> exportTdf168679Pdf(std::u16string_view rFileName, bool bInMargins);
    void doTestTdf168679Markers();
    void doTestTdf168679Links(sal_Int32 nPage);
};

void Test::setUp()
{
    UnoApiTest::setUp();

    MacrosTest::setUpX509(m_directories, u"filter_pdf"_ustr);
}

CPPUNIT_TEST_FIXTURE(Test, testSignCertificateSubjectName)
{
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;

    uno::Reference<xml::crypto::XSEInitializer> xSEInitializer
        = xml::crypto::SEInitializer::create(m_xContext);
    uno::Reference<xml::crypto::XXMLSecurityContext> xSecurityContext
        = xSEInitializer->createSecurityContext(OUString());
    uno::Reference<xml::crypto::XSecurityEnvironment> xSecurityEnvironment
        = xSecurityContext->getSecurityEnvironment();
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"SignPDF"_ustr, true),
        comphelper::makePropertyValue(
            u"SignCertificateSubjectName"_ustr,
            u"CN=Xmlsecurity RSA Test example Alice,O=Xmlsecurity RSA Test,ST=England,C=UK"_ustr),
    };
    if (!GetValidCertificate(xSecurityEnvironment->getPersonalCertificates(), xSecurityEnvironment,
                             aFilterData))
    {
        return;
    }

    // Given an empty document:
    loadFromURL(u"private:factory/swriter"_ustr);

    // When exporting to PDF, and referring to a certificate using a subject name:
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);
    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));

    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    // Then make sure the resulting PDF has a signature:
    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    // Without the accompanying fix in place, this test would have failed, as signing was enabled
    // without configuring a certificate, so the whole export failed.
    CPPUNIT_ASSERT(pPdfDocument);
    CPPUNIT_ASSERT_EQUAL(1, pPdfDocument->getSignatureCount());
}

CPPUNIT_TEST_FIXTURE(Test, testRemoteDocumentIsNotSigned)
{
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;

    uno::Reference<xml::crypto::XSEInitializer> xSEInitializer
        = xml::crypto::SEInitializer::create(m_xContext);
    uno::Reference<xml::crypto::XXMLSecurityContext> xSecurityContext
        = xSEInitializer->createSecurityContext(OUString());
    uno::Reference<xml::crypto::XSecurityEnvironment> xSecurityEnvironment
        = xSecurityContext->getSecurityEnvironment();
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"SignPDF"_ustr, true),
        comphelper::makePropertyValue(
            u"SignCertificateSubjectName"_ustr,
            u"CN=Xmlsecurity RSA Test example Alice,O=Xmlsecurity RSA Test,ST=England,C=UK"_ustr),
    };
    if (!GetValidCertificate(xSecurityEnvironment->getPersonalCertificates(), xSecurityEnvironment,
                             aFilterData))
    {
        return;
    }

    // Given a document loaded as a document from a remote server:
    loadWithParams(createFileURL(u"commentsInMargin.odt"),
                   { comphelper::makePropertyValue(u"RemoteDocument"_ustr, true) });

    // When exporting it to PDF, and asking to sign with a certificate on this machine:
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);
    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    // Then the PDF has no signature. Without the fix, it had one:
    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    CPPUNIT_ASSERT(pPdfDocument);
    CPPUNIT_ASSERT_EQUAL(0, pPdfDocument->getSignatureCount());
}

CPPUNIT_TEST_FIXTURE(Test, testPdfDecompositionSize)
{
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;

    // Given an empty Writer document:
    loadFromURL(u"private:factory/swriter"_ustr);

    // When inserting a 267 points wide PDF image into the document:
    cpo::uno::Sequence<beans::PropertyValue> aArgs = {
        comphelper::makePropertyValue(u"FileName"_ustr, createFileURL(u"picture.pdf")),
    };
    dispatchCommand(mxComponent, u".uno:InsertGraphic"_ustr, aArgs);

    // Then make sure that its size is correct:
    uno::Reference<drawing::XDrawPageSupplier> xDrawPageSupplier(mxComponent, uno::UNO_QUERY);
    uno::Reference<drawing::XDrawPage> xDrawPage = xDrawPageSupplier->getDrawPage();
    uno::Reference<drawing::XShape> xShape(xDrawPage->getShapeByIndex(0));
    auto xGraphic
        = xShape->getPropertyValue(u"Graphic"_ustr).get<uno::Reference<graphic::XGraphic>>();
    CPPUNIT_ASSERT(xGraphic.is());
    Graphic aGraphic(xGraphic);
    basegfx::B2DRange aRange = aGraphic.getVectorGraphicData()->getRange();
    // Without the accompanying fix in place, this test would have failed with:
    // - Expected: 9437
    // - Actual  : 34176
    // i.e. the width was too large, it used all width of the body frame.
    // 9437 mm100 is 267.507 points from the file.
#if defined MACOSX
    // TODO the bitmap size is larger (75486) on macOS, but that should not affect the logic size.
    (void)aRange;
#else
    // Unfortunately, this test is DPI-dependent.
    // Use some allowance (~1/2 pt) to let it pass on non-default DPI.
    CPPUNIT_ASSERT_DOUBLES_EQUAL(9437, aRange.getWidth(), 20.0);
#endif
}

void Test::doTestCommentsInMargin(bool commentsInMarginEnabled)
{
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;

    loadFromFile(u"commentsInMargin.odt");
    if (comphelper::COKit::isActive())
    {
        vcl::ITiledRenderable* pTiledDoc = dynamic_cast<vcl::ITiledRenderable*>(mxComponent.get());
        pTiledDoc->initializeForTiledRendering(cpo::uno::Sequence<beans::PropertyValue>());
    }
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);
    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{ comphelper::makePropertyValue(
        u"ExportNotesInMargin"_ustr, commentsInMarginEnabled) };
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    // Make sure the number of objects is correct
    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    CPPUNIT_ASSERT(pPdfDocument);
    if (commentsInMarginEnabled)
    {
        // Unfortunately, the comment box is DPI dependent, and the lines there may split
        // at higher DPIs, creating additional objects on import, hence the "_GREATER"
        auto pPage = pPdfDocument->openPage(0);
        int nObjs = pPage->getObjectCount();
        CPPUNIT_ASSERT_GREATER(8, nObjs);
        bool bFound = false;
        int i = 0;
        for (; i < nObjs && !bFound; ++i)
        {
            auto pObj = pPage->getObject(i);
            if (pObj->getText(pPage->getTextPage()) == "Nice comment over here.")
                bFound = true;
        }
        CPPUNIT_ASSERT_MESSAGE("The comment text was not found.", bFound);
        CPPUNIT_ASSERT_GREATER(400., pPage->getObject(i - 1)->getBounds().getMinX());
    }
    else
        CPPUNIT_ASSERT_EQUAL(1, pPdfDocument->openPage(0)->getObjectCount());
}

CPPUNIT_TEST_FIXTURE(Test, testCommentsInMargin)
{
    // Test that setting/unsetting the "ExportNotesInMargin" property works correctly
    doTestCommentsInMargin(true);
    doTestCommentsInMargin(false);
    comphelper::COKit::setActive(true);
    doTestCommentsInMargin(true);
    doTestCommentsInMargin(false);
}

void Test::doTestTdf168679(bool bInMargins)
{
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;

    loadFromFile(u"tdf168679.odt");
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);

    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"ExportNotes"_ustr, true),
        comphelper::makePropertyValue(u"ExportNotesInMargin"_ustr, bInMargins),
    };
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    CPPUNIT_ASSERT(pPdfDocument);
    if (bInMargins)
        CPPUNIT_ASSERT_EQUAL(3, pPdfDocument->getPageCount());

    constexpr double fMm100PerPoint = 2540.0 / 72.0;
    constexpr double fCoordinateTolerance = 1.0; // 1/100 mm, for PDF coordinate rounding
    static constexpr sal_Int32 aExpectedMarkersPerPage[] = { 3, 3, 2 };
    sal_Int32 nTotalMarkers = 0;

    for (int nPage = 0; nPage < pPdfDocument->getPageCount(); ++nPage)
    {
        std::unique_ptr<vcl::pdf::PDFiumPage> pPage = pPdfDocument->openPage(nPage);
        CPPUNIT_ASSERT(pPage);
        std::unique_ptr<vcl::pdf::PDFiumTextPage> pTextPage = pPage->getTextPage();
        CPPUNIT_ASSERT(pTextPage);

        const std::vector<basegfx::B2DRectangle> aLoremAnchors
            = findTextBoxes(*pTextPage, pPage->getHeight() * fMm100PerPoint, u"Nunc"_ustr);
        const std::vector<basegfx::B2DRectangle> aCrimeAnchors
            = findTextBoxes(*pTextPage, pPage->getHeight() * fMm100PerPoint, u"He nervously"_ustr);
        std::vector<basegfx::B2DRectangle> aLoremMarkers;
        std::vector<basegfx::B2DRectangle> aCrimeMarkers;
        sal_Int32 nPageMarkers = 0;

        for (int nAnnotation = 0; nAnnotation < pPage->getAnnotationCount(); ++nAnnotation)
        {
            std::unique_ptr<vcl::pdf::PDFiumAnnotation> pAnnotation
                = pPage->getAnnotation(nAnnotation);
            if (pAnnotation->getSubType() != vcl::pdf::PDFAnnotationSubType::Text)
                continue;

            const basegfx::B2DRectangle aRect = pAnnotation->getRectangle();
            const OString aBoundsMessage
                = OString::Concat("PDF marker rectangle on page ") + OString::number(nPage + 1)
                  + " is [" + OString::number(aRect.getMinX()) + ", "
                  + OString::number(aRect.getMinY()) + "]–[" + OString::number(aRect.getMaxX())
                  + ", " + OString::number(aRect.getMaxY()) + "] with page size "
                  + OString::number(pPage->getWidth()) + "x" + OString::number(pPage->getHeight());
            CPPUNIT_ASSERT_MESSAGE(aBoundsMessage.getStr(), aRect.getMinX() >= 0.0);
            CPPUNIT_ASSERT_MESSAGE(aBoundsMessage.getStr(), aRect.getMinY() >= 0.0);
            CPPUNIT_ASSERT_MESSAGE(aBoundsMessage.getStr(), aRect.getMaxX() <= pPage->getWidth());
            CPPUNIT_ASSERT_MESSAGE(aBoundsMessage.getStr(), aRect.getMaxY() <= pPage->getHeight());

            const OUString aContents
                = pAnnotation->getString(vcl::pdf::constDictionaryKeyContents).trim();
            if (aContents == u"Some Lorem Ipsum"_ustr)
                aLoremMarkers.push_back(aRect);
            else if (aContents == u"Some crime drama"_ustr)
                aCrimeMarkers.push_back(aRect);
            else
                CPPUNIT_FAIL("Unexpected text annotation in the reporter document");

            ++nPageMarkers;
            ++nTotalMarkers;
        }

        if (bInMargins && nPage < static_cast<int>(SAL_N_ELEMENTS(aExpectedMarkersPerPage)))
            CPPUNIT_ASSERT_EQUAL(aExpectedMarkersPerPage[nPage], nPageMarkers);

        // ODF annotation ranges in this fixture select "Nunc" and "He nervously".
        // Keep the vertical anchor check here; the page-local test below checks both
        // coordinates against the margin-off export transformed for the page.
        auto checkMarkersAgainstAnchors
            = [&](const std::vector<basegfx::B2DRectangle>& rMarkers,
                  const std::vector<basegfx::B2DRectangle>& rAnchors, const char* pLabel)
        {
            CPPUNIT_ASSERT(rAnchors.size() >= rMarkers.size());
            std::vector<bool> aMatchedAnchors(rAnchors.size(), false);

            auto markerTop = [&](const basegfx::B2DRectangle& rRect)
            {
                return (pPage->getHeight() - (rRect.getMinY() + rRect.getMaxY()) / 2.0)
                       * fMm100PerPoint;
            };
            auto anchorTop = [](const basegfx::B2DRectangle& rRect)
            { return (rRect.getMinY() + rRect.getMaxY()) / 2.0; };

            for (const basegfx::B2DRectangle& rMarker : rMarkers)
            {
                const double fMarkerX
                    = (rMarker.getMinX() + rMarker.getMaxX()) / 2.0 * fMm100PerPoint;
                const double fMarkerY = markerTop(rMarker);
                double fBestDistance = std::numeric_limits<double>::max();
                double fBestDeltaY = 0.0;
                size_t nBestAnchor = rAnchors.size();

                for (size_t nAnchor = 0; nAnchor < rAnchors.size(); ++nAnchor)
                {
                    if (aMatchedAnchors[nAnchor])
                        continue;

                    const basegfx::B2DRectangle& rAnchor = rAnchors[nAnchor];
                    const double fDeltaY = std::abs(fMarkerY - anchorTop(rAnchor));
                    const double fDeltaX
                        = fMarkerX < rAnchor.getMinX()
                              ? rAnchor.getMinX() - fMarkerX
                              : (fMarkerX > rAnchor.getMaxX() ? fMarkerX - rAnchor.getMaxX() : 0.0);
                    const double fDistance = fDeltaX + fDeltaY;
                    if (fDistance < fBestDistance)
                    {
                        fBestDistance = fDistance;
                        fBestDeltaY = fDeltaY;
                        nBestAnchor = nAnchor;
                    }
                }

                CPPUNIT_ASSERT(nBestAnchor < rAnchors.size());
                const basegfx::B2DRectangle& rBestAnchor = rAnchors[nBestAnchor];
                const double fVerticalGap = std::max(
                    0.0,
                    fBestDeltaY
                        - (rMarker.getHeight() * fMm100PerPoint + rBestAnchor.getHeight()) / 2.0);
                const OString aMessage = OString::Concat("PDF marker for ") + pLabel + " on page "
                                         + OString::number(nPage + 1) + " is "
                                         + OString::number(fBestDeltaY / fMm100PerPoint)
                                         + " pt from its selected text; vertical edge gap is "
                                         + OString::number(fVerticalGap) + " mm100";
                CPPUNIT_ASSERT_MESSAGE(aMessage.getStr(), fVerticalGap <= fCoordinateTolerance);
                aMatchedAnchors[nBestAnchor] = true;
            }
        };

        // Margin-off remains a deliberate negative control for the page-local transform.
        if (bInMargins)
        {
            checkMarkersAgainstAnchors(aLoremMarkers, aLoremAnchors, "Some Lorem Ipsum");
            checkMarkersAgainstAnchors(aCrimeMarkers, aCrimeAnchors, "Some crime drama");
        }
    }

    CPPUNIT_ASSERT_EQUAL(sal_Int32(8), nTotalMarkers);
}

CPPUNIT_TEST_FIXTURE(Test, testTdf168679_AnnotationMarkersInMargins) { doTestTdf168679(true); }

CPPUNIT_TEST_FIXTURE(Test, testTdf168679_AnnotationMarkersWithoutMargins)
{
    doTestTdf168679(false);
}

std::vector<PdfPageGeometry> Test::exportTdf168679Pdf(std::u16string_view rFileName,
                                                      bool bInMargins)
{
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    CPPUNIT_ASSERT(pPDFium);

    loadFromFile(rFileName);
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    CPPUNIT_ASSERT(xFilter.is());
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    CPPUNIT_ASSERT(xExporter.is());
    xExporter->setSourceDocument(mxComponent);

    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"ExportNotes"_ustr, true),
        comphelper::makePropertyValue(u"ExportNotesInMargin"_ustr, bInMargins),
    };
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    CPPUNIT_ASSERT(xFilter->filter(aDescriptor));

    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    CPPUNIT_ASSERT(pPdfDocument);
    CPPUNIT_ASSERT_EQUAL(3, pPdfDocument->getPageCount());

    std::vector<PdfPageGeometry> aPages;
    for (int nPage = 0; nPage < pPdfDocument->getPageCount(); ++nPage)
    {
        std::unique_ptr<vcl::pdf::PDFiumPage> pPage = pPdfDocument->openPage(nPage);
        CPPUNIT_ASSERT(pPage);

        PdfPageGeometry aPage;
        aPage.fWidth = pPage->getWidth();
        aPage.fHeight = pPage->getHeight();

        for (int nAnnotation = 0; nAnnotation < pPage->getAnnotationCount(); ++nAnnotation)
        {
            std::unique_ptr<vcl::pdf::PDFiumAnnotation> pAnnotation
                = pPage->getAnnotation(nAnnotation);
            if (pAnnotation->getSubType() != vcl::pdf::PDFAnnotationSubType::Text)
                continue;

            aPage.aAnnotations.push_back(
                { pAnnotation->getString(vcl::pdf::constDictionaryKeyContents).trim(),
                  pAnnotation->getRectangle() });
        }

        int nLinkIndex = 0;
        while (std::unique_ptr<vcl::pdf::PDFiumLink> pLink
               = pPage->enumerateLink(&nLinkIndex, pPdfDocument.get()))
        {
            aPage.aLinks.push_back({ pLink->getURIPath(), pLink->getRectangle() });
        }

        aPages.push_back(std::move(aPage));
    }

    mxComponent->dispose();
    return aPages;
}

void Test::doTestTdf168679Markers()
{
    if (!vcl::pdf::PDFiumLibrary::get())
        return;

    const std::vector<PdfPageGeometry> aNoMargin = exportTdf168679Pdf(u"tdf168679.odt", false);
    const std::vector<PdfPageGeometry> aMargin = exportTdf168679Pdf(u"tdf168679.odt", true);

    CPPUNIT_ASSERT_EQUAL(aNoMargin.size(), aMargin.size());
    static constexpr sal_Int32 aExpectedMarkersPerPage[] = { 3, 3, 2 };
    sal_Int32 nTotalMarkers = 0;
    for (size_t nPage = 0; nPage < aMargin.size(); ++nPage)
    {
        CPPUNIT_ASSERT_DOUBLES_EQUAL(aNoMargin[nPage].fWidth, aMargin[nPage].fWidth,
                                     fPageSizePointTolerance);
        CPPUNIT_ASSERT_DOUBLES_EQUAL(aNoMargin[nPage].fHeight, aMargin[nPage].fHeight,
                                     fPageSizePointTolerance);
        CPPUNIT_ASSERT_EQUAL(aExpectedMarkersPerPage[nPage],
                             static_cast<sal_Int32>(aNoMargin[nPage].aAnnotations.size()));
        CPPUNIT_ASSERT_EQUAL(aExpectedMarkersPerPage[nPage],
                             static_cast<sal_Int32>(aMargin[nPage].aAnnotations.size()));
        assertMarginRectanglesMatch(
            aNoMargin[nPage].aAnnotations, aMargin[nPage].aAnnotations, aNoMargin[nPage].fHeight,
            std::max(aNoMargin[nPage].fWidth, aNoMargin[nPage].fHeight), nPage, "comment marker");
        nTotalMarkers += static_cast<sal_Int32>(aMargin[nPage].aAnnotations.size());
    }
    CPPUNIT_ASSERT_EQUAL(sal_Int32(8), nTotalMarkers);
}

CPPUNIT_TEST_FIXTURE(Test, testTdf168679_MarginAnnotationCoordinates) { doTestTdf168679Markers(); }

void Test::doTestTdf168679Links(sal_Int32 nPage)
{
    if (!vcl::pdf::PDFiumLibrary::get())
        return;

    const std::vector<PdfPageGeometry> aNoMargin
        = exportTdf168679Pdf(u"tdf168679-with-links.odt", false);
    const std::vector<PdfPageGeometry> aMargin
        = exportTdf168679Pdf(u"tdf168679-with-links.odt", true);

    CPPUNIT_ASSERT_EQUAL(aNoMargin.size(), aMargin.size());
    CPPUNIT_ASSERT(nPage == 1 || nPage == 2);

    const OUString aPage2Uri = u"https://example.invalid/tdf168679/page-2"_ustr;
    const OUString aPage3Uri = u"https://example.invalid/tdf168679/page-3"_ustr;
    const OUString& rExpectedUri = nPage == 1 ? aPage2Uri : aPage3Uri;

    auto countUri = [](const PdfPageGeometry& rPage, const OUString& rUri)
    {
        return static_cast<sal_Int32>(std::count_if(rPage.aLinks.begin(), rPage.aLinks.end(),
                                                    [&](const PdfRectangleInfo& rLink)
                                                    { return rLink.aLabel == rUri; }));
    };

    // The comparator derives per-coordinate bounds from twip and PDFium precision.
    for (size_t nCurrentPage = 0; nCurrentPage < aMargin.size(); ++nCurrentPage)
    {
        CPPUNIT_ASSERT_DOUBLES_EQUAL(aNoMargin[nCurrentPage].fWidth, aMargin[nCurrentPage].fWidth,
                                     fPageSizePointTolerance);
        CPPUNIT_ASSERT_DOUBLES_EQUAL(aNoMargin[nCurrentPage].fHeight, aMargin[nCurrentPage].fHeight,
                                     fPageSizePointTolerance);
        CPPUNIT_ASSERT_EQUAL(countUri(aNoMargin[nCurrentPage], rExpectedUri),
                             countUri(aMargin[nCurrentPage], rExpectedUri));
        if (nCurrentPage == static_cast<size_t>(nPage))
        {
            CPPUNIT_ASSERT_GREATER(sal_Int32(0), countUri(aNoMargin[nCurrentPage], rExpectedUri));
            assertMarginRectanglesMatch(
                aNoMargin[nCurrentPage].aLinks, aMargin[nCurrentPage].aLinks,
                aNoMargin[nCurrentPage].fHeight,
                std::max(aNoMargin[nCurrentPage].fWidth, aNoMargin[nCurrentPage].fHeight), nPage,
                "link", /*bVerticalFirst=*/true);
        }
        else
        {
            CPPUNIT_ASSERT_EQUAL(sal_Int32(0), countUri(aNoMargin[nCurrentPage], rExpectedUri));
        }
    }
}

CPPUNIT_TEST_FIXTURE(Test, testTdf168679_MarginPage2LinkCoordinates) { doTestTdf168679Links(1); }

CPPUNIT_TEST_FIXTURE(Test, testTdf168679_MarginPage3LinkCoordinates) { doTestTdf168679Links(2); }

CPPUNIT_TEST_FIXTURE(Test, testWatermarkColor)
{
    // Given an empty Writer document:
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;
    loadFromURL(u"private:factory/swriter"_ustr);

    // When exporting that as PDF with a red watermark:
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);
    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"Watermark"_ustr, u"X"_ustr),
        comphelper::makePropertyValue(u"WatermarkColor"_ustr, static_cast<sal_Int32>(0xff0000)),
    };
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    // Then make sure that the watermark color is correct:
    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    CPPUNIT_ASSERT(pPdfDocument);
    std::unique_ptr<vcl::pdf::PDFiumPage> pPage = pPdfDocument->openPage(0);
    CPPUNIT_ASSERT_EQUAL(1, pPage->getObjectCount());
    std::unique_ptr<vcl::pdf::PDFiumPageObject> pPageObject = pPage->getObject(0);
    CPPUNIT_ASSERT_EQUAL(1, pPageObject->getFormObjectCount());
    std::unique_ptr<vcl::pdf::PDFiumPageObject> pFormObject = pPageObject->getFormObject(0);
    Color aFillColor = pFormObject->getFillColor();
    // Without the accompanying fix in place, this test would have failed with:
    // - Expected: rgba[ff0000ff]
    // - Actual  : rgba[00ff00ff]
    // i.e. the color was the (default) green, not red.
    CPPUNIT_ASSERT_EQUAL(Color(ColorTransparency, 0xff0000), aFillColor);
}

CPPUNIT_TEST_FIXTURE(Test, testWatermarkFontHeight)
{
    // Given an empty Writer document:
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;
    loadFromURL(u"private:factory/swriter"_ustr);

    // When exporting that as PDF with a 100pt-sized watermark:
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);
    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    sal_Int32 nExpectedFontSize = 100;
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"Watermark"_ustr, u"X"_ustr),
        comphelper::makePropertyValue(u"WatermarkFontHeight"_ustr, nExpectedFontSize),
    };
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    // Then make sure that the watermark font size is correct:
    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    CPPUNIT_ASSERT(pPdfDocument);
    std::unique_ptr<vcl::pdf::PDFiumPage> pPage = pPdfDocument->openPage(0);
    CPPUNIT_ASSERT_EQUAL(1, pPage->getObjectCount());
    std::unique_ptr<vcl::pdf::PDFiumPageObject> pPageObject = pPage->getObject(0);
    CPPUNIT_ASSERT_EQUAL(1, pPageObject->getFormObjectCount());
    std::unique_ptr<vcl::pdf::PDFiumPageObject> pFormObject = pPageObject->getFormObject(0);
    sal_Int32 nFontSize = pFormObject->getFontSize();
    // Without the accompanying fix in place, this test would have failed with:
    // - Expected: 100
    // - Actual  : 594
    // i.e. the font size was automatic, could not specify an explicit size.
    CPPUNIT_ASSERT_EQUAL(nExpectedFontSize, nFontSize);
}

CPPUNIT_TEST_FIXTURE(Test, testWatermarkFontName)
{
    // Given an empty Writer document:
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;
    loadFromURL(u"private:factory/swriter"_ustr);

    // When exporting that as PDF with a serif watermark:
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);
    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    OUString aExpectedFontName(u"Liberation Serif"_ustr);
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"Watermark"_ustr, u"X"_ustr),
        comphelper::makePropertyValue(u"WatermarkFontName"_ustr, aExpectedFontName),
    };
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    // Then make sure that the watermark font name is correct:
    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    CPPUNIT_ASSERT(pPdfDocument);
    std::unique_ptr<vcl::pdf::PDFiumPage> pPage = pPdfDocument->openPage(0);
    CPPUNIT_ASSERT_EQUAL(1, pPage->getObjectCount());
    std::unique_ptr<vcl::pdf::PDFiumPageObject> pPageObject = pPage->getObject(0);
    CPPUNIT_ASSERT_EQUAL(1, pPageObject->getFormObjectCount());
    std::unique_ptr<vcl::pdf::PDFiumPageObject> pFormObject = pPageObject->getFormObject(0);
    OUString aFontName = pFormObject->getFontName();
    // Without the accompanying fix in place, this test would have failed with:
    // - Expected: Liberation Serif
    // - Actual  : Helvetica
    // i.e. the font name was sans, could not specify an explicit name.
    CPPUNIT_ASSERT_EQUAL(aExpectedFontName, aFontName);
}

CPPUNIT_TEST_FIXTURE(Test, testWatermarkRotateAngle)
{
    // Given an empty Writer document:
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;
    loadFromURL(u"private:factory/swriter"_ustr);

    // When exporting that as PDF with a rotated watermark:
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);
    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    // 45.0 degrees, counter-clockwise.
    sal_Int32 nExpectedRotateAngle = 45;
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"Watermark"_ustr, u"X"_ustr),
        comphelper::makePropertyValue(u"WatermarkRotateAngle"_ustr, nExpectedRotateAngle * 10),
    };
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    // Then make sure that the watermark rotation angle is correct:
    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    CPPUNIT_ASSERT(pPdfDocument);
    std::unique_ptr<vcl::pdf::PDFiumPage> pPage = pPdfDocument->openPage(0);
    CPPUNIT_ASSERT_EQUAL(1, pPage->getObjectCount());
    std::unique_ptr<vcl::pdf::PDFiumPageObject> pPageObject = pPage->getObject(0);
    CPPUNIT_ASSERT_EQUAL(1, pPageObject->getFormObjectCount());
    std::unique_ptr<vcl::pdf::PDFiumPageObject> pFormObject = pPageObject->getFormObject(0);
    basegfx::B2DHomMatrix aMatrix = pFormObject->getMatrix();
    basegfx::B2DTuple aScale;
    basegfx::B2DTuple aTranslate;
    double fRotate{};
    double fShearX{};
    aMatrix.decompose(aScale, aTranslate, fRotate, fShearX);
    sal_Int32 nActualRotateAngle = NormAngle360(basegfx::rad2deg<1>(fRotate));
    // Without the accompanying fix in place, this test would have failed with:
    // - Expected: 45
    // - Actual  : 270
    // i.e. the rotation angle was 270 for an A4 page, not the requested 45 degrees.
    CPPUNIT_ASSERT_EQUAL(nExpectedRotateAngle, nActualRotateAngle);
}

#ifdef UNX
CPPUNIT_TEST_FIXTURE(Test, testSignCertificatePEM)
{
    // Given an empty document:
    std::shared_ptr<vcl::pdf::PDFium> pPDFium = vcl::pdf::PDFiumLibrary::get();
    if (!pPDFium)
        return;

    uno::Reference<xml::crypto::XSEInitializer> xSEInitializer
        = xml::crypto::SEInitializer::create(m_xContext);
    uno::Reference<xml::crypto::XXMLSecurityContext> xSecurityContext
        = xSEInitializer->createSecurityContext(OUString());
    uno::Reference<xml::crypto::XSecurityEnvironment> xSecurityEnvironment
        = xSecurityContext->getSecurityEnvironment();
    OUString aKeyPath = createFileURL(u"key.pem");
    SvFileStream aKeyStream(aKeyPath, StreamMode::READ);
    OUString aKeyPem
        = OUString::fromUtf8(read_uInt8s_ToOString(aKeyStream, aKeyStream.remainingSize()));
    OUString aCertPath = createFileURL(u"cert.pem");
    SvFileStream aCertStream(aCertPath, StreamMode::READ);
    OUString aCertPem
        = OUString::fromUtf8(read_uInt8s_ToOString(aCertStream, aCertStream.remainingSize()));
    OUString aCaPath = createFileURL(u"ca.pem");
    SvFileStream aCaStream(aCaPath, StreamMode::READ);
    OUString aCaPem
        = OUString::fromUtf8(read_uInt8s_ToOString(aCaStream, aCaStream.remainingSize()));
    cpo::uno::Sequence<beans::PropertyValue> aFilterData{
        comphelper::makePropertyValue(u"SignPDF"_ustr, true),
        comphelper::makePropertyValue(u"SignCertificateCertPem"_ustr, aCertPem),
        comphelper::makePropertyValue(u"SignCertificateKeyPem"_ustr, aKeyPem),
        comphelper::makePropertyValue(u"aSignCertificateCaPem"_ustr, aCaPem),
    };
    loadFromURL(u"private:factory/swriter"_ustr);

    // When exporting to PDF, and referring to a certificate using a cert/key/ca PEM, which is not
    // in the NSS database:
    uno::Reference<css::lang::XMultiServiceFactory> xFactory = getMultiServiceFactory();
    uno::Reference<document::XFilter> xFilter(
        xFactory->createInstance(u"com.sun.star.document.PDFFilter"_ustr), uno::UNO_QUERY);
    uno::Reference<document::XExporter> xExporter(xFilter, uno::UNO_QUERY);
    xExporter->setSourceDocument(mxComponent);
    SvMemoryStream aStream;
    uno::Reference<io::XOutputStream> xOutputStream(new utl::OStreamWrapper(aStream));
    cpo::uno::Sequence<beans::PropertyValue> aDescriptor{
        comphelper::makePropertyValue(u"FilterName"_ustr, u"writer_pdf_Export"_ustr),
        comphelper::makePropertyValue(u"FilterData"_ustr, aFilterData),
        comphelper::makePropertyValue(u"OutputStream"_ustr, xOutputStream),
    };
    xFilter->filter(aDescriptor);

    // Then make sure the resulting PDF has a signature:
    std::unique_ptr<vcl::pdf::PDFiumDocument> pPdfDocument
        = pPDFium->openDocument(aStream.GetData(), aStream.GetSize(), OString());
    // Without the accompanying fix in place, this test would have failed, as signing was enabled
    // without configured certificate, so the whole export failed.
    CPPUNIT_ASSERT(pPdfDocument);
    CPPUNIT_ASSERT_EQUAL(1, pPdfDocument->getSignatureCount());
}
#endif
}

CPPUNIT_PLUGIN_IMPLEMENT();

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
