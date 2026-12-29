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

#include <unotest/bootstrapfixturebase.hxx>

#include <com/sun/star/beans/NamedValue.hpp>
#include <com/sun/star/beans/XPropertySet.hpp>
#include <com/sun/star/configuration/theDefaultProvider.hpp>
#include <com/sun/star/container/XNameContainer.hpp>
#include <com/sun/star/lang/XSingleServiceFactory.hpp>
#include <com/sun/star/linguistic2/XHyphenator.hpp>
#include <com/sun/star/linguistic2/XThesaurus.hpp>
#include <com/sun/star/util/XChangesBatch.hpp>

using namespace ::com::sun::star;
using namespace ::cpo;
using namespace ::cpo::uno;

namespace
{
// Two locales that no bundled dictionary has, so the answers come from the files of this test.
const lang::Locale aSanMarino(u"it"_ustr, u"SM"_ustr, OUString());
const lang::Locale aVatican(u"it"_ustr, u"VA"_ustr, OUString());

class SharedDictionaryTest : public test::BootstrapFixtureBase
{
public:
    virtual void setUp() override;

private:
    // Register one dictionary that names both locales.
    void registerDictionary(const OUString& rName, const OUString& rFormat,
                            const Sequence<OUString>& rFiles);
};

void SharedDictionaryTest::setUp()
{
    test::BootstrapFixtureBase::setUp();

    // The hyphenator is a single instance that reads the list of dictionaries once, so every
    // dictionary is registered before the first test runs.
    registerDictionary(u"TestHyphenation"_ustr, u"DICT_HYPH"_ustr, { u"hyphen.dic"_ustr });
    registerDictionary(u"TestThesaurus"_ustr, u"DICT_THES"_ustr,
                       { u"thesaurus.dat"_ustr, u"thesaurus.idx"_ustr });
}

void SharedDictionaryTest::registerDictionary(const OUString& rName, const OUString& rFormat,
                                              const Sequence<OUString>& rFiles)
{
    uno::Reference<lang::XMultiServiceFactory> xProvider(
        css::configuration::theDefaultProvider::get(m_xContext));
    Any aNodePath(css::beans::NamedValue(
        u"nodepath"_ustr,
        Any(u"/org.openoffice.Office.Linguistic/ServiceManager/Dictionaries"_ustr)));
    uno::Reference<container::XNameContainer> xDictionaries(
        xProvider->createInstanceWithArguments(
            u"com.sun.star.configuration.ConfigurationUpdateAccess"_ustr, { aNodePath }),
        uno::UNO_QUERY_THROW);

    // The test profile is shared by every test in this run, so the entry is
    // already there for all but the first.
    if (xDictionaries->hasByName(rName))
        return;

    Sequence<OUString> aLocations(rFiles.getLength());
    OUString* pLocations = aLocations.getArray();
    for (sal_Int32 i = 0; i < rFiles.getLength(); ++i)
        pLocations[i]
            = m_directories.getURLFromSrc(u"/lingucomponent/qa/unit/data/") + rFiles[i];

    uno::Reference<beans::XPropertySet> xEntry(
        uno::Reference<lang::XSingleServiceFactory>(xDictionaries, uno::UNO_QUERY_THROW)
            ->createInstance(),
        uno::UNO_QUERY_THROW);
    xEntry->setPropertyValue(u"Locations"_ustr, Any(aLocations));
    xEntry->setPropertyValue(u"Format"_ustr, Any(rFormat));
    xEntry->setPropertyValue(u"Locales"_ustr,
                             Any(Sequence<OUString>{ u"it-SM"_ustr, u"it-VA"_ustr }));
    xDictionaries->insertByName(rName, Any(xEntry));
    uno::Reference<util::XChangesBatch>(xDictionaries, uno::UNO_QUERY_THROW)->commitChanges();
}

// Every locale of a hyphenation dictionary gets the hyphens of its patterns.
CPPUNIT_TEST_FIXTURE(SharedDictionaryTest, testHyphenatesInEveryLocale)
{
    uno::Reference<linguistic2::XHyphenator> xHyphenator(
        m_xSFactory->createInstance(u"org.openoffice.lingu.LibHnjHyphenator"_ustr),
        uno::UNO_QUERY_THROW);

    for (const lang::Locale& rLocale : { aSanMarino, aVatican })
    {
        CPPUNIT_ASSERT(xHyphenator->hasLocale(rLocale));
        uno::Reference<linguistic2::XPossibleHyphens> xHyphens(
            xHyphenator->createPossibleHyphens(u"foobar"_ustr, rLocale, {}));
        CPPUNIT_ASSERT(xHyphens.is());
        CPPUNIT_ASSERT_EQUAL(u"foo=bar"_ustr, xHyphens->getPossibleHyphens());
    }
}

// Every locale of a thesaurus gets its synonyms, also when the locales are asked in turns.
CPPUNIT_TEST_FIXTURE(SharedDictionaryTest, testFindsSynonymsInEveryLocale)
{
    uno::Reference<linguistic2::XThesaurus> xThesaurus(
        m_xSFactory->createInstance(u"org.openoffice.lingu.new.Thesaurus"_ustr),
        uno::UNO_QUERY_THROW);

    for (const lang::Locale& rLocale : { aSanMarino, aVatican, aSanMarino })
    {
        CPPUNIT_ASSERT(xThesaurus->hasLocale(rLocale));
        const Sequence<uno::Reference<linguistic2::XMeaning>> aMeanings(
            xThesaurus->queryMeanings(u"foo"_ustr, rLocale, {}));
        CPPUNIT_ASSERT_EQUAL(sal_Int32(1), aMeanings.getLength());
        const Sequence<OUString> aSynonyms(aMeanings[0]->querySynonyms());
        CPPUNIT_ASSERT_EQUAL(sal_Int32(1), aSynonyms.getLength());
        CPPUNIT_ASSERT_EQUAL(u"bar"_ustr, aSynonyms[0]);
    }
}
}

/* vim:set shiftwidth=4 softtabstop=4 expandtab cinoptions=b1,g0,N-s cinkeys+=0=break: */
