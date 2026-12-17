/* -*- js-indent-level: 8; fill-column: 100 -*- */

/*
 * Copyright the Collabora Office contributors.
 *
 * SPDX-License-Identifier: MPL-2.0
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/// A shape as the presentation info lists it: its id and its box in twips.
interface ShapeBox {
	id: number;
	x: number;
	y: number;
	width: number;
	height: number;
}

/// A section laid over one shape. It is placed from the shape's box in twips.
interface ShapeOverlay extends CanvasSectionObject {
	getTwipRectangle(): number[];
	updateTwipRectangle(twipRectangle: number[]): void;
}

/*
	The overlays of some shapes of the slide on screen, one for each shape, found by the shape's
	id. An overlay is placed from its shape's box in twips, so it is placed again when the zoom
	changes the twip to pixel scale.
*/
class ShapeOverlaySet<Shape extends ShapeBox, Overlay extends ShapeOverlay> {
	private _overlays: Map<number, Overlay> = new Map();

	/*
		create makes the overlay of a shape. keeps says whether an overlay still shows its shape,
		so it is only moved rather than made again. update brings the other properties of a kept
		overlay in line with its shape, and says whether one of them changed.
	*/
	constructor(
		private readonly _create: (shape: Shape) => Overlay,
		private readonly _keeps: (overlay: Overlay, shape: Shape) => boolean,
		private readonly _update: (
			overlay: Overlay,
			shape: Shape,
		) => boolean = () => false,
	) {}

	/*
		The slide on screen as the presentation info lists it, or null. The info lists the slides
		of the normal view. The master and notes views show other pages under the same part
		numbers, so they have no slide here.
	*/
	public static slideOnScreen(map: any, presentationInfo: any): any {
		// TODO: this doesn't account for readonly or mobile views yet.
		const docLayer = map._docLayer;
		const part = docLayer ? docLayer._selectedPart : 0;
		const normalView =
			!app.activeDocument || app.activeDocument.isModeActive(0);
		return normalView ? (presentationInfo.slides[part] ?? null) : null;
	}

	public isEmpty(): boolean {
		return this._overlays.size === 0;
	}

	/// Keeps one overlay for each of the shapes, and none for any other shape.
	public reconcile(shapes: Shape[]): void {
		const wanted = new Set<number>();
		let changed = false;

		for (const shape of shapes) {
			wanted.add(shape.id);
			const rectangle = [shape.x, shape.y, shape.width, shape.height];
			const existing = this._overlays.get(shape.id);

			if (existing && this._keeps(existing, shape)) {
				if (this._update(existing, shape)) changed = true;
				if (
					!ShapeOverlaySet.sameRectangle(existing.getTwipRectangle(), rectangle)
				) {
					existing.updateTwipRectangle(rectangle);
					changed = true;
				}
				continue;
			}

			if (existing) app.sectionContainer.removeSection(existing.name);
			const overlay = this._create(shape);
			this._overlays.set(shape.id, overlay);
			app.sectionContainer.addSection(overlay);
			changed = true;
		}

		for (const [id, overlay] of this._overlays) {
			if (wanted.has(id)) continue;
			app.sectionContainer.removeSection(overlay.name);
			this._overlays.delete(id);
			changed = true;
		}

		if (changed) app.sectionContainer.requestReDraw();
	}

	/// Places every overlay again from its shape's box, after the zoom changed.
	public placeAgain(): void {
		if (this.isEmpty()) return;
		for (const overlay of this._overlays.values())
			overlay.updateTwipRectangle(overlay.getTwipRectangle());
		app.sectionContainer.requestReDraw();
	}

	private static sameRectangle(a: number[], b: number[]): boolean {
		return a.length === b.length && a.every((value, i) => value === b[i]);
	}
}
