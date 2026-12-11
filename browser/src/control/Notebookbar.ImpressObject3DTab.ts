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

/*
	A setting of the selected 3D objects that the tab shows in percent. The objects of the slide
	carry it as a fraction in the 3D primitive of each extruded or rotated object.
*/
interface Object3DPercentSetting {
	/// The field of the 3D primitive, from 0 to 1.
	field: 'diagonal';
	/// The message that sets the value, with the ids of the objects and the percent.
	message: string;
}

/// What a percent field of the tab shows: nothing to change, one value, or several different ones.
interface Object3DPercentState {
	enabled: boolean;
	percent: number | null;
}

class ImpressObject3DTab implements NotebookbarTab {
	/// The settings the percent fields of the tab show, by the id of the field.
	private static readonly percentSettings: Map<string, Object3DPercentSetting> =
		new Map([
			[
				'object3d-edge-rounding',
				{ field: 'diagonal', message: 'setobjectedgerounding' },
			],
		]);

	/// What each percent field shows now, by the id of the field, as last written to the page.
	private static readonly written: Map<string, string> = new Map();

	/// Whether a layouting task waits to write the fields.
	private static updatePending: boolean = false;

	/// The state of each setting, by its field, for the objects and the selection named in
	/// statesOf.
	private static states: Map<string, Object3DPercentState> = new Map();
	private static statesOf: {
		data: cool.VectorPrimitivesData | undefined;
		version: number | undefined;
		selected: string;
	} | null = null;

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
		const content = [
			this.getEffectsGroup(),
			{
				id: 'object3d-effects-break',
				type: 'separator',
				orientation: 'vertical',
			} as SeparatorWidgetJSON,
			this.getGeometryGroup(),
		];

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

	// The shape of the selected extruded and rotated objects.
	private getGeometryGroup(): any {
		return {
			type: 'overflowgroup',
			id: 'object3d-geometry',
			name: _('Geometry'),
			icon: 'lc_view3d.svg',
			accessibility: { focusBack: true, combination: 'GE', de: null },
			children: [
				{
					id: 'object3d-geometry-fields',
					type: 'grid',
					children: [
						{
							id: 'object3d-edge-rounding',
							type: 'object3dpercent',
							min: 0,
							max: 100,
							step: 5,
							unit: '%',
							labelledBy: 'object3d-edge-rounding-label',
							accessibility: { focusBack: true, combination: 'RE', de: null },
							top: '0',
							left: '0',
						},
						{
							id: 'object3d-edge-rounding-label',
							type: 'fixedtext',
							text: _('Rounded Edges'),
							top: '1',
							left: '0',
						},
					],
				},
			],
		};
	}

	/*
		Builds a percent field of the tab. It shows the value of the selected 3D objects, and a
		value typed or stepped to goes to the engine for all of them.
	*/
	public static percentField(
		parentContainer: Element,
		data: any,
		builder: any,
	): boolean {
		const setting = ImpressObject3DTab.percentSettings.get(data.id);
		if (!setting) return false;

		const state = ImpressObject3DTab.stateOf(setting);
		data.text = state.percent !== null ? state.percent + '%' : '';
		data.enabled = state.enabled;
		ImpressObject3DTab.written.set(data.id, ImpressObject3DTab.keyOf(state));

		JSDialog.spinfieldControl(
			parentContainer,
			data,
			builder,
			function (
				_objectType: string,
				_eventType: string,
				_object: unknown,
				value: string,
			) {
				const percent = parseInt(value, 10);
				if (isNaN(percent)) return;
				ImpressObject3DTab.send(setting, percent);
			},
		);
		return false;
	}

	/// Shows the values of the selection in the percent fields of the tab where they changed.
	/// The fields change in a layouting task.
	public static follow(): void {
		if (ImpressObject3DTab.updatePending) return;
		let changed = false;
		ImpressObject3DTab.percentSettings.forEach((setting, id) => {
			if (!document.getElementById(id)) return;
			const key = ImpressObject3DTab.keyOf(ImpressObject3DTab.stateOf(setting));
			if (ImpressObject3DTab.written.get(id) !== key) changed = true;
		});
		if (!changed) return;

		ImpressObject3DTab.updatePending = true;
		app.layoutingService.appendLayoutingTask(() => {
			ImpressObject3DTab.updatePending = false;
			ImpressObject3DTab.percentSettings.forEach((setting, id) =>
				ImpressObject3DTab.write(id, ImpressObject3DTab.stateOf(setting)),
			);
		});
	}

	/// Sets the value on the selected objects.
	private static send(setting: Object3DPercentSetting, percent: number): void {
		const ids = GraphicSelection.selectedObjectIDs;
		if (!ids.length) return;

		ChangeOutbox.sendEverythingAhead();
		app.socket.sendMessage(
			setting.message + ' ids=' + ids.join(',') + ' percent=' + percent,
		);
	}

	/*
		The value of the setting on the extruded and rotated objects that are selected or lie in
		a selected scene, with at least one end closed. The field is off where there is none of
		them, and empty where they differ.
	*/
	private static stateOf(
		setting: Object3DPercentSetting,
	): Object3DPercentState {
		const data = RenderGeometrySection.currentPart();
		const selected = GraphicSelection.selectedObjectIDs;
		const known = ImpressObject3DTab.statesOf;
		if (
			!known ||
			known.data !== data ||
			known.version !== data?.version ||
			known.selected !== selected.join(',')
		) {
			ImpressObject3DTab.states.clear();
			ImpressObject3DTab.statesOf = {
				data: data,
				version: data?.version,
				selected: selected.join(','),
			};
		}
		const kept = ImpressObject3DTab.states.get(setting.field);
		if (kept) return kept;

		const values: Set<number> = new Set();
		if (data && selected.length) {
			for (const id of data.order) {
				const primitive = data.objects.get(id)?.primitives3D?.[0];
				if (
					!primitive ||
					(primitive.type !== 'extrude' && primitive.type !== 'lathe') ||
					(!primitive.closeFront && !primitive.closeBack) ||
					!selected.some((holder: number) =>
						cool.Scene3D.liesIn(data, id, holder),
					)
				)
					continue;
				values.add(Math.round((primitive[setting.field] ?? 0) * 100));
			}
		}

		const state: Object3DPercentState =
			!values.size ? { enabled: false, percent: null }
			: values.size > 1 ? { enabled: true, percent: null }
			: { enabled: true, percent: values.values().next().value as number };
		ImpressObject3DTab.states.set(setting.field, state);
		return state;
	}

	private static keyOf(state: Object3DPercentState): string {
		return (state.enabled ? 'on:' : 'off:') + (state.percent ?? '');
	}

	private static write(id: string, state: Object3DPercentState): void {
		const container = document.getElementById(id) as any;
		const spinfield = container?.querySelector(
			'input',
		) as HTMLInputElement | null;
		if (!container || !spinfield) return;

		ImpressObject3DTab.written.set(id, ImpressObject3DTab.keyOf(state));
		if (state.percent !== null)
			JSDialog._setSpinFieldValue(
				spinfield,
				JSDialog._formatSpinFieldValue(state.percent, container._unit),
				state.percent,
			);
		else JSDialog._setSpinFieldValue(spinfield, '', undefined);

		// the input and its step buttons follow the disabled state of the container
		if (state.enabled) container.removeAttribute('disabled');
		else container.setAttribute('disabled', 'true');
	}
}

JSDialog.ImpressObject3DTab = new ImpressObject3DTab();
JSDialog.Object3DPercentField = ImpressObject3DTab.percentField;
