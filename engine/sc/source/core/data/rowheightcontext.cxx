/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4 -*- */
/*
 * This file is part of the Collabora Office project.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

#include <rowheightcontext.hxx>

#include <o3tl/hash_combine.hxx>

#include <cstdint>
#include <functional>
#include <utility>

namespace sc {

RowHeightEditSizeCache::Key& RowHeightEditSizeCache::Key::operator=(const Key& rOther)
{
    if (this != &rOther)
    {
        maParagraphs = rOther.maParagraphs;
        maParagraphAttribs.clear();
        maParagraphAttribs.reserve(rOther.maParagraphAttribs.size());
        for (const SfxItemSet& rItemSet : rOther.maParagraphAttribs)
            maParagraphAttribs.emplace_back(rItemSet);
        mnPatternKey = rOther.mnPatternKey;
        mfPPTX = rOther.mfPPTX;
        mfPPTY = rOther.mfPPTY;
        mfZoomX = rOther.mfZoomX;
        mfZoomY = rOther.mfZoomY;
        mnScript = rOther.mnScript;
        mbInPrintTwips = rOther.mbInPrintTwips;
        mbTotalSize = rOther.mbTotalSize;
    }
    return *this;
}

RowHeightEditSizeCache::Key& RowHeightEditSizeCache::Key::operator=(Key&& rOther) noexcept
{
    if (this != &rOther)
    {
        maParagraphs = std::move(rOther.maParagraphs);
        maParagraphAttribs.clear();
        maParagraphAttribs.reserve(rOther.maParagraphAttribs.size());
        for (SfxItemSet& rItemSet : rOther.maParagraphAttribs)
            maParagraphAttribs.emplace_back(std::move(rItemSet));
        rOther.maParagraphAttribs.clear();
        mnPatternKey = rOther.mnPatternKey;
        mfPPTX = rOther.mfPPTX;
        mfPPTY = rOther.mfPPTY;
        mfZoomX = rOther.mfZoomX;
        mfZoomY = rOther.mfZoomY;
        mnScript = rOther.mnScript;
        mbInPrintTwips = rOther.mbInPrintTwips;
        mbTotalSize = rOther.mbTotalSize;
    }
    return *this;
}

bool RowHeightEditSizeCache::Key::operator==(const Key& rOther) const
{
    return maParagraphs == rOther.maParagraphs
           && maParagraphAttribs == rOther.maParagraphAttribs
           && mnPatternKey == rOther.mnPatternKey && mfPPTX == rOther.mfPPTX
           && mfPPTY == rOther.mfPPTY && mfZoomX == rOther.mfZoomX
           && mfZoomY == rOther.mfZoomY && mnScript == rOther.mnScript
           && mbInPrintTwips == rOther.mbInPrintTwips
           && mbTotalSize == rOther.mbTotalSize;
}

size_t RowHeightEditSizeCache::KeyHash::operator()(const Key& rKey) const
{
    size_t nHash = 0;
    for (size_t i = 0; i < rKey.maParagraphs.size(); ++i)
    {
        o3tl::hash_combine(nHash, rKey.maParagraphs[i].hashCode());
        if (i < rKey.maParagraphAttribs.size())
            o3tl::hash_combine(nHash, rKey.maParagraphAttribs[i].GetHashCode());
    }
    o3tl::hash_combine(nHash, rKey.maParagraphs.size());
    o3tl::hash_combine(nHash, rKey.maParagraphAttribs.size());
    o3tl::hash_combine(nHash, rKey.mnPatternKey);
    o3tl::hash_combine(nHash, std::hash<double>{}(rKey.mfPPTX));
    o3tl::hash_combine(nHash, std::hash<double>{}(rKey.mfPPTY));
    o3tl::hash_combine(nHash, std::hash<double>{}(rKey.mfZoomX));
    o3tl::hash_combine(nHash, std::hash<double>{}(rKey.mfZoomY));
    o3tl::hash_combine(nHash, rKey.mnScript);
    o3tl::hash_combine(nHash, rKey.mbInPrintTwips);
    o3tl::hash_combine(nHash, rKey.mbTotalSize);
    return nHash;
}

bool RowHeightEditSizeCache::lookup(const Key& rKey, tools::Long& rValue) const
{
    auto it = maEntries.find(rKey);
    if (it == maEntries.end())
        return false;
    rValue = it->second;
    return true;
}

void RowHeightEditSizeCache::insert(Key&& rKey, tools::Long nValue)
{
    maEntries.emplace(std::move(rKey), nValue);
}

RowHeightContext::RowHeightContext(SCROW nMaxRow,
    double fPPTX, double fPPTY, double fZoomX, double fZoomY,
    OutputDevice* pOutDev ) :
    maHeights(nMaxRow, 0),
    mfPPTX(fPPTX), mfPPTY(fPPTY),
    mfZoomX(fZoomX), mfZoomY(fZoomY),
    mpOutDev(pOutDev),
    mnExtraHeight(0),
    mbForceAutoSize(false) {}

RowHeightContext::~RowHeightContext() {}

void RowHeightContext::setExtraHeight( sal_uInt16 nH )
{
    mnExtraHeight = nH;
}

void RowHeightContext::setForceAutoSize( bool b )
{
    mbForceAutoSize = b;
}

}

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
