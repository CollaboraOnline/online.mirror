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

/*
 * Notebookbar.ImpressObject3DTab.ts
 *
 * The "3D" tab of a presentation, shown next to the Shape tab while a 3D scene or an object
 * inside it is selected.
 */

class ImpressObject3DTab implements NotebookbarTab {
	public getName(): string {
		return 'Object3D';
	}

	public getEntry(): NotebookbarTabEntry {
		return {
			id: 'Object3D-tab-label',
			text: _('3D'),
			name: this.getName(),
			context: '3DObject',
			accessibility: {
				focusBack: false,
				combination: 'TH',
				de: null,
			} as NotebookbarAccessibilityDescriptor,
		} as NotebookbarTabEntry;
	}

	public getContent(): NotebookbarTabContent {
		const content = [this.getEffectsGroup()];

		return content as NotebookbarTabContent;
	}

	// The dialog with the geometry, shading, illumination, textures and material of the
	// selected 3D objects.
	private getEffectsGroup(): any {
		return {
			type: 'overflowgroup',
			id: 'object3d-effects',
			name: _('Effects'),
			icon: 'lc_view3d.svg',
			accessibility: { focusBack: true, combination: 'EF', de: null },
			children: [
				{
					id: 'object3d-effects-dialog',
					type: 'bigtoolitem',
					text: _UNO('.uno:Window3D', 'presentation'),
					command: '.uno:Window3D',
					icon: 'lc_view3d.svg',
					accessibility: { focusBack: true, combination: 'ED', de: null },
				},
			],
		};
	}
}

JSDialog.ImpressObject3DTab = new ImpressObject3DTab();
