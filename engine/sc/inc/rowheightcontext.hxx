/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4 -*- */
/*
 * This file is part of the Collabora Office project.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

#pragma once

#include "scdllapi.h"

#include <memory>
#include <unordered_map>
#include <vector>

#include <rtl/ustring.hxx>
#include <svl/itemset.hxx>
#include <tools/fract.hxx>
#include <vcl/vclptr.hxx>
#include <vcl/outdev.hxx>

#include "compressedarray.hxx"
#include "types.hxx"

using RowHeightsArray = ScCompressedArray<SCROW, sal_uInt16>;

namespace sc {

/** Caches measured heights of simple edit-text cells while row heights are updated. */
class SC_DLLPUBLIC RowHeightEditSizeCache
{
public:
    struct Key
    {
        std::vector<OUString> maParagraphs;
        std::vector<SfxItemSet> maParagraphAttribs;
        sal_uInt64 mnPatternKey = 0;
        double mfPPTX = 0.0;
        double mfPPTY = 0.0;
        double mfZoomX = 0.0;
        double mfZoomY = 0.0;
        sal_uInt16 mnScript = 0;
        bool mbInPrintTwips = false;
        bool mbTotalSize = false;

        Key() = default;
        Key(const Key&) = default;
        Key(Key&&) noexcept = default;
        Key& operator=(const Key& rOther);
        Key& operator=(Key&& rOther) noexcept;

        bool operator==(const Key& rOther) const;
    };

    struct KeyHash
    {
        size_t operator()(const Key& rKey) const;
    };

    bool lookup(const Key& rKey, tools::Long& rValue) const;
    void insert(Key&& rKey, tools::Long nValue);

private:
    std::unordered_map<Key, tools::Long, KeyHash> maEntries;
};

class SC_DLLPUBLIC RowHeightContext
{
    RowHeightsArray maHeights;

    double mfPPTX;
    double mfPPTY;
    double mfZoomX;
    double mfZoomY;
    VclPtr<OutputDevice> mpOutDev;
    std::shared_ptr<RowHeightEditSizeCache> mpEditSizeCache;

    sal_uInt16 mnExtraHeight;
    bool mbForceAutoSize; /// whether to set height to optimal even when the manual height flag is set.

public:
    RowHeightContext(
        SCROW nMaxRow, double fPPTX, double fPPTY, double fZoomX, double fZoomY,
        OutputDevice* pOutDev );

    ~RowHeightContext();

    double getPPTX() const { return mfPPTX;}
    double getPPTY() const { return mfPPTY;}
    double getZoomX() const { return mfZoomX;}
    double getZoomY() const { return mfZoomY;}

    OutputDevice* getOutputDevice() { return mpOutDev;}

    void setEditSizeCache(std::shared_ptr<RowHeightEditSizeCache> pCache)
    {
        mpEditSizeCache = std::move(pCache);
    }
    RowHeightEditSizeCache* getEditSizeCache() const { return mpEditSizeCache.get(); }

    void setExtraHeight( sal_uInt16 nH );
    sal_uInt16 getExtraHeight() const { return mnExtraHeight;}

    void setForceAutoSize( bool b );
    bool isForceAutoSize() const { return mbForceAutoSize;}

    RowHeightsArray& getHeightArray() { return maHeights; }
};

}

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
