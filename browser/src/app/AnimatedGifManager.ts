/* -*- js-indent-level: 8 -*- */

/*
 * Copyright the Collabora Office contributors.
 *
 * SPDX-License-Identifier: MPL-2.0
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/*
 * AnimatedGifManager plays the selected animated images (for example animated
 * GIFs) over the document while editing. The tiles show the first frame of
 * every animated image, so the ones not selected stand still at it, in their
 * place in the stacking order.
 */

class AnimatedGifManager {
	private _map: any;

	private _overlays = new ShapeOverlaySet<GifInfo, AnimatedGifSection>(
		/*_create:*/ (gif) => {
			const section = new AnimatedGifSection(
				'AnimatedGif-' + String(gif.id),
				[gif.x, gif.y, gif.width, gif.height],
				gif.url,
			);
			section.mirror = gif.mirror ?? 0;
			return section;
		},
		/*_keeps:*/ (section, gif) => section.getUrl() === gif.url,
		/*_update:*/ (section, gif) => {
			const mirror = gif.mirror ?? 0;
			if (section.mirror === mirror) return false;
			section.mirror = mirror;
			return true;
		},
	);
	private _presentationInfo: any = null;
	// The last state of each flip command: 'true', 'false' or 'disabled'.
	private _flipStates: Map<string, string> = new Map();

	constructor(map: any) {
		this._map = map;
		map.on('docloaded', this._onDocLoaded, this);
		map.on('presentationinfo', this._onPresentationInfo, this);
		map.on('updateparts', this._onUpdateParts, this);
		map.on('zoomend', this._onZoomEnd, this);
		map.on('animatedimages', this._onAnimatedImages, this);
		map.on('commandstatechanged', this._onCommandStateChanged, this);
		app.events.on('contextchange', this._onContextChange.bind(this));
		app.events.on(
			'graphicselectionchanged',
			this._onGraphicSelectionChanged.bind(this),
		);
	}

	// Ask for the presentation info on load so animated images already in the
	// file start playing without a prior edit.
	private _onDocLoaded() {
		const docType = this._map.getDocType();
		if (
			(docType === 'presentation' || docType === 'drawing') &&
			app.socket.connected()
		) {
			app.socket.sendMessage('getpresentationinfo');
		}
	}

	// A text document lists the animated images of the selection when asked. The selection is
	// reported again after each move or resize of the image, so the list is asked for again then.
	public onGraphicSelectionMessage() {
		if (this._map.getDocType() !== 'text') return;
		const extraInfo = GraphicSelection.extraInfo;
		if (
			GraphicSelection.selectedObjectIDs.length > 0 &&
			extraInfo &&
			extraInfo.graphicExtension === 'gif'
		) {
			app.socket.sendMessage('commandvalues command=.uno:AnimatedImages');
			return;
		}
		this._overlays.reconcile([]);
	}

	// A flip of the image turns the state of a flip command between 'true' and 'false' but keeps
	// the selection, so the list is asked for again then. The state turns from 'disabled' to
	// 'false' when an image gets selected, and the selection itself brings the list then.
	private _onCommandStateChanged(event: any) {
		const commandName = event.commandName;
		if (
			commandName !== '.uno:FlipHorizontal' &&
			commandName !== '.uno:FlipVertical'
		)
			return;
		const state = String(event.state);
		const previous = this._flipStates.get(commandName);
		this._flipStates.set(commandName, state);
		const isFlipState = (value: string | undefined) =>
			value === 'true' || value === 'false';
		if (
			!this._overlays.isEmpty() &&
			isFlipState(previous) &&
			isFlipState(state) &&
			previous !== state
		)
			this.onGraphicSelectionMessage();
	}

	// The list can arrive after the selection moved on, so only the images still selected play.
	private _onAnimatedImages(event: { images: GifInfo[] }) {
		const selected = GraphicSelection.selectedObjectIDs;
		const images = event.images || [];
		this._overlays.reconcile(
			images.filter((image) => selected.includes(image.id)),
		);
	}

	private _onPresentationInfo(info: any) {
		this._presentationInfo = info;
		this._reconcileCurrentPart();
	}

	private _onUpdateParts() {
		this._reconcileCurrentPart();
	}

	private _onContextChange() {
		this._reconcileCurrentPart();
	}

	private _onGraphicSelectionChanged() {
		this._reconcileCurrentPart();
	}

	// Picks the selected gifs of the part on screen out of the stored
	// presentation info and brings the overlays in line with them.
	private _reconcileCurrentPart() {
		if (!this._presentationInfo || !this._presentationInfo.slides) return;
		const slide = ShapeOverlaySet.slideOnScreen(
			this._map,
			this._presentationInfo,
		);
		const gifs: GifInfo[] = (slide && slide.gifs) || [];
		const selected = GraphicSelection.selectedObjectIDs;
		this._overlays.reconcile(gifs.filter((gif) => selected.includes(gif.id)));
	}

	// The twip-to-pixel scale changes with zoom, so recompute every overlay's
	// position and size from its stored rectangle.
	private _onZoomEnd() {
		this._overlays.placeAgain();
	}
}
