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
	A setting of the selected 3D objects that the tab shows in a number field or on a slider. The
	objects of the slide carry it in the 3D primitive of each extruded or rotated object.
*/
interface Object3DSetting {
	/// The field of the 3D primitive: a fraction where 1 is 100 percent, an angle in radians, a
	/// length in hundredths of a millimetre, or a number of segments.
	field:
		| 'diagonal'
		| 'backScale'
		| 'rotation'
		| 'depth'
		| 'horizontalSegments'
		| 'verticalSegments';
	/// The message that sets the value, with the ids of the objects and the value.
	message: string;
	/// The name of the value in the message.
	valueName: 'percent' | 'angle' | 'depth' | 'segments';
	/// Whether the tab shows the setting on a slider, with no number and no unit. It shows it in
	/// a number field where this is not set.
	slider?: boolean;
	/// The unit, the smallest and the largest value and the step of the field, in the numbers it
	/// shows.
	scale: () => Object3DScale;
	/// The number the field shows for the value of the 3D primitive.
	shown: (value: number) => number;
	/// The whole number the message carries for the number the field shows.
	sent: (shown: number) => number;
	/// A typed number with only the decimals that the message carries.
	kept: (typed: number) => number;
	/// Whether that kind of 3D primitive has the setting. The field and its label hide while
	/// none of the selected objects has it.
	belongsTo: (primitive: cool.Primitive3D) => boolean;
	/// Whether the setting changes nothing on a 3D primitive that has it, as the primitive is
	/// now. The field turns off while that is so for all of the selected objects.
	idleOn?: (primitive: cool.Primitive3D) => boolean;
	/// The label of the field, for the types of the 3D primitives that the field shows.
	label: (types: Set<string>) => string;
}

/// The unit a field of the tab shows next to its number, the smallest and the largest number and
/// the step.
interface Object3DScale {
	unit: string;
	min: number;
	max: number;
	step: number;
}

/// What a field of the tab shows: nothing to change, one value, or several different ones, and the
/// label under the field. A hidden field shows neither.
interface Object3DState {
	enabled: boolean;
	hidden: boolean;
	value: number | null;
	unit: string;
	label: string;
}

class ImpressObject3DTab implements NotebookbarTab {
	/// The settings the fields of the tab show, by the id of the field. The extruded and rotated
	/// objects have the rounded edges and the scale. The rounded edges change something where one
	/// end is closed and the object has ends, so not on a rotated object that goes all round with
	/// no scale of its end. The scale is of the face that an extruded object turns to the viewer
	/// when it is made, and of the end of the turn of a rotated object. The sweep angle is how
	/// far a rotated object turns its outline, and the message carries it in tenths of a degree.
	/// It hides where no rotated object is selected. The depth is how far an extruded object
	/// reaches back, shown in the unit the sidebar measures lengths in. It hides where no
	/// extruded object is selected. The smoothness is the number of segments a rotated object
	/// turns its outline in, or a sphere has round its middle, from 2 to 256. It hides where
	/// neither is selected, and its label names the direction where a sphere is selected. The
	/// vertical smoothness is the number of segments a sphere has from its top to its bottom,
	/// from 2 to 256. It hides where no sphere is selected.
	private static readonly settings: Map<string, Object3DSetting> = new Map([
		[
			'object3d-edge-rounding',
			{
				field: 'diagonal',
				message: 'setobjectedgerounding',
				valueName: 'percent',
				scale: () => ({ unit: '%', min: 0, max: 100, step: 5 }),
				shown: (value: number) => Math.round(value * 100),
				sent: (shown: number) => Math.round(shown),
				kept: (typed: number) => Math.round(typed),
				belongsTo: (primitive: cool.Primitive3D) =>
					ImpressObject3DTab.isABody(primitive),
				idleOn: (primitive: cool.Primitive3D) =>
					!(primitive.closeFront || primitive.closeBack) ||
					cool.Scene3D.turnsAllRound(primitive),
				label: () => _('Rounded Edges'),
			},
		],
		[
			'object3d-back-scale',
			{
				field: 'backScale',
				message: 'setobjectbackscale',
				valueName: 'percent',
				scale: () => ({ unit: '%', min: 0, max: 10000, step: 5 }),
				shown: (value: number) => Math.round(value * 100),
				sent: (shown: number) => Math.round(shown),
				kept: (typed: number) => Math.round(typed),
				belongsTo: (primitive: cool.Primitive3D) =>
					ImpressObject3DTab.isABody(primitive),
				label: (types: Set<string>) =>
					types.size === 1 && types.has('lathe') ?
						_('End Scale')
					:	_('Top Scale'),
			},
		],
		[
			'object3d-sweep-angle',
			{
				field: 'rotation',
				message: 'setobjectsweepangle',
				valueName: 'angle',
				scale: () => ({ unit: '\u00b0', min: 0, max: 360, step: 5 }),
				shown: (value: number) => Math.round((value * 1800) / Math.PI) / 10,
				sent: (shown: number) => Math.round(shown * 10),
				kept: (typed: number) => Math.round(typed * 10) / 10,
				belongsTo: (primitive: cool.Primitive3D) => primitive.type === 'lathe',
				label: () => _('Sweep Angle'),
			},
		],
		[
			'object3d-depth',
			{
				field: 'depth',
				message: 'setobjectdepth',
				valueName: 'depth',
				scale: () => {
					const length = ImpressObject3DTab.lengthUnit();
					const most = 100000 / length.size;
					return {
						unit: length.unit,
						min: 0,
						max: Math.floor(most * length.places) / length.places,
						step: length.step,
					};
				},
				shown: (value: number) => {
					const length = ImpressObject3DTab.lengthUnit();
					return (
						Math.round((value / length.size) * length.places) / length.places
					);
				},
				sent: (shown: number) =>
					Math.round(shown * ImpressObject3DTab.lengthUnit().size),
				kept: (typed: number) => {
					const places = ImpressObject3DTab.lengthUnit().places;
					return Math.round(typed * places) / places;
				},
				belongsTo: (primitive: cool.Primitive3D) =>
					primitive.type === 'extrude',
				label: () => _('Depth'),
			},
		],
		[
			'object3d-smoothness',
			{
				field: 'horizontalSegments',
				message: 'setobjectsmoothness',
				valueName: 'segments',
				slider: true,
				scale: () => ({ unit: '', min: 2, max: 256, step: 1 }),
				shown: (value: number) => value,
				sent: (shown: number) => Math.round(shown),
				kept: (typed: number) => Math.round(typed),
				belongsTo: (primitive: cool.Primitive3D) =>
					primitive.type === 'lathe' || primitive.type === 'sphere',
				label: (types: Set<string>) =>
					types.has('sphere') ? _('Horizontal Smoothness') : _('Smoothness'),
			},
		],
		[
			'object3d-vertical-smoothness',
			{
				field: 'verticalSegments',
				message: 'setobjectverticalsmoothness',
				valueName: 'segments',
				slider: true,
				scale: () => ({ unit: '', min: 2, max: 256, step: 1 }),
				shown: (value: number) => value,
				sent: (shown: number) => Math.round(shown),
				kept: (typed: number) => Math.round(typed),
				belongsTo: (primitive: cool.Primitive3D) => primitive.type === 'sphere',
				label: () => _('Vertical Smoothness'),
			},
		],
	]);

	/// What each field shows now, by the id of the field, as last written to the page.
	private static readonly written: Map<string, string> = new Map();

	/// Whether a layouting task waits to write the fields.
	private static updatePending: boolean = false;

	/// The state of each setting, by its field, for the objects and the selection named in
	/// statesOf.
	private static states: Map<string, Object3DState> = new Map();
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
				visible: ImpressObject3DTab.hasGeometry(),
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

	// The shape of the selected extruded and rotated objects and spheres. The group hides with the
	// separator before it while none of the selected objects has a setting in it, as with a cube.
	private getGeometryGroup(): any {
		return {
			type: 'overflowgroup',
			id: 'object3d-geometry',
			name: _('Geometry'),
			icon: 'lc_view3d.svg',
			visible: ImpressObject3DTab.hasGeometry(),
			accessibility: { focusBack: true, combination: 'GE', de: null },
			children: [
				{
					id: 'object3d-geometry-fields',
					type: 'grid',
					children: [
						{
							id: 'object3d-edge-rounding',
							type: 'object3dfield',
							snapToStep: true,
							labelledBy: 'object3d-edge-rounding-label',
							accessibility: { focusBack: true, combination: 'RE', de: null },
							top: '0',
							left: '0',
						},
						{
							id: 'object3d-edge-rounding-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-edge-rounding'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-edge-rounding'),
							top: '1',
							left: '0',
						},
						{
							id: 'object3d-back-scale',
							type: 'object3dfield',
							snapToStep: true,
							labelledBy: 'object3d-back-scale-label',
							accessibility: { focusBack: true, combination: 'SC', de: null },
							top: '0',
							left: '1',
						},
						{
							id: 'object3d-back-scale-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-back-scale'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-back-scale'),
							top: '1',
							left: '1',
						},
						{
							id: 'object3d-depth',
							type: 'object3dfield',
							snapToStep: true,
							labelledBy: 'object3d-depth-label',
							accessibility: { focusBack: true, combination: 'DP', de: null },
							top: '0',
							left: '2',
						},
						{
							id: 'object3d-depth-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-depth'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-depth'),
							top: '1',
							left: '2',
						},
						{
							id: 'object3d-sweep-angle',
							type: 'object3dfield',
							snapToStep: true,
							labelledBy: 'object3d-sweep-angle-label',
							accessibility: { focusBack: true, combination: 'SW', de: null },
							top: '0',
							left: '3',
						},
						{
							id: 'object3d-sweep-angle-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-sweep-angle'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-sweep-angle'),
							top: '1',
							left: '3',
						},
						{
							id: 'object3d-smoothness',
							type: 'object3dslider',
							labelledBy: 'object3d-smoothness-label',
							accessibility: { focusBack: true, combination: 'SM', de: null },
							top: '0',
							left: '4',
						},
						{
							id: 'object3d-smoothness-label',
							type: 'fixedtext',
							cssClass: 'object3d-slider-label',
							text: ImpressObject3DTab.labelOf('object3d-smoothness'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-smoothness'),
							top: '1',
							left: '4',
						},
						{
							id: 'object3d-vertical-smoothness',
							type: 'object3dslider',
							labelledBy: 'object3d-vertical-smoothness-label',
							accessibility: { focusBack: true, combination: 'VS', de: null },
							top: '0',
							left: '5',
						},
						{
							id: 'object3d-vertical-smoothness-label',
							type: 'fixedtext',
							cssClass: 'object3d-slider-label',
							text: ImpressObject3DTab.labelOf('object3d-vertical-smoothness'),
							visible: !ImpressObject3DTab.hiddenOf(
								'object3d-vertical-smoothness',
							),
							top: '1',
							left: '5',
						},
					],
				},
			],
		};
	}

	/*
		Builds a number field of the tab. It shows the value of the selected 3D objects, and a
		value typed or stepped to goes to the engine for all of them.
	*/
	public static field(
		parentContainer: Element,
		data: any,
		builder: any,
	): boolean {
		const setting = ImpressObject3DTab.settings.get(data.id);
		if (!setting) return false;

		const scale = setting.scale();
		data.min = scale.min;
		data.max = scale.max;
		data.step = scale.step;
		data.unit = scale.unit;

		// The spin field reads the number from the text with a point for the decimals and
		// shows it with the decimal sign of the language.
		const state = ImpressObject3DTab.stateOf(setting);
		data.text = state.value !== null ? '' + state.value : '';
		data.enabled = state.enabled;
		data.visible = !state.hidden;
		ImpressObject3DTab.written.set(data.id, ImpressObject3DTab.keyOf(state));

		JSDialog.spinfieldControl(
			parentContainer,
			data,
			builder,
			function (
				_objectType: string,
				_eventType: string,
				container: any,
				value: string,
			) {
				const input = container.querySelector('input') as HTMLInputElement;
				const selected = GraphicSelection.selectedObjectIDs.join(',');
				const ids = input.dataset.typing ?? selected;
				delete input.dataset.typing;
				delete input.dataset.updateMissed;
				const typed = parseFloat(value);
				const shown = setting.kept(typed);
				if (!isNaN(typed)) ImpressObject3DTab.send(setting, shown, ids);

				// The value comes limited to the range of the field, and the field shows what
				// was sent. It shows the state where no number was typed, and where other
				// objects are selected by now.
				if (!isNaN(typed) && ids === selected)
					JSDialog._setSpinFieldValue(
						input,
						JSDialog._formatSpinFieldValue(shown, container._unit),
						shown,
					);
				else
					ImpressObject3DTab.write(
						data.id,
						setting,
						ImpressObject3DTab.stateOf(setting),
					);
			},
		);

		// A number that is being typed keeps its place until it is sent or the field is left. The
		// mark for it holds the ids of the objects that were selected when the typing began, and
		// the number goes to them.
		const spinfield = parentContainer.querySelector(
			'#' + data.id + '-input',
		) as HTMLInputElement | null;
		spinfield?.addEventListener('input', () => {
			spinfield.dataset.typing ??= GraphicSelection.selectedObjectIDs.join(',');
		});
		spinfield?.addEventListener('blur', () => {
			delete spinfield.dataset.typing;
			ImpressObject3DTab.writeMissed(data.id, setting, spinfield);
		});
		return false;
	}

	/*
		Builds a slider of the tab, with the number it is at on its right. It shows the value of
		the selected 3D objects. The value the thumb is let go at goes to the engine for all of
		them, as one undo step, and so does the value a run of key presses ends at.
	*/
	public static slider(
		parentContainer: Element,
		data: any,
		builder: any,
	): boolean {
		const setting = ImpressObject3DTab.settings.get(data.id);
		if (!setting) return false;

		const state = ImpressObject3DTab.stateOf(setting);
		data.visible = !state.hidden;
		ImpressObject3DTab.written.set(data.id, ImpressObject3DTab.keyOf(state));

		// The holder carries the id of the setting and takes the place in the grid.
		const holder = window.L.DomUtil.create(
			'div',
			'object3d-slider',
			parentContainer,
		) as HTMLElement;
		holder.id = data.id;

		// The slider tells the builder of each step of a drag. The tab sends the value itself
		// when the thumb is let go, so the builder gets no call.
		const quiet = Object.create(builder);
		quiet.callback = () => {
			// the change listener below sends the value
		};
		const scale = setting.scale();
		JSDialog.slider(
			holder,
			{
				...data,
				id: data.id + '-input',
				min: scale.min,
				max: scale.max,
				step: scale.step,
				value: state.value ?? scale.min,
				enabled: state.enabled,
			},
			quiet,
		);
		const slider = holder.querySelector('input') as HTMLInputElement | null;
		if (!slider) return false;

		// The number repeats the value of the slider, which tells it to a screen reader itself.
		const number = window.L.DomUtil.create(
			'span',
			'object3d-slider-number',
			holder,
		) as HTMLElement;
		number.setAttribute('aria-hidden', 'true');
		number.textContent = slider.value;

		// The value goes to the objects that were selected when the thumb began to move.
		let movedFor: string | null = null;
		slider.addEventListener('input', () => {
			number.textContent = slider.value;
			movedFor ??= GraphicSelection.selectedObjectIDs.join(',');
		});
		const sendValue = () => {
			const selected = GraphicSelection.selectedObjectIDs.join(',');
			const ids = movedFor ?? selected;
			movedFor = null;
			ImpressObject3DTab.send(setting, Number(slider.value), ids);
			// The answer of the engine brings the value back to the slider, unless other objects
			// are selected by now.
			if (ids === selected) delete slider.dataset.updateMissed;
			else
				ImpressObject3DTab.write(
					data.id,
					setting,
					ImpressObject3DTab.stateOf(setting),
				);
		};

		// The change event of a drag comes right after the release, so a layouting task sees
		// whether the drag sent a value.
		slider.addEventListener('pointerdown', () => {
			const released = () => {
				window.removeEventListener('pointerup', released, true);
				window.removeEventListener('pointercancel', released, true);
				app.layoutingService.appendLayoutingTask(() => {
					if (slider.dataset.keysPending === undefined) movedFor = null;
					ImpressObject3DTab.writeMissed(data.id, setting, slider);
				});
			};
			window.addEventListener('pointerup', released, true);
			window.addEventListener('pointercancel', released, true);
		});

		// A key moves the thumb at once. The value goes to the engine when no key has moved it
		// for a moment, or when the slider loses the focus, and until then the thumb keeps its
		// place.
		let keyed = false;
		let keysTimer: ReturnType<typeof setTimeout> | null = null;
		const forgetKeyedValue = (): boolean => {
			if (keysTimer === null) return false;
			app.timerRegistry.clearTimeout(keysTimer);
			keysTimer = null;
			delete slider.dataset.keysPending;
			return true;
		};
		const sendKeyedValue = () => {
			if (forgetKeyedValue()) sendValue();
		};
		slider.addEventListener('keydown', () => {
			keyed = true;
		});
		slider.addEventListener('keyup', () => {
			keyed = false;
		});
		slider.addEventListener('pointerdown', () => {
			keyed = false;
		});
		slider.addEventListener('blur', sendKeyedValue);
		slider.addEventListener('change', () => {
			if (slider.disabled) return;
			if (!keyed) {
				forgetKeyedValue();
				sendValue();
				return;
			}
			slider.dataset.keysPending = '';
			if (keysTimer !== null) app.timerRegistry.clearTimeout(keysTimer);
			keysTimer = app.timerRegistry.setTimeout(
				'object3d-slider-keys',
				sendKeyedValue,
				400,
			);
		});
		return false;
	}

	/// The label of a field for the selection now.
	private static labelOf(id: string): string {
		const setting = ImpressObject3DTab.settings.get(id);
		return setting ? ImpressObject3DTab.stateOf(setting).label : '';
	}

	/// Whether a field and its label are hidden for the selection now.
	private static hiddenOf(id: string): boolean {
		const setting = ImpressObject3DTab.settings.get(id);
		return setting ? ImpressObject3DTab.stateOf(setting).hidden : false;
	}

	/// Whether a selected object has any of the settings.
	private static hasGeometry(): boolean {
		return Array.from(ImpressObject3DTab.settings.values()).some(
			(setting) => !ImpressObject3DTab.stateOf(setting).hidden,
		);
	}

	/// Shows the values of the selection in the fields of the tab, and their labels, where they
	/// changed, and hides the group of the fields while all of them are hidden. The page changes in
	/// a layouting task.
	public static follow(): void {
		if (ImpressObject3DTab.updatePending) return;
		let changed = false;
		ImpressObject3DTab.settings.forEach((setting, id) => {
			if (!document.getElementById(id)) return;
			if (ImpressObject3DTab.isStale(id, ImpressObject3DTab.stateOf(setting)))
				changed = true;
		});
		if (!changed) return;

		ImpressObject3DTab.updatePending = true;
		app.layoutingService.appendLayoutingTask(() => {
			ImpressObject3DTab.updatePending = false;
			ImpressObject3DTab.settings.forEach((setting, id) => {
				const state = ImpressObject3DTab.stateOf(setting);
				if (ImpressObject3DTab.isStale(id, state))
					ImpressObject3DTab.write(id, setting, state);
			});
			const hidden = !ImpressObject3DTab.hasGeometry();
			for (const id of ['object3d-effects-break', 'object3d-geometry'])
				document.getElementById(id)?.classList.toggle('hidden', hidden);
		});
	}

	/// Whether the field or its label shows something else than the state.
	private static isStale(id: string, state: Object3DState): boolean {
		return (
			ImpressObject3DTab.written.get(id) !== ImpressObject3DTab.keyOf(state) ||
			document.getElementById(id + '-label')?.textContent !== state.label
		);
	}

	/// Shows the state in a field or on a slider that kept its number while the state changed.
	private static writeMissed(
		id: string,
		setting: Object3DSetting,
		input: HTMLInputElement,
	): void {
		if (input.dataset.updateMissed === undefined) return;
		ImpressObject3DTab.write(id, setting, ImpressObject3DTab.stateOf(setting));
	}

	/// Sets the value the field shows on the objects of those ids, a comma separated list.
	private static send(
		setting: Object3DSetting,
		shown: number,
		ids: string,
	): void {
		if (!ids) return;

		ChangeOutbox.sendEverythingAhead();
		const value = setting.valueName + '=' + setting.sent(shown);
		app.socket.sendMessage(setting.message + ' ids=' + ids + ' ' + value);
	}

	/*
		The value of the setting on the objects that are selected or lie in a selected scene. The
		field is hidden where none of them has the setting, off where it changes nothing on those
		that have it, and empty where they differ.
	*/
	private static stateOf(setting: Object3DSetting): Object3DState {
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
		const types: Set<string> = new Set();
		if (data && selected.length) {
			for (const id of data.order) {
				const primitive = data.objects.get(id)?.primitives3D?.[0];
				if (
					!primitive ||
					!setting.belongsTo(primitive) ||
					!selected.some((holder: number) =>
						cool.Scene3D.liesIn(data, id, holder),
					)
				)
					continue;
				types.add(primitive.type);
				if (setting.idleOn?.(primitive)) continue;
				values.add(setting.shown(primitive[setting.field] ?? 0));
			}
		}

		const state: Object3DState = {
			enabled: values.size > 0,
			hidden: types.size === 0,
			value:
				values.size === 1 ? (values.values().next().value as number) : null,
			unit: setting.scale().unit,
			label: setting.label(types),
		};
		ImpressObject3DTab.states.set(setting.field, state);
		return state;
	}

	/// Whether the primitive is an extruded or a rotated object.
	private static isABody(primitive: cool.Primitive3D): boolean {
		return primitive.type === 'extrude' || primitive.type === 'lathe';
	}

	/*
		How the tab shows a length: in the unit the sidebar measures positions and sizes in, with
		the size of that unit in hundredths of a millimetre, the step of a field, and the power
		of ten a value is rounded with to the decimals the field shows.
	*/
	private static lengthUnit(): {
		unit: string;
		size: number;
		step: number;
		places: number;
	} {
		const unit = ClassicCreateContext.lengthUnit();
		if (unit === 'inch')
			return { unit: '"', size: 2540, step: 0.1, places: 100 };
		return { unit: 'cm', size: 1000, step: 0.1, places: 100 };
	}

	/// What a field shows for the state, with the objects it shows it for, so a field is written
	/// again when other objects are selected.
	private static keyOf(state: Object3DState): string {
		return (
			(state.hidden ? 'hidden:'
			: state.enabled ? 'on:'
			: 'off:') +
			(state.value ?? '') +
			':' +
			state.unit +
			':' +
			(ImpressObject3DTab.statesOf?.selected ?? '')
		);
	}

	private static write(
		id: string,
		setting: Object3DSetting,
		state: Object3DState,
	): void {
		if (setting.slider) {
			ImpressObject3DTab.writeSlider(id, setting, state);
			return;
		}

		const container = document.getElementById(id) as any;
		const spinfield = container?.querySelector(
			'input',
		) as HTMLInputElement | null;
		if (!container || !spinfield) return;

		ImpressObject3DTab.written.set(id, ImpressObject3DTab.keyOf(state));
		const scale = setting.scale();
		container._unit = scale.unit;
		container._max = scale.max;
		container._step = scale.step;
		// A field that turns off drops the number that was being typed.
		if (!state.enabled) delete spinfield.dataset.typing;
		if (spinfield.dataset.typing !== undefined)
			spinfield.dataset.updateMissed = '';
		else {
			delete spinfield.dataset.updateMissed;
			const text =
				state.value !== null ?
					JSDialog._formatSpinFieldValue(state.value, container._unit)
				:	'';
			JSDialog._setSpinFieldValue(spinfield, text, state.value ?? undefined);
		}

		// the input and its step buttons follow the disabled state of the container
		if (state.enabled) container.removeAttribute('disabled');
		else container.setAttribute('disabled', 'true');

		container.classList.toggle('hidden', state.hidden);
		ImpressObject3DTab.writeLabel(id, state);
	}

	/// Shows the state on a slider and its number. A thumb that is held, or that keys moved to a
	/// value the engine does not have yet, keeps its place.
	private static writeSlider(
		id: string,
		setting: Object3DSetting,
		state: Object3DState,
	): void {
		const holder = document.getElementById(id);
		const slider = holder?.querySelector('input') as HTMLInputElement | null;
		if (!holder || !slider) return;

		ImpressObject3DTab.written.set(id, ImpressObject3DTab.keyOf(state));
		if (
			slider.dataset.thumbHeld === undefined &&
			slider.dataset.keysPending === undefined
		) {
			delete slider.dataset.updateMissed;
			slider.value = String(state.value ?? setting.scale().min);
			const number = holder.querySelector('.object3d-slider-number');
			if (number) number.textContent = slider.value;
		} else slider.dataset.updateMissed = '';
		slider.disabled = !state.enabled;
		holder.classList.toggle('hidden', state.hidden);
		ImpressObject3DTab.writeLabel(id, state);
	}

	/// Shows the label of the field and hides it with the field.
	private static writeLabel(id: string, state: Object3DState): void {
		const label = document.getElementById(id + '-label');
		if (!label) return;
		if (label.textContent !== state.label) label.textContent = state.label;
		label.classList.toggle('hidden', state.hidden);
	}
}

JSDialog.ImpressObject3DTab = new ImpressObject3DTab();
JSDialog.Object3DField = ImpressObject3DTab.field;
JSDialog.Object3DSlider = ImpressObject3DTab.slider;
