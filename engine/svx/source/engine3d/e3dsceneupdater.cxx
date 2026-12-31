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
#include <svx/svdmodel.hxx>
#include <svx/svdundo.hxx>
#include <svx/sdr/contact/viewcontactofe3dscene.hxx>
#include <algorithm>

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

/// How a part of the content lies in the view, whose sides go from 0 to 1.
struct PartInTheView
{
    /// where its middle lies
    basegfx::B2DPoint maMiddle;
    /// how much of the view one unit of the scene takes there, to the right and up
    double mfUnitX;
    double mfUnitY;
};

/// The range as the camera sees it. The camera looks along the negative Z axis.
basegfx::B3DRange seenByTheCamera(const drawinglayer::geometry::ViewInformation3D& rView,
                                  const basegfx::B3DHomMatrix& rTransform,
                                  const basegfx::B3DRange& rContent)
{
    basegfx::B3DRange aSeen(rContent);
    aSeen.transform(rView.getOrientation() * rTransform);
    return aSeen;
}

/// Whether everything up to that Z lies in front of the camera.
bool isInFront(const drawinglayer::geometry::ViewInformation3D& rView, double fZ)
{
    return !isPerspective(rView) || basegfx::fTools::less(fZ, 0.0);
}

/// How the part of the content rSeen at that Z lies in the view. Both are as the camera sees them,
/// and that Z is in front of the camera.
PartInTheView partAt(const drawinglayer::geometry::ViewInformation3D& rView,
                     const basegfx::B3DRange& rSeen, double fZ)
{
    const basegfx::B3DHomMatrix aCameraToView(rView.getDeviceToView() * rView.getProjection());
    const basegfx::B3DPoint aMiddle(rSeen.getCenter().getX(), rSeen.getCenter().getY(), fZ);
    const basegfx::B3DPoint aSeen(aCameraToView * aMiddle);
    const basegfx::B3DPoint aSeenAside(
        aCameraToView
        * basegfx::B3DPoint(aMiddle.getX() + 1.0, aMiddle.getY() + 1.0, aMiddle.getZ()));
    return { basegfx::B2DPoint(aSeen.getX(), aSeen.getY()), aSeenAside.getX() - aSeen.getX(),
             aSeenAside.getY() - aSeen.getY() };
}

/// Whether the content of a scene with a perspective reaches the camera or lies behind it.
bool reachesTheCamera(const E3dScene& rScene)
{
    const auto& rContact
        = static_cast<const sdr::contact::ViewContactOfE3dScene&>(rScene.GetViewContact());
    const basegfx::B3DRange aContent(rContact.getAllContentRange3D());
    if (aContent.isEmpty())
        return false;
    const drawinglayer::geometry::ViewInformation3D& rView
        = rContact.getViewInformation3D(aContent);
    return !isInFront(rView, seenByTheCamera(rView, rScene.GetTransform(), aContent).getMaxZ());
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
        maContentRange = aAllContentRange;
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

    const basegfx::B3DHomMatrix aOldTransform(mpViewInformation3D->getObjectTransformation());
    const double fOldFront(
        seenByTheCamera(*mpViewInformation3D, aOldTransform, maContentRange).getMaxZ());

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
            const basegfx::B3DRange aSeenBefore(
                seenByTheCamera(*mpViewInformation3D, mpScene->GetTransform(), aAllContentRange));
            const basegfx::B3DRange aSeenNow(
                seenByTheCamera(rNewView, mpScene->GetTransform(), aAllContentRange));
            const double fOldFrontNow(
                seenByTheCamera(rNewView, aOldTransform, maContentRange).getMaxZ());
            // the farther one of the old and the new front, as each of the two cameras sees it
            const double fPlaceBefore(std::min(fOldFront, aSeenBefore.getMaxZ()));
            const double fPlaceNow(std::min(fOldFrontNow, aSeenNow.getMaxZ()));
            if (!isInFront(*mpViewInformation3D, fPlaceBefore)
                || !isInFront(rNewView, aSeenNow.getMaxZ()))
                return;

            const PartInTheView aOld(partAt(*mpViewInformation3D, aSeenBefore, fPlaceBefore));
            const PartInTheView aNew(partAt(rNewView, aSeenNow, fPlaceNow));

            // The content fills the new view, so the size of that part in the view gives the size
            // of the whole view on the page. Rounding to the nearest number keeps the rectangle
            // from growing with each change.
            const tools::Rectangle aOldRect(mpScene->GetSnapRect());
            const double fWidth(aOldRect.getOpenWidth() * aOld.mfUnitX / aNew.mfUnitX);
            const double fHeight(aOldRect.getOpenHeight() * aOld.mfUnitY / aNew.mfUnitY);
            const double fLeft(aOldRect.Left() + aOldRect.getOpenWidth() * aOld.maMiddle.getX()
                               - fWidth * aNew.maMiddle.getX());
            const double fTop(aOldRect.Top() + aOldRect.getOpenHeight() * aOld.maMiddle.getY()
                              - fHeight * aNew.maMiddle.getY());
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

    if (!isInFront(*mpViewInformation3D, fOldFront)
        || !isInFront(*mpViewInformation3D,
                      seenByTheCamera(*mpViewInformation3D, mpScene->GetTransform(),
                                      aAllContentRange)
                          .getMaxZ()))
        return;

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

E3dSceneFitter::E3dSceneFitter(E3dScene& rScene, bool bKeepCamera)
    : mrScene(rScene)
    , maOldContent(static_cast<const sdr::contact::ViewContactOfE3dScene&>(rScene.GetViewContact())
                       .getAllContentRange3D())
    , mbHadPerspective(rScene.GetPerspective() == ProjectionType::Perspective)
    , mbKeepCamera(bKeepCamera)
    , mbWasReached(reachesTheCamera(rScene))
{
    // Undo runs this action last, so the scene gets its old frame and camera back at the end.
    SdrModel& rModel(mrScene.getSdrModelFromSdrObject());
    if (rModel.IsUndoEnabled())
        rModel.AddUndo(rModel.GetSdrUndoFactory().CreateUndoGeoObject(mrScene));
    moFrameUpdater.emplace(&mrScene, true);
}

E3dSceneFitter::~E3dSceneFitter()
{
    SdrModel& rModel(mrScene.getSdrModelFromSdrObject());
    const bool bUndo(rModel.IsUndoEnabled());
    bool bPlaceCamera(false);
    if (mrScene.GetPerspective() == ProjectionType::Perspective)
    {
        const bool bNewContent(maOldContent
                               != static_cast<const sdr::contact::ViewContactOfE3dScene&>(
                                      mrScene.GetViewContact())
                                      .getAllContentRange3D());
        if (!mbHadPerspective)
            bPlaceCamera = true;
        else if (mbKeepCamera)
            bPlaceCamera = mbWasReached || reachesTheCamera(mrScene)
                           || (bNewContent && mrScene.IsCameraTooNear());
        else
            bPlaceCamera = bNewContent;
    }
    if (bPlaceCamera)
    {
        // The camera is held by attributes, which the scene shares with the objects inside it.
        if (bUndo)
            rModel.AddUndo(rModel.GetSdrUndoFactory().CreateUndoAttrObject(mrScene));
        mrScene.PlaceCameraForContent();
    }

    moFrameUpdater.reset();

    // Redo runs this action last, so the scene gets its new frame and camera back at the end.
    if (bUndo)
        rModel.AddUndo(rModel.GetSdrUndoFactory().CreateUndoGeoObject(mrScene));

    if (bPlaceCamera)
    {
        mrScene.SetChanged();
        mrScene.BroadcastObjectChange();
    }
}

/* vim:set shiftwidth=4 softtabstop=4 expandtab: */
