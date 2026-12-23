/* -*- Mode: C++; tab-width: 4; indent-tabs-mode: nil; c-basic-offset: 4 -*- */
/*
 * This file is part of the Collabora Office project.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * This file incorporates work covered by the following license notice:
 *
 *   Licensed to the Apache Software Foundation (ASF) under one or more
 *   contributor license agreements. See the NOTICE file distributed
 *   with this work for additional information regarding copyright
 *   ownership. The ASF licenses this file to you under the Apache
 *   License, Version 2.0 (the "License"); you may not use this file
 *   except in compliance with the License. You may obtain a copy of
 *   the License at http://www.apache.org/licenses/LICENSE-2.0 .
 */

#include <svx/e3dsceneupdater.hxx>
#include <basegfx/numeric/ftools.hxx>
#include <basegfx/point/b2dpoint.hxx>
#include <basegfx/point/b3dpoint.hxx>
#include <drawinglayer/geometry/viewinformation3d.hxx>
#include <svx/obj3d.hxx>
#include <svx/scene3d.hxx>
#include <svx/sdr/contact/viewcontactofe3dscene.hxx>

namespace
{
bool isPerspective(const drawinglayer::geometry::ViewInformation3D& rView)
{
    return rView.getProjection().get(3, 2) != 0.0;
}

bool isSameCamera(const drawinglayer::geometry::ViewInformation3D& rOne,
                  const drawinglayer::geometry::ViewInformation3D& rOther)
{
    return rOne.getOrientation() == rOther.getOrientation()
           && isPerspective(rOne) == isPerspective(rOther);
}

/// How the part of the content nearest to the camera lies in the view, whose sides go from 0 to 1.
struct NearestPart
{
    /// where its middle lies
    basegfx::B2DPoint maMiddle;
    /// how much of the view one unit of the scene takes there, to the right and up
    double mfUnitX;
    double mfUnitY;
};

/// Nothing where a camera with perspective stands inside the content or behind it.
std::optional<NearestPart> nearestPartOf(const drawinglayer::geometry::ViewInformation3D& rView,
                                         const basegfx::B3DRange& rContent)
{
    basegfx::B3DRange aContent(rContent);
    aContent.transform(rView.getOrientation() * rView.getObjectTransformation());
    // the camera looks along the negative Z axis
    if (isPerspective(rView) && !basegfx::fTools::less(aContent.getMaxZ(), 0.0))
        return {};

    const basegfx::B3DHomMatrix aCameraToView(rView.getDeviceToView() * rView.getProjection());
    const basegfx::B3DPoint aMiddle(aContent.getCenter().getX(), aContent.getCenter().getY(),
                                    aContent.getMaxZ());
    const basegfx::B3DPoint aSeen(aCameraToView * aMiddle);
    const basegfx::B3DPoint aSeenAside(
        aCameraToView
        * basegfx::B3DPoint(aMiddle.getX() + 1.0, aMiddle.getY() + 1.0, aMiddle.getZ()));
    return NearestPart{ basegfx::B2DPoint(aSeen.getX(), aSeen.getY()),
                        aSeenAside.getX() - aSeen.getX(), aSeenAside.getY() - aSeen.getY() };
}
}

E3DModifySceneSnapRectUpdater::E3DModifySceneSnapRectUpdater(const SdrObject* pObject,
                                                             bool bFollowCamera)
:   mpScene(nullptr)
,   mbFollowCamera(bFollowCamera)
{
    // Secure old 3D transformation stack before modification
    const E3dObject* pE3dObject = DynCastE3dObject(pObject);
    if(!pE3dObject)
        return;

    mpScene = pE3dObject->getRootE3dSceneFromE3dObject();

    if(nullptr == mpScene || mpScene->getRootE3dSceneFromE3dObject() != mpScene)
        return;

    // if there is a scene and it's the outmost scene, get current 3D range
    const sdr::contact::ViewContactOfE3dScene& rVCScene = static_cast< sdr::contact::ViewContactOfE3dScene& >(mpScene->GetViewContact());
    const basegfx::B3DRange aAllContentRange(rVCScene.getAllContentRange3D());

    if(aAllContentRange.isEmpty())
    {
        // no content, nothing to do
        mpScene = nullptr;
    }
    else
    {
        // secure current 3D transformation stack
        mpViewInformation3D = rVCScene.getViewInformation3D(aAllContentRange);
    }
}

E3DModifySceneSnapRectUpdater::~E3DModifySceneSnapRectUpdater()
{
    if(!(mpScene && mpViewInformation3D))
        return;

    // after changing parts of the scene, use the secured last 3d transformation stack and the new content
    // range to calculate a new, eventually expanded or shrunk, 2D geometry for the scene and apply it.
    // Get new content range
    const sdr::contact::ViewContactOfE3dScene& rVCScene = static_cast< sdr::contact::ViewContactOfE3dScene& >(mpScene->GetViewContact());
    basegfx::B3DRange aAllContentRange(rVCScene.getAllContentRange3D());

    // only change when there is still content; else let scene stay at old SnapRect
    if(aAllContentRange.isEmpty())
        return;

    // check if object transform of scene has changed
    if(mpViewInformation3D->getObjectTransformation() != mpScene->GetTransform())
    {
        // If Yes, it needs to be updated since it's - for historical reasons -
        // part of the basic 3d transformation stack of the scene
        mpViewInformation3D = drawinglayer::geometry::ViewInformation3D(
            mpScene->GetTransform(), // replace object transformation with new local transform
            mpViewInformation3D->getOrientation(),
            mpViewInformation3D->getProjection(),
            mpViewInformation3D->getDeviceToView(),
            mpViewInformation3D->getViewTime(),
            mpViewInformation3D->getExtendedInformationSequence());
    }

    if (mbFollowCamera)
    {
        const drawinglayer::geometry::ViewInformation3D& rNewView
            = rVCScene.getViewInformation3D(aAllContentRange);
        if (!isSameCamera(*mpViewInformation3D, rNewView))
        {
            const std::optional<NearestPart> oOld
                = nearestPartOf(*mpViewInformation3D, aAllContentRange);
            const std::optional<NearestPart> oNew = nearestPartOf(rNewView, aAllContentRange);
            if (!oOld || !oNew)
                return;

            // The content fills the new view, so the size of its nearest part in the view gives the
            // size of the whole view on the page. Rounding to the nearest number keeps the
            // rectangle from growing with each change.
            const tools::Rectangle aOldRect(mpScene->GetSnapRect());
            const double fWidth(aOldRect.getOpenWidth() * oOld->mfUnitX / oNew->mfUnitX);
            const double fHeight(aOldRect.getOpenHeight() * oOld->mfUnitY / oNew->mfUnitY);
            const double fLeft(aOldRect.Left() + aOldRect.getOpenWidth() * oOld->maMiddle.getX()
                               - fWidth * oNew->maMiddle.getX());
            const double fTop(aOldRect.Top() + aOldRect.getOpenHeight() * oOld->maMiddle.getY()
                              - fHeight * oNew->maMiddle.getY());
            const tools::Rectangle aRect(
                basegfx::fround(fLeft), basegfx::fround(fTop), basegfx::fround(fLeft + fWidth),
                basegfx::fround(fTop + fHeight));
            if (aOldRect != aRect)
            {
                mpScene->SetSnapRect(aRect);
                mpScene->InvalidateBoundVolume();
            }
            return;
        }
    }

    // transform content range to scene-relative coordinates using old 3d transformation stack
    aAllContentRange.transform(mpViewInformation3D->getObjectToView());

    // build 2d relative content range
    basegfx::B2DRange aSnapRange(
        aAllContentRange.getMinX(), aAllContentRange.getMinY(),
        aAllContentRange.getMaxX(), aAllContentRange.getMaxY());

    // transform to 2D world coordinates using scene's 2D transformation
    aSnapRange.transform(rVCScene.getObjectTransformation());

    // snap to (old) integer. A number that is whole up to the errors of the calculation stays as it
    // is, so a rectangle whose content did not change keeps its size.
    constexpr double fError = 1e-6;
    const tools::Rectangle aNewSnapRect(sal_Int32(floor(aSnapRange.getMinX() + fError)),
                                        sal_Int32(floor(aSnapRange.getMinY() + fError)),
                                        sal_Int32(ceil(aSnapRange.getMaxX() - fError)),
                                        sal_Int32(ceil(aSnapRange.getMaxY() - fError)));

    // set as new SnapRect and invalidate bound volume
    if(mpScene->GetSnapRect() != aNewSnapRect)
    {
        mpScene->SetSnapRect(aNewSnapRect);
        mpScene->InvalidateBoundVolume();
    }
}

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
