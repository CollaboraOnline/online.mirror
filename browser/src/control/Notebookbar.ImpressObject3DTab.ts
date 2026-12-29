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
	A setting of the selected 3D objects. The objects of the slide carry it in the 3D primitive of
	each object, or in the 3D scene the object lies in.
*/
interface Object3DSetting {
	/// The message that sets the value, with the ids of the objects and the value.
	message: string;
	/// The name of the value in the message. A setting with sentAs has none.
	valueName?:
		| 'percent'
		| 'angle'
		| 'depth'
		| 'segments'
		| 'kind'
		| 'enabled'
		| 'direction'
		| 'elevation'
		| 'color';
	/// What the message carries for the value, where that is not just the value after its name.
	sentAs?: (value: number) => string;
	/// Whether the setting is one of the light that the tab shows. The message names that light
	/// before the value.
	ofTheLight?: boolean;
	/// The number the tab shows for a 3D primitive that lies in that scene.
	shown: (primitive: cool.Primitive3D, scene?: cool.Scene3DView) => number;
	/// Whether that kind of 3D primitive has the setting.
	belongsTo: (primitive: cool.Primitive3D) => boolean;
	/// Whether the setting changes nothing on a 3D primitive that has it, as the primitive and
	/// its scene are now. The setting turns off while that is so for all of the selected objects.
	idleOn?: (primitive: cool.Primitive3D, scene?: cool.Scene3DView) => boolean;
	/// The unit, the smallest and the largest value and the step of a number, in the numbers the
	/// tab shows. A setting that is no number has none.
	scale?: () => Object3DScale;
	/// The name shown with a number, for the types of the 3D primitives that the tab shows.
	label?: (types: Set<string>) => string;
}

/*
	A setting that the tab shows in a number field or on a slider. The field and its label hide while
	none of the selected objects has the setting.
*/
interface Object3DNumber extends Object3DSetting {
	/// Whether the tab shows the setting on a slider, with no number and no unit. It shows it in
	/// a number field where this is not set.
	slider?: boolean;
	/// Whether the setting belongs to the light of the 3D scene. It belongs to the geometry of the
	/// objects where this is not set.
	ofTheScene?: boolean;
	scale: () => Object3DScale;
	/// The whole number the message carries for the number the field shows.
	sent: (shown: number) => number;
	/// A typed number with only the decimals that the message carries.
	kept: (typed: number) => number;
	label: (types: Set<string>) => string;
}

/// The groups with the settings of the fill and of the line, which work the same for all kinds of
/// objects.
interface Object3DFillAndLine {
	area: any;
	line: any;
}

/*
	A setting that the tab shows in a dropdown list. Its value is the place of the choice in the
	list, or -1 where an object has something that is not in the list. The list is empty then.
*/
interface Object3DList extends Object3DSetting {
	/// The names of the choices.
	choices: () => string[];
}

/// How a 3D object looks under light. The colors are red, green and blue in one number.
interface Object3DMaterial {
	name: () => string;
	/// the fill, or not set for a material that leaves each object its own color
	color?: number;
	/// what the surface shows without any light
	emission: number;
	/// the highlight on the surface, and how small and sharp it is, from 0 to 128
	specular: number;
	intensity: number;
}

/// The unit a field of the tab shows next to its number, the smallest and the largest number and
/// the step.
interface Object3DScale {
	unit: string;
	min: number;
	max: number;
	step: number;
}

/// What the tab shows of a setting: nothing to change, one value, or several different ones, and the
/// name shown with a number. A hidden field shows neither.
interface Object3DState {
	enabled: boolean;
	hidden: boolean;
	value: number | null;
	unit: string;
	label: string;
}

/// What the sphere of the tab shows: the lights that are on, the number of the one that the tab
/// shows, the color of the light from all sides, and all of that as a text to compare.
interface Object3DLights {
	lights: cool.SphereLight[];
	chosen: number;
	ambient: string;
	key: string;
}

class ImpressObject3DTab implements NotebookbarTab {
	/// The settings the fields of the tab show, by the id of the field. The extruded and rotated
	/// objects have the rounded edges and the scale. The rounded edges change something where one
	/// end is closed and the object has ends, so not on a rotated object that goes all round with
	/// no scale of its end. The scale is of the face that an extruded object turns to the viewer
	/// when it is made, and of the end of the turn of a rotated object. The sweep angle is how far
	/// a rotated object turns its outline, and the message carries it in tenths of a degree. It
	/// hides where no rotated object is selected. The depth is how far an extruded object reaches
	/// back, shown in the unit the sidebar measures lengths in. It hides where no extruded object
	/// is selected. The smoothness is the number of segments a rotated object turns its outline in,
	/// or a sphere has round its middle, from 2 to 256. It hides where neither is selected, and its
	/// label names the direction where a sphere is selected. The vertical smoothness is the number
	/// of segments a sphere has from its top to its bottom, from 2 to 256. It hides where no sphere
	/// is selected. The direction and the elevation say where the light that the tab shows comes
	/// from, and the messages carry them in tenths of a degree. The direction goes round the
	/// vertical: the slider shows 0 for a light from the viewer, up to 180 to the right and down to
	/// -179 to the left, and the message carries 0 to 3600 to the right. A light from straight
	/// above or below has none. The brightness is the light that falls on the scene from all sides,
	/// in percent. The message carries it as a gray, so the objects keep their own colors in it.
	private static readonly settings: Map<string, Object3DNumber> = new Map([
		[
			'object3d-edge-rounding',
			{
				message: 'setobjectedgerounding',
				valueName: 'percent',
				scale: () => ({ unit: '%', min: 0, max: 100, step: 5 }),
				shown: (primitive: cool.Primitive3D) =>
					Math.round((primitive.diagonal ?? 0) * 100),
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
				message: 'setobjectbackscale',
				valueName: 'percent',
				scale: () => ({ unit: '%', min: 0, max: 10000, step: 5 }),
				shown: (primitive: cool.Primitive3D) =>
					Math.round((primitive.backScale ?? 0) * 100),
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
				message: 'setobjectsweepangle',
				valueName: 'angle',
				scale: () => ({ unit: '\u00b0', min: 0, max: 360, step: 5 }),
				shown: (primitive: cool.Primitive3D) =>
					Math.round(((primitive.rotation ?? 0) * 1800) / Math.PI) / 10,
				sent: (shown: number) => Math.round(shown * 10),
				kept: (typed: number) => Math.round(typed * 10) / 10,
				belongsTo: (primitive: cool.Primitive3D) => primitive.type === 'lathe',
				label: () => _('Sweep Angle'),
			},
		],
		[
			'object3d-depth',
			{
				message: 'setobjectdepth',
				valueName: 'depth',
				scale: () => ImpressObject3DTab.lengthScale(0, 100000),
				shown: (primitive: cool.Primitive3D) =>
					ImpressObject3DTab.shownLength(primitive.depth ?? 0),
				sent: ImpressObject3DTab.sentLength,
				kept: ImpressObject3DTab.keptLength,
				belongsTo: (primitive: cool.Primitive3D) =>
					primitive.type === 'extrude',
				label: () => _('Depth'),
			},
		],
		[
			'object3d-smoothness',
			{
				message: 'setobjectsmoothness',
				valueName: 'segments',
				slider: true,
				scale: () => ({ unit: '', min: 2, max: 256, step: 1 }),
				shown: (primitive: cool.Primitive3D) =>
					primitive.horizontalSegments ?? 0,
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
				message: 'setobjectverticalsmoothness',
				valueName: 'segments',
				slider: true,
				scale: () => ({ unit: '', min: 2, max: 256, step: 1 }),
				shown: (primitive: cool.Primitive3D) => primitive.verticalSegments ?? 0,
				sent: (shown: number) => Math.round(shown),
				kept: (typed: number) => Math.round(typed),
				belongsTo: (primitive: cool.Primitive3D) => primitive.type === 'sphere',
				label: () => _('Vertical Smoothness'),
			},
		],
		[
			'object3d-light-direction',
			{
				message: 'setobjectlightplace',
				valueName: 'direction',
				ofTheScene: true,
				ofTheLight: true,
				slider: true,
				scale: () => ({ unit: '', min: -179, max: 180, step: 1 }),
				shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) => {
					const { direction } = ImpressObject3DTab.placeOfLight(scene);
					return direction > 180 ? direction - 360 : direction;
				},
				sent: (shown: number) => Math.round(((shown + 360) % 360) * 10),
				kept: (typed: number) => Math.round(typed * 10) / 10,
				belongsTo: () => true,
				idleOn: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					!ImpressObject3DTab.lightOf(scene)?.on ||
					Math.abs(ImpressObject3DTab.placeOfLight(scene).elevation) === 90,
				label: () => _('Direction'),
			},
		],
		[
			'object3d-light-elevation',
			{
				message: 'setobjectlightplace',
				valueName: 'elevation',
				ofTheScene: true,
				ofTheLight: true,
				slider: true,
				scale: () => ({ unit: '', min: -90, max: 90, step: 1 }),
				shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					ImpressObject3DTab.placeOfLight(scene).elevation,
				sent: (shown: number) => Math.round(shown * 10),
				kept: (typed: number) => Math.round(typed * 10) / 10,
				belongsTo: () => true,
				idleOn: ImpressObject3DTab.isLightOff,
				label: () => _('Elevation'),
			},
		],
		[
			'object3d-brightness',
			{
				message: 'setobjectambientlight',
				valueName: 'color',
				ofTheScene: true,
				slider: true,
				scale: () => ({ unit: '', min: 0, max: 100, step: 1 }),
				shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					ImpressObject3DTab.brightnessOf(scene?.ambientLight),
				sent: (shown: number) => Math.round(shown * 2.55) * 0x010101,
				kept: (typed: number) => Math.round(typed),
				belongsTo: () => true,
				label: () => _('Brightness'),
			},
		],
	]);

	/// The settings that the tab shows in check boxes, by the id of the check box. The value is 1
	/// where the box is ticked and 0 where it is not. All 3D objects have them, and the boxes keep
	/// their places in the tab whatever is selected. A scene that shades all its faces flat, or not
	/// at all, makes no use of the inverted lighting, and faces shaded alone cannot be inverted. The
	/// light on the backs of the faces belongs to the whole scene. It changes only the objects that
	/// show their back faces, and nothing in a scene that is drawn without light. The precise
	/// lighting belongs to the whole scene too. It is off in a scene that shades its faces flat or
	/// not at all.
	private static readonly switches: Map<string, Object3DSetting> = new Map([
		[
			'object3d-invert-lighting',
			{
				message: 'setobjectlightinginverted',
				valueName: 'enabled',
				shown: (primitive: cool.Primitive3D) =>
					primitive.surface?.normalsInvert ? 1 : 0,
				belongsTo: () => true,
				idleOn: (primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					primitive.surface?.normalsKind === 1 ||
					ImpressObject3DTab.ignoresSurface(scene),
			},
		],
		[
			'object3d-back-faces',
			{
				message: 'setobjectbackfaces',
				valueName: 'enabled',
				shown: (primitive: cool.Primitive3D) =>
					primitive.surface?.doubleSided ? 1 : 0,
				belongsTo: () => true,
			},
		],
		[
			'object3d-back-face-lighting',
			{
				message: 'setobjectbackfacelighting',
				valueName: 'enabled',
				shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					scene?.twoSidedLighting ? 1 : 0,
				belongsTo: () => true,
				idleOn: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					scene?.shadeMode === cool.ShadeMode.Draft,
			},
		],
		[
			'object3d-perspective',
			{
				message: 'setobjectperspective',
				valueName: 'enabled',
				shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					scene?.perspective ? 1 : 0,
				belongsTo: () => true,
			},
		],
		[
			'object3d-precise-lighting',
			{
				message: 'usepreciselightingforscene',
				valueName: 'enabled',
				shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					scene?.shadeMode === cool.ShadeMode.Phong ? 1 : 0,
				belongsTo: () => true,
			},
		],
		[
			'object3d-light-on',
			{
				message: 'setobjectlight',
				valueName: 'enabled',
				ofTheLight: true,
				shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					ImpressObject3DTab.lightOf(scene)?.on ? 1 : 0,
				belongsTo: () => true,
			},
		],
		[
			'object3d-shadow',
			{
				message: 'setobjectshadowvisibility',
				valueName: 'enabled',
				shown: (primitive: cool.Primitive3D) =>
					ImpressObject3DTab.hasShadow3D(primitive) ? 1 : 0,
				belongsTo: () => true,
			},
		],
	]);

	/// The materials to choose from. The first one is what a 3D object has when it is made.
	private static readonly materials: Object3DMaterial[] = [
		{
			name: () => _('Default'),
			emission: 0x000000,
			specular: 0xffffff,
			intensity: 15,
		},
		{
			name: () => _('Metal'),
			color: 0xe6e6ff,
			emission: 0x0a0a1e,
			specular: 0xc8c8c8,
			intensity: 20,
		},
		{
			name: () => _('Gold'),
			color: 0xe6ff00,
			emission: 0x330000,
			specular: 0xfffff0,
			intensity: 20,
		},
		{
			name: () => _('Chrome'),
			color: 0x247599,
			emission: 0x121e33,
			specular: 0xe6e6ff,
			intensity: 2,
		},
		{
			name: () => _('Plastic'),
			color: 0xff3039,
			emission: 0x230000,
			specular: 0xb3cacc,
			intensity: 60,
		},
		{
			name: () => _('Wood'),
			color: 0x994701,
			emission: 0x151600,
			specular: 0xffff99,
			intensity: 75,
		},
	];

	/// The settings the tab shows in dropdown lists, by the id of the list. Every material but the
	/// default one sets the color of the object too, and an object keeps its material when it gets
	/// another color later.
	/// The shading says which way the points of the surface face when the light falls on them: the
	/// way of the shape itself, the way of each face alone, or away from the middle as on a sphere.
	/// A cube and a sphere look the same with the first and the last one. A scene that shades all its
	/// faces flat, or not at all, makes no use of it.
	/// The texture wrap says how a gradient, a hatch or a picture lies on the object, and changes
	/// nothing on an object with a plain color. It is not in the list where a document has
	/// different ways for the two directions.
	private static readonly lists: Map<string, Object3DList> = new Map([
		[
			'object3d-material',
			{
				message: 'setobjectmaterial',
				choices: () =>
					ImpressObject3DTab.materials.map((material) => material.name()),
				shown: (primitive: cool.Primitive3D) => {
					const look = primitive.surface?.material;
					return ImpressObject3DTab.materials.findIndex(
						(material) =>
							ImpressObject3DTab.colorNumber(look?.emission) ===
								material.emission &&
							ImpressObject3DTab.colorNumber(look?.specular) ===
								material.specular &&
							look?.specularIntensity === material.intensity,
					);
				},
				sentAs: (choice: number) => {
					const material = ImpressObject3DTab.materials[choice];
					return (
						(material.color !== undefined ?
							'color=' + material.color + ' '
						:	'') +
						'emission=' +
						material.emission +
						' specular=' +
						material.specular +
						' intensity=' +
						material.intensity
					);
				},
				belongsTo: () => true,
			},
		],
		[
			'object3d-shading',
			{
				message: 'setobjectsurface',
				valueName: 'kind',
				choices: () => [_('Natural'), _('Faceted'), _('Spherical')],
				shown: (primitive: cool.Primitive3D) =>
					primitive.surface?.normalsKind ?? 0,
				belongsTo: () => true,
				idleOn: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					ImpressObject3DTab.ignoresSurface(scene),
			},
		],
		[
			'object3d-texture-wrap',
			{
				message: 'setobjecttexturewrap',
				valueName: 'kind',
				choices: () => [_('Natural'), _('Flat'), _('Around')],
				shown: (primitive: cool.Primitive3D) => {
					const across = primitive.surface?.textureProjectionX ?? 0;
					const down = primitive.surface?.textureProjectionY ?? 0;
					return across === down ? across : -1;
				},
				belongsTo: () => true,
				idleOn: (primitive: cool.Primitive3D) => !primitive.fill?.kind,
			},
		],
	]);

	/// The colors the tab shows, by the id of the button. The value is red, green and blue in one
	/// number.
	private static readonly colors: Map<string, Object3DSetting> = new Map([
		[
			'object3d-light-color',
			{
				message: 'setobjectlightcolor',
				valueName: 'color',
				ofTheLight: true,
				shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
					ImpressObject3DTab.colorNumber(
						ImpressObject3DTab.lightOf(scene)?.color,
					),
				belongsTo: () => true,
				idleOn: ImpressObject3DTab.isLightOff,
			},
		],
	]);

	/// The light that the tab shows the settings of, counted from 0. A scene has eight lights.
	private static lightShown: number = 0;

	private static readonly sphereId = 'object3d-light-sphere';

	/// The sphere that shows where the light comes from.
	private static sphere: cool.LightSphere3D | null = null;

	/// Whether a layouting task waits to follow a light that is being moved.
	private static followPending: boolean = false;

	/// What the sphere shows, for the objects and the selection named in statesOf.
	private static sphereState: Object3DLights | null = null;

	/*
		A place that a light was moved to here and that the scene of the engine does not have yet.
		The tab shows it until the scene has it, or until the light goes somewhere else. The ids
		are of the objects it was moved for, scenePlace is where the scene had the light when it
		was looked at last, and sent has the places on their way to the engine, the first one sent
		first.
	*/
	private static moved: {
		light: number;
		ids: string;
		place: cool.LightPlace;
		dragged: boolean;
		scenePlace: string;
		sent: cool.LightPlace[];
	} | null = null;

	/// Whether each of the eight lights is on, as settings, so their states are kept like the others.
	private static readonly lightsOn: Object3DSetting[] = Array.from(
		{ length: 8 },
		(_none, light): Object3DSetting => ({
			message: 'setobjectlight',
			valueName: 'enabled',
			shown: (_primitive: cool.Primitive3D, scene?: cool.Scene3DView) =>
				scene?.lightSources?.[light]?.on ? 1 : 0,
			belongsTo: () => true,
		}),
	);

	/// What each field shows now, by the id of the field, as last written to the page.
	private static readonly written: Map<string, string> = new Map();

	/// Whether a layouting task waits to write the fields.
	private static updatePending: boolean = false;

	/// The state of each setting, for the objects and the selection named in statesOf.
	private static states: Map<Object3DSetting, Object3DState> = new Map();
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

	public getContent(look?: Object3DFillAndLine): NotebookbarTabContent {
		// The groups that every 3D object has come first, so they keep their places while the
		// fields of the geometry come and go.
		const content = [
			this.getSceneGroup(),
			{
				id: 'object3d-scene-break',
				type: 'separator',
				orientation: 'vertical',
			} as SeparatorWidgetJSON,
			this.getObjectGroup(),
			...(look ?
				[
					{
						id: 'object3d-object-break',
						type: 'separator',
						orientation: 'vertical',
					} as SeparatorWidgetJSON,
					this.getAreaGroup(look.area),
					{
						id: 'object3d-area-break',
						type: 'separator',
						orientation: 'vertical',
					} as SeparatorWidgetJSON,
					look.line,
				]
			:	[]),
			{
				id: 'object3d-geometry-break',
				type: 'separator',
				orientation: 'vertical',
				visible: ImpressObject3DTab.hasGeometry(),
			} as SeparatorWidgetJSON,
			this.getGeometryGroup(),
		];

		return content as NotebookbarTabContent;
	}

	// What belongs to the whole 3D scene of the selected objects: how it is seen, how the light falls
	// on it, and its lights. Several of the eight lights can be on together. The list chooses the one
	// whose settings show, and names the ones that are on.
	private getSceneGroup(): any {
		return {
			type: 'overflowgroup',
			id: 'object3d-scene',
			name: _('Scene'),
			icon: 'lc_extrusionlightingfloater.svg',
			accessibility: { focusBack: true, combination: 'CN', de: null },
			children: [
				{
					id: 'object3d-scene-fields',
					type: 'grid',
					children: [
						{
							id: 'object3d-perspective',
							type: 'object3dswitch',
							text: _('Perspective'),
							tooltip: _('Show the parts that are farther away smaller'),
							accessibility: { focusBack: true, combination: 'PE', de: null },
							top: '0',
							left: '0',
						},
						{
							id: 'object3d-precise-lighting',
							type: 'object3dswitch',
							text: _('Precise Lighting'),
							tooltip: _(
								'Show highlights inside the faces of all objects in the 3D scene',
							),
							accessibility: { focusBack: true, combination: 'PI', de: null },
							top: '1',
							left: '0',
						},
						{
							id: 'object3d-back-face-lighting',
							type: 'object3dswitch',
							text: _('Light Back Faces'),
							tooltip: _(
								'Light the inside of all objects in the 3D scene that show their back faces',
							),
							accessibility: { focusBack: true, combination: 'LB', de: null },
							top: '0',
							left: '1',
							width: '2',
						},
						{
							id: 'object3d-brightness-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-brightness'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-brightness'),
							top: '1',
							left: '1',
						},
						{
							id: 'object3d-brightness',
							type: 'object3dslider',
							showNumber: false,
							labelledBy: 'object3d-brightness-label',
							tooltip: _(
								'Set how bright the objects are where no light shines on them',
							),
							accessibility: { focusBack: true, combination: 'BR', de: null },
							top: '1',
							left: '2',
						},
						{
							id: 'object3d-light',
							type: 'object3dlights',
							text: _('Light'),
							accessibility: { focusBack: true, combination: 'KS', de: null },
							top: '0',
							left: '3',
						},
						{
							id: 'object3d-light-on',
							type: 'object3dswitch',
							text: _('Switched On'),
							tooltip: _('Let this light shine on all objects in the 3D scene'),
							accessibility: { focusBack: true, combination: 'LO', de: null },
							top: '1',
							left: '3',
						},
						{
							id: 'object3d-light-color',
							type: 'object3dcolor',
							text: _('Color'),
							tooltip: _('Color of this light'),
							accessibility: { focusBack: true, combination: 'KC', de: null },
							top: '0',
							left: '4',
						},
						{
							id: 'object3d-light-color-label',
							type: 'fixedtext',
							text: _('Color'),
							top: '1',
							left: '4',
						},
						{
							id: 'object3d-light-place',
							type: 'grid',
							top: '0',
							left: '5',
							height: '2',
							children: [
								{
									id: ImpressObject3DTab.sphereId,
									type: 'object3dlightsphere',
									text: _('Position of the Light'),
									tooltip: _('Drag to move the light around the object'),
									top: '0',
									left: '0',
								},
								{
									id: 'object3d-light-elevation',
									type: 'object3dslider',
									upright: true,
									showNumber: false,
									aria: { label: _('Elevation') },
									tooltip: _('Move the light down or up'),
									accessibility: {
										focusBack: true,
										combination: 'LE',
										de: null,
									},
									top: '0',
									left: '1',
								},
								{
									id: 'object3d-light-direction',
									type: 'object3dslider',
									showNumber: false,
									aria: { label: _('Direction') },
									tooltip: _('Move the light to the left or to the right'),
									accessibility: {
										focusBack: true,
										combination: 'LD',
										de: null,
									},
									top: '1',
									left: '0',
								},
							],
						},
					],
				},
			],
		};
	}

	// The fill of the selected 3D objects, with how a gradient, a hatch or a picture lies on them.
	private getAreaGroup(area: any): any {
		const fields: any = {
			id: 'object3d-area-fields',
			type: 'grid',
			children: [
				{
					id: 'object3d-texture-wrap-label',
					type: 'fixedtext',
					text: _('Texture Wrap'),
					top: '0',
					left: '0',
				},
				{
					id: 'object3d-texture-wrap',
					type: 'object3dlist',
					labelledBy: 'object3d-texture-wrap-label',
					tooltip: _(
						'Set how a gradient, a hatch or an image lies on the object',
					),
					accessibility: { focusBack: true, combination: 'TW', de: null },
					top: '1',
					left: '0',
				},
			],
		};
		return { ...area, children: [...area.children, fields] };
	}

	// What belongs to each of the selected 3D objects: the material with its color, how the light
	// shades the surface, whether the backs of the faces show, and whether the objects throw a
	// shadow. The shadow falls away from the first light that is on.
	private getObjectGroup(): any {
		return {
			type: 'overflowgroup',
			id: 'object3d-object',
			name: _('Object'),
			icon: 'lc_extrusionsurfacefloater.svg',
			accessibility: { focusBack: true, combination: 'OB', de: null },
			children: [
				{
					id: 'object3d-object-fields',
					type: 'grid',
					children: [
						{
							id: 'object3d-material-label',
							type: 'fixedtext',
							text: _('Material'),
							top: '0',
							left: '0',
						},
						{
							id: 'object3d-material',
							type: 'object3dlist',
							labelledBy: 'object3d-material-label',
							tooltip: _(
								'Give the object the color and the shine of a material',
							),
							accessibility: { focusBack: true, combination: 'MT', de: null },
							top: '0',
							left: '1',
						},
						{
							id: 'object3d-invert-lighting',
							type: 'object3dswitch',
							text: _('Invert Lighting'),
							tooltip: _('Light the side that is turned away from the light'),
							accessibility: { focusBack: true, combination: 'IL', de: null },
							top: '0',
							left: '2',
						},
						{
							id: 'object3d-shadow',
							type: 'object3dswitch',
							text: _('Shadow'),
							tooltip: _('Let the object throw a shadow away from the light'),
							accessibility: { focusBack: true, combination: 'SH', de: null },
							top: '0',
							left: '3',
						},
						{
							id: 'object3d-shading-label',
							type: 'fixedtext',
							text: _('Shading'),
							top: '1',
							left: '0',
						},
						{
							id: 'object3d-shading',
							type: 'object3dlist',
							labelledBy: 'object3d-shading-label',
							tooltip: _(
								'Shade the object by its own shape, each face in one tone, or as a sphere',
							),
							accessibility: { focusBack: true, combination: 'SG', de: null },
							top: '1',
							left: '1',
						},
						{
							id: 'object3d-back-faces',
							type: 'object3dswitch',
							text: _('Show Back Faces'),
							tooltip: _('Show the inside of open or transparent objects'),
							accessibility: { focusBack: true, combination: 'BS', de: null },
							top: '1',
							left: '2',
						},
					],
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
							id: 'object3d-edge-rounding-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-edge-rounding'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-edge-rounding'),
							top: '0',
							left: '0',
						},
						{
							id: 'object3d-edge-rounding',
							type: 'object3dfield',
							snapToStep: true,
							labelledBy: 'object3d-edge-rounding-label',
							accessibility: { focusBack: true, combination: 'RE', de: null },
							top: '0',
							left: '1',
						},
						{
							id: 'object3d-depth-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-depth'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-depth'),
							top: '0',
							left: '2',
						},
						{
							id: 'object3d-depth',
							type: 'object3dfield',
							snapToStep: true,
							labelledBy: 'object3d-depth-label',
							accessibility: { focusBack: true, combination: 'DP', de: null },
							top: '0',
							left: '3',
						},
						{
							id: 'object3d-smoothness-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-smoothness'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-smoothness'),
							top: '0',
							left: '4',
						},
						{
							id: 'object3d-smoothness',
							type: 'object3dslider',
							labelledBy: 'object3d-smoothness-label',
							accessibility: { focusBack: true, combination: 'SM', de: null },
							top: '0',
							left: '5',
						},
						{
							id: 'object3d-back-scale-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-back-scale'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-back-scale'),
							top: '1',
							left: '0',
						},
						{
							id: 'object3d-back-scale',
							type: 'object3dfield',
							snapToStep: true,
							labelledBy: 'object3d-back-scale-label',
							accessibility: { focusBack: true, combination: 'SC', de: null },
							top: '1',
							left: '1',
						},
						{
							id: 'object3d-sweep-angle-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-sweep-angle'),
							visible: !ImpressObject3DTab.hiddenOf('object3d-sweep-angle'),
							top: '1',
							left: '2',
						},
						{
							id: 'object3d-sweep-angle',
							type: 'object3dfield',
							snapToStep: true,
							labelledBy: 'object3d-sweep-angle-label',
							accessibility: { focusBack: true, combination: 'SW', de: null },
							top: '1',
							left: '3',
						},
						{
							id: 'object3d-vertical-smoothness-label',
							type: 'fixedtext',
							text: ImpressObject3DTab.labelOf('object3d-vertical-smoothness'),
							visible: !ImpressObject3DTab.hiddenOf(
								'object3d-vertical-smoothness',
							),
							top: '1',
							left: '4',
						},
						{
							id: 'object3d-vertical-smoothness',
							type: 'object3dslider',
							labelledBy: 'object3d-vertical-smoothness-label',
							accessibility: { focusBack: true, combination: 'VS', de: null },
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
		Builds a slider of the tab, with the number it is at on its right unless showNumber is
		false. An upright one has its largest value at the top. It shows the value of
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
		if (data.tooltip) {
			holder.setAttribute('data-cooltip', data.tooltip);
			window.L.control.attachTooltipEventListener(holder, builder.map);
		}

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
				value: state.value ?? ImpressObject3DTab.emptyValue(setting),
				enabled: state.enabled,
				vertical: data.upright === true,
			},
			quiet,
		);
		const slider = holder.querySelector('input') as HTMLInputElement | null;
		if (!slider) return false;

		// The number repeats the value of the slider, which tells it to a screen reader itself.
		let number: HTMLElement | null = null;
		if (data.showNumber !== false) {
			number = window.L.DomUtil.create(
				'span',
				'object3d-slider-number',
				holder,
			) as HTMLElement;
			number.setAttribute('aria-hidden', 'true');
			number.textContent = slider.value;
		}

		// The value goes to the objects that were selected when the thumb began to move.
		let movedFor: string | null = null;
		slider.addEventListener('input', () => {
			if (number) number.textContent = slider.value;
			const selected = GraphicSelection.selectedObjectIDs.join(',');
			movedFor ??= selected;
			// The sphere shows the light on its way.
			if (!setting.ofTheLight || movedFor !== selected) return;
			ImpressObject3DTab.moveLight(
				ImpressObject3DTab.placeWith(setting, Number(slider.value)),
				true,
			);
			ImpressObject3DTab.followSoon();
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
					if (slider.dataset.keysPending === undefined) {
						movedFor = null;
						// a thumb that came back to its start sends nothing
						if (setting.ofTheLight) ImpressObject3DTab.cancelDrag();
					}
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

	/*
		Builds a check box of the tab. It shows the setting of the selected 3D
		objects, and a click sends the new value to the engine for all of them.
	*/
	public static switch(
		parentContainer: Element,
		data: any,
		builder: any,
	): boolean {
		const setting = ImpressObject3DTab.switches.get(data.id);
		if (!setting) return false;

		const own = Object.create(builder);
		own.callback = (
			_objectType: string,
			_eventType: string,
			container: HTMLElement,
			checked: boolean,
		) => {
			const value = checked ? 1 : 0;
			if (container.dataset.value === String(value)) return;
			container.dataset.value = String(value);
			ImpressObject3DTab.sendValue(
				setting,
				value,
				GraphicSelection.selectedObjectIDs.join(','),
			);
		};
		JSDialog.Checkbox(parentContainer, data, own);

		const container = parentContainer.querySelector(
			'#' + data.id,
		) as HTMLElement | null;
		if (!container) return false;
		builder._preventDocumentLosingFocusOnClick(container);
		ImpressObject3DTab.showSwitch(
			container,
			setting,
			ImpressObject3DTab.stateOf(setting),
		);
		ImpressObject3DTab.written.set(
			data.id,
			ImpressObject3DTab.keyOf(ImpressObject3DTab.stateOf(setting)),
		);
		return false;
	}

	/// Shows the state in the check box in that container.
	private static showSwitch(
		container: HTMLElement,
		setting: Object3DSetting,
		state: Object3DState,
	): void {
		const input = container.querySelector('input') as HTMLInputElement | null;
		if (!input) return;

		// the value the engine has for the objects, empty where they differ
		container.dataset.value = String(state.value ?? '');
		input.checked = state.value === 1;
		input.indeterminate = state.enabled && state.value === null;
		// the input follows the disabled state of the container
		if (state.enabled) container.removeAttribute('disabled');
		else container.setAttribute('disabled', 'true');
	}

	/*
		Builds a button of the tab that shows a color of the 3D scene and opens the palette. The
		color chosen there goes to the engine for all of the selected objects.
	*/
	public static color(
		parentContainer: Element,
		data: any,
		builder: any,
	): boolean {
		const setting = ImpressObject3DTab.colors.get(data.id);
		if (!setting) return false;

		const button = window.L.DomUtil.create(
			'button',
			builder.options.cssClass + ' object3d-color',
			parentContainer,
		) as HTMLButtonElement;
		button.id = data.id;
		button.type = 'button';
		button.setAttribute('aria-label', data.text);
		button.setAttribute('aria-haspopup', 'true');
		button.setAttribute('data-cooltip', data.tooltip);
		window.L.control.attachTooltipEventListener(button, builder.map);
		window.L.DomUtil.create('span', 'object3d-color-swatch', button);
		window.L.DomUtil.create('span', 'unoarrow', button);
		builder._preventDocumentLosingFocusOnClick(button);

		button.addEventListener('click', () => {
			const target: ColorTarget = {
				current: () => {
					const value = ImpressObject3DTab.stateOf(setting).value;
					return value === null ? '' : ImpressObject3DTab.colorText(value);
				},
				choose: (color: string) => {
					const value = parseInt(color, 16);
					const ids = GraphicSelection.selectedObjectIDs.join(',');
					if (isNaN(value) || !ids) return;
					ImpressObject3DTab.sendValue(setting, value, ids);
					// The button shows the chosen color at once. The answer of the engine
					// writes it again.
					ImpressObject3DTab.showColor(button, value);
				},
			};
			JSDialog.OpenDropdown(
				data.id,
				button,
				[
					{
						id: data.id + '-palette',
						type: 'colorpicker',
						colorTarget: target,
					},
					// The palette keeps its margins where it is not the only entry.
					{ type: 'separator' },
				],
				() => true,
				'',
				false,
				false,
				true,
			);
		});

		ImpressObject3DTab.writeColor(
			data.id,
			button,
			ImpressObject3DTab.stateOf(setting),
		);
		return false;
	}

	/// Shows the state on a button for a color. The swatch is empty where the scenes of the
	/// selected objects have different colors.
	private static writeColor(
		id: string,
		button: HTMLButtonElement,
		state: Object3DState,
	): void {
		ImpressObject3DTab.written.set(id, ImpressObject3DTab.keyOf(state));
		button.disabled = !state.enabled;
		ImpressObject3DTab.showColor(button, state.value);
	}

	/// Fills the swatch of the button with the color, or empties it for null.
	private static showColor(
		button: HTMLButtonElement,
		value: number | null,
	): void {
		const swatch = button.querySelector(
			'.object3d-color-swatch',
		) as HTMLElement | null;
		if (swatch)
			swatch.style.backgroundColor =
				value === null ? '' : ImpressObject3DTab.colorText(value);
	}

	/*
		Builds a dropdown list of the tab. It shows the setting of the selected 3D objects, and the
		choice goes to the engine for all of them.
	*/
	public static list(
		parentContainer: Element,
		data: any,
		builder: any,
	): boolean {
		const setting = ImpressObject3DTab.lists.get(data.id);
		if (!setting) return false;

		const own = Object.create(builder);
		own.callback = (
			_objectType: string,
			_eventType: string,
			_list: any,
			entry: string,
		) => {
			const choice = parseInt(entry);
			if (isNaN(choice)) return;
			ImpressObject3DTab.sendValue(
				setting,
				choice,
				GraphicSelection.selectedObjectIDs.join(','),
			);
		};
		JSDialog.listbox(
			parentContainer,
			{ ...data, type: 'listbox', entries: setting.choices() },
			own,
		);

		const container = parentContainer.querySelector(
			'#' + data.id,
		) as HTMLElement | null;
		if (!container) return false;
		container.setAttribute('data-cooltip', data.tooltip);
		window.L.control.attachTooltipEventListener(container, builder.map);
		ImpressObject3DTab.writeList(
			data.id,
			container,
			ImpressObject3DTab.stateOf(setting),
		);
		return false;
	}

	/// Shows the state in a dropdown list. Nothing is chosen in the list where the objects differ
	/// or have something that is not in it.
	private static writeList(
		id: string,
		container: HTMLElement,
		state: Object3DState,
	): void {
		ImpressObject3DTab.written.set(id, ImpressObject3DTab.keyOf(state));
		const list = container.querySelector('select');
		if (list) list.selectedIndex = state.value ?? -1;
		// the list follows the disabled state of the container
		if (state.enabled) container.removeAttribute('disabled');
		else container.setAttribute('disabled', 'true');
	}

	/// Builds the list that chooses the light whose settings the tab shows.
	public static lights(
		parentContainer: Element,
		data: any,
		builder: any,
	): boolean {
		// The holder keeps the place in the grid when the list in it is built again.
		const holder = window.L.DomUtil.create(
			'div',
			'object3d-lights-list',
			parentContainer,
		) as HTMLElement;
		holder.id = data.id;

		const own = Object.create(builder);
		own.callback = (
			_objectType: string,
			_eventType: string,
			_list: any,
			entry: string,
		) => {
			ImpressObject3DTab.showLight(parseInt(entry));
			// The list shows the choice already.
			ImpressObject3DTab.written.set(
				data.id,
				ImpressObject3DTab.lightListKey(),
			);
			ImpressObject3DTab.follow();
		};
		ImpressObject3DTab.buildLightList = () => {
			holder.replaceChildren();
			JSDialog.listbox(
				holder,
				{
					id: data.id + '-list',
					type: 'listbox',
					entries: ImpressObject3DTab.lightNames(),
					selectedEntries: [String(ImpressObject3DTab.lightShown)],
				},
				own,
			);
			holder.querySelector('select')?.setAttribute('aria-label', data.text);
			ImpressObject3DTab.written.set(
				data.id,
				ImpressObject3DTab.lightListKey(),
			);
		};
		ImpressObject3DTab.buildLightList();
		return false;
	}

	/// Selects the light whose settings the tab shows.
	private static showLight(light: number): void {
		ImpressObject3DTab.lightShown = light;
		// the states are of the light that was shown before
		ImpressObject3DTab.statesOf = null;
	}

	/// Builds the sphere that shows where the light comes from. A drag on it moves the light.
	public static lightSphere(
		parentContainer: Element,
		data: any,
		builder: any,
	): boolean {
		const canvas = window.L.DomUtil.create(
			'canvas',
			'object3d-light-sphere',
			parentContainer,
		) as HTMLCanvasElement;
		canvas.id = data.id;
		canvas.setAttribute('role', 'img');
		canvas.setAttribute('aria-label', data.text);
		canvas.setAttribute('data-cooltip', data.tooltip);
		window.L.control.attachTooltipEventListener(canvas, builder.map);
		builder._preventDocumentLosingFocusOnClick(canvas);
		canvas.addEventListener('pointerdown', (event: PointerEvent) => {
			if (event.button === 0 && event.isPrimary)
				ImpressObject3DTab.pressSphere(canvas, event);
		});

		ImpressObject3DTab.sphere = new cool.LightSphere3D(canvas, 46);
		ImpressObject3DTab.drawSphere();
		return false;
	}

	/// Takes a press on the sphere until the pointer is let go. The place the light is let go at
	/// goes to the engine, as one undo step.
	private static pressSphere(
		canvas: HTMLCanvasElement,
		press: PointerEvent,
	): void {
		// A slider that keys moved sends its value when it loses the focus.
		const focused = document.activeElement as HTMLElement | null;
		if (focused?.classList.contains('ui-slider')) focused.blur();
		if (!ImpressObject3DTab.isShownLightOn()) return;

		let start: cool.LightPlace | null = null;
		const move = (event: PointerEvent) => {
			if (event.pointerId !== press.pointerId) return;
			const dx = event.clientX - press.clientX;
			const dy = event.clientY - press.clientY;
			if (start) {
				// other objects are selected by now
				if (!ImpressObject3DTab.moved?.dragged) return;
			} else {
				if (!cool.LightSphere3D.isDrag(dx, dy)) return;
				start = ImpressObject3DTab.placeOfLight(
					ImpressObject3DTab.shownScene(),
				);
			}
			ImpressObject3DTab.moveLight(
				cool.LightSphere3D.placeAfter(start, dx, dy),
				true,
			);
			ImpressObject3DTab.followSoon();
		};
		const end = (event: PointerEvent) => {
			if (event.pointerId !== press.pointerId) return;
			canvas.removeEventListener('pointermove', move);
			canvas.removeEventListener('pointerup', end);
			canvas.removeEventListener('pointercancel', end);
			if (!start) return;
			if (event.type === 'pointercancel') ImpressObject3DTab.cancelDrag();
			else ImpressObject3DTab.endDrag(start);
		};
		canvas.addEventListener('pointermove', move);
		canvas.addEventListener('pointerup', end);
		canvas.addEventListener('pointercancel', end);
		canvas.setPointerCapture(press.pointerId);
	}

	/// Follows a light that is being moved, once a frame.
	private static followSoon(): void {
		if (ImpressObject3DTab.followPending) return;
		ImpressObject3DTab.followPending = true;
		app.layoutingService.appendLayoutingTask(() => {
			ImpressObject3DTab.followPending = false;
			ImpressObject3DTab.follow();
		});
	}

	/// Shows the selected light at the given place, before the engine answers.
	private static moveLight(place: cool.LightPlace, dragged: boolean): void {
		const light = ImpressObject3DTab.lightShown;
		const ids = GraphicSelection.selectedObjectIDs.join(',');
		const moved = ImpressObject3DTab.moved;
		if (moved && moved.light === light && moved.ids === ids) {
			moved.place = place;
			moved.dragged = dragged;
		} else
			ImpressObject3DTab.moved = {
				light: light,
				ids: ids,
				place: place,
				dragged: dragged,
				scenePlace: ImpressObject3DTab.placeText(
					ImpressObject3DTab.placeInScene(
						ImpressObject3DTab.shownScene(),
						light,
					),
				),
				sent: [],
			};
		// the states are of the place before
		ImpressObject3DTab.statesOf = null;
	}

	/// Sends the place that the drag from start ended at. A drag that came back to its start
	/// changes nothing.
	private static endDrag(start: cool.LightPlace): void {
		const moved = ImpressObject3DTab.moved;
		if (!moved?.dragged) return;

		if (
			ImpressObject3DTab.placeText(moved.place) ===
			ImpressObject3DTab.placeText(start)
		) {
			ImpressObject3DTab.cancelDrag();
			return;
		}
		ChangeOutbox.sendEverythingAhead();
		app.socket.sendMessage(
			'setobjectlightplace ids=' +
				moved.ids +
				' light=' +
				(moved.light + 1) +
				' direction=' +
				Math.round(moved.place.direction * 10) +
				' elevation=' +
				Math.round(moved.place.elevation * 10),
		);
		ImpressObject3DTab.expectPlace(moved.place);
	}

	/// Puts a light that is being dragged back to where it was before the drag.
	private static cancelDrag(): void {
		const moved = ImpressObject3DTab.moved;
		if (!moved?.dragged) return;

		moved.dragged = false;
		if (moved.sent.length) moved.place = moved.sent[moved.sent.length - 1];
		else ImpressObject3DTab.moved = null;
		ImpressObject3DTab.statesOf = null;
		ImpressObject3DTab.follow();
	}

	/// Shows the light at a place that was sent to the engine, until the scene has it there.
	private static expectPlace(place: cool.LightPlace): void {
		ImpressObject3DTab.moveLight(place, false);
		const moved = ImpressObject3DTab.moved;
		if (!moved) return;
		// The scene does not change where it has the light there already.
		if (
			!moved.sent.length &&
			moved.scenePlace === ImpressObject3DTab.placeText(place)
		)
			ImpressObject3DTab.moved = null;
		else moved.sent.push(place);
		ImpressObject3DTab.follow();
	}

	/// The place of the light with the direction or the elevation that a slider shows for it.
	private static placeWith(
		setting: Object3DNumber,
		shown: number,
	): cool.LightPlace {
		const place = ImpressObject3DTab.placeOfLight(
			ImpressObject3DTab.shownScene(),
		);
		return setting.valueName === 'direction' ?
				{ direction: (shown + 360) % 360, elevation: place.elevation }
			:	{ direction: place.direction, elevation: shown };
	}

	/// Forgets the place that a light was moved to here once the scene has it, once the light goes
	/// somewhere else, and once other objects are selected.
	private static settleMovedLight(): void {
		const moved = ImpressObject3DTab.moved;
		if (!moved) return;

		const isSelected =
			moved.ids === GraphicSelection.selectedObjectIDs.join(',');
		// The tab can be built again under a drag.
		if (
			moved.dragged &&
			isSelected &&
			document.getElementById(ImpressObject3DTab.sphereId)
		)
			return;

		if (isSelected && !moved.dragged) {
			const place = ImpressObject3DTab.placeInScene(
				ImpressObject3DTab.shownScene(),
				moved.light,
			);
			const text = ImpressObject3DTab.placeText(place);
			if (text === moved.scenePlace) return;
			moved.scenePlace = text;
			const arrived = moved.sent.findIndex((sent) =>
				cool.LightSphere3D.isSamePlace(sent, place),
			);
			if (arrived >= 0 && arrived < moved.sent.length - 1) {
				moved.sent.splice(0, arrived + 1);
				return;
			}
		}
		ImpressObject3DTab.moved = null;
		ImpressObject3DTab.statesOf = null;
	}

	private static placeText(place: cool.LightPlace): string {
		return place.direction + '/' + place.elevation;
	}

	/// The first scene that a selected object lies in.
	private static shownScene(): cool.Scene3DView | undefined {
		const data = RenderGeometrySection.currentPart();
		const selected = GraphicSelection.selectedObjectIDs;
		if (!data || !selected.length) return undefined;
		for (const id of data.order) {
			if (
				!data.objects.get(id)?.primitives3D?.length ||
				!selected.some((holder: number) =>
					cool.Scene3D.liesIn(data, id, holder),
				)
			)
				continue;
			const sceneId = cool.Scene3D.sceneOf(data, id);
			return sceneId !== undefined ?
					data.objects.get(sceneId)?.scene3D
				:	undefined;
		}
		return undefined;
	}

	/// What the sphere shows now. Where the selected objects lie in several scenes, it is the
	/// lights of the first one.
	private static lightsNow(): Object3DLights {
		ImpressObject3DTab.dropOldStates();
		if (ImpressObject3DTab.sphereState) return ImpressObject3DTab.sphereState;

		const scene = ImpressObject3DTab.shownScene();
		const moved = ImpressObject3DTab.moved;
		const lights: cool.SphereLight[] = [];
		(scene?.lightSources ?? []).forEach((source, light) => {
			if (!source.on) return;
			lights.push({
				light: light,
				color: source.color,
				place:
					moved?.light === light ?
						moved.place
					:	ImpressObject3DTab.placeInScene(scene, light),
			});
		});
		const ambient = scene?.ambientLight ?? '#808080';
		const chosen = ImpressObject3DTab.lightShown;
		const state = {
			lights: lights,
			chosen: chosen,
			ambient: ambient,
			key: JSON.stringify([lights, chosen, ambient]),
		};
		ImpressObject3DTab.sphereState = state;
		return state;
	}

	/// Whether the light that the tab shows is on in the scene that the sphere shows.
	private static isShownLightOn(): boolean {
		return ImpressObject3DTab.lightsNow().lights.some(
			(light) => light.light === ImpressObject3DTab.lightShown,
		);
	}

	/// Whether the sphere is on the page and shows other lights than there are now.
	private static isSphereStale(): boolean {
		const id = ImpressObject3DTab.sphereId;
		return (
			!!document.getElementById(id) &&
			ImpressObject3DTab.written.get(id) !== ImpressObject3DTab.lightsNow().key
		);
	}

	/// Draws the sphere in the lights as they are now.
	private static drawSphere(): void {
		const sphere = ImpressObject3DTab.sphere;
		if (!sphere) return;
		const state = ImpressObject3DTab.lightsNow();
		ImpressObject3DTab.written.set(ImpressObject3DTab.sphereId, state.key);
		sphere.draw(state.lights, state.chosen, state.ambient);
		sphere.canvas.classList.toggle(
			'movable',
			ImpressObject3DTab.isShownLightOn(),
		);
	}

	/// Fills the list of the lights with their names as they are now.
	private static buildLightList: (() => void) | null = null;

	/// The names of the eight lights, which say whether a light is on in a scene of the selection.
	private static lightNames(): string[] {
		return ImpressObject3DTab.lightsOn.map((setting, light) => {
			const state = ImpressObject3DTab.stateOf(setting);
			const isOn = state.enabled && state.value !== 0;
			return (isOn ? _('Light %1 (on)') : _('Light %1')).replace(
				'%1',
				String(light + 1),
			);
		});
	}

	/// What the list of the lights shows: the names and the light that is chosen.
	private static lightListKey(): string {
		return (
			ImpressObject3DTab.lightNames().join() +
			':' +
			ImpressObject3DTab.lightShown
		);
	}

	/// Whether the list of the lights shows something else than it would now.
	private static isLightListStale(): boolean {
		const id = 'object3d-light';
		return (
			!!document.getElementById(id) &&
			ImpressObject3DTab.written.get(id) !== ImpressObject3DTab.lightListKey()
		);
	}

	/// The light of the scene that the tab shows the settings of.
	private static lightOf(
		scene?: cool.Scene3DView,
	): { color: string; direction: number[]; on?: boolean } | undefined {
		return scene?.lightSources?.[ImpressObject3DTab.lightShown];
	}

	/// Whether the light that the tab shows is off in the scene, so its settings change nothing.
	private static isLightOff(
		this: void,
		_primitive: cool.Primitive3D,
		scene?: cool.Scene3DView,
	): boolean {
		return !ImpressObject3DTab.lightOf(scene)?.on;
	}

	/// Where the light that the tab shows comes from: the place it was moved to here, or else the
	/// one it has in the scene.
	private static placeOfLight(scene?: cool.Scene3DView): cool.LightPlace {
		const light = ImpressObject3DTab.lightShown;
		const moved = ImpressObject3DTab.moved;
		return moved?.light === light ?
				moved.place
			:	ImpressObject3DTab.placeInScene(scene, light);
	}

	/// Where the given light comes from in the scene.
	private static placeInScene(
		scene: cool.Scene3DView | undefined,
		light: number,
	): cool.LightPlace {
		return cool.LightSphere3D.placeOf(
			scene?.lightSources?.[light]?.direction ?? [0, 0, 1],
		);
	}

	/// How bright a light of that color is, in percent of white.
	private static brightnessOf(color?: string): number {
		const value = ImpressObject3DTab.colorNumber(color);
		const luminance =
			(77 * (value >> 16) + 151 * ((value >> 8) & 0xff) + 28 * (value & 0xff)) /
			256;
		return Math.round((luminance * 100) / 255);
	}

	/// Whether the object throws a shadow that falls into its 3D scene.
	private static hasShadow3D(this: void, primitive: cool.Primitive3D): boolean {
		return !!primitive.shadow && !!primitive.surface?.shadow3D;
	}

	/// The color #rrggbb as one number.
	private static colorNumber(color?: string): number {
		return parseInt((color ?? '').replace('#', ''), 16) || 0;
	}

	/// The color in one number as #rrggbb.
	private static colorText(value: number): string {
		return '#' + value.toString(16).padStart(6, '0');
	}

	/// Whether the scene shades every face flat or not at all, whatever its objects ask for.
	private static ignoresSurface(scene?: cool.Scene3DView): boolean {
		return (
			scene?.shadeMode === cool.ShadeMode.Flat ||
			scene?.shadeMode === cool.ShadeMode.Draft
		);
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

	/// Whether a selected object has any of the settings of the geometry.
	private static hasGeometry(): boolean {
		return Array.from(ImpressObject3DTab.settings.values()).some(
			(setting) =>
				!setting.ofTheScene && !ImpressObject3DTab.stateOf(setting).hidden,
		);
	}

	/// Shows the values of the selection in the fields of the tab, and their labels, where they
	/// changed, and hides the group of the fields while all of them are hidden. The page changes in
	/// a layouting task.
	public static follow(): void {
		if (ImpressObject3DTab.updatePending) return;
		ImpressObject3DTab.settleMovedLight();
		let changed = false;
		ImpressObject3DTab.settings.forEach((setting, id) => {
			if (!document.getElementById(id)) return;
			if (ImpressObject3DTab.isStale(id, ImpressObject3DTab.stateOf(setting)))
				changed = true;
		});
		ImpressObject3DTab.switches.forEach((setting, id) => {
			if (!document.getElementById(id)) return;
			const key = ImpressObject3DTab.keyOf(ImpressObject3DTab.stateOf(setting));
			if (ImpressObject3DTab.written.get(id) !== key) changed = true;
		});
		ImpressObject3DTab.colors.forEach((setting, id) => {
			if (!document.getElementById(id)) return;
			const key = ImpressObject3DTab.keyOf(ImpressObject3DTab.stateOf(setting));
			if (ImpressObject3DTab.written.get(id) !== key) changed = true;
		});
		ImpressObject3DTab.lists.forEach((setting, id) => {
			if (!document.getElementById(id)) return;
			const key = ImpressObject3DTab.keyOf(ImpressObject3DTab.stateOf(setting));
			if (ImpressObject3DTab.written.get(id) !== key) changed = true;
		});
		if (ImpressObject3DTab.isLightListStale()) changed = true;
		if (ImpressObject3DTab.isSphereStale()) changed = true;
		if (!changed) return;

		ImpressObject3DTab.updatePending = true;
		app.layoutingService.appendLayoutingTask(() => {
			ImpressObject3DTab.updatePending = false;
			ImpressObject3DTab.settings.forEach((setting, id) => {
				const state = ImpressObject3DTab.stateOf(setting);
				if (ImpressObject3DTab.isStale(id, state))
					ImpressObject3DTab.write(id, setting, state);
			});
			ImpressObject3DTab.switches.forEach((setting, id) => {
				const state = ImpressObject3DTab.stateOf(setting);
				const key = ImpressObject3DTab.keyOf(state);
				const container = document.getElementById(id);
				if (!container || ImpressObject3DTab.written.get(id) === key) return;
				ImpressObject3DTab.written.set(id, key);
				ImpressObject3DTab.showSwitch(container, setting, state);
			});
			ImpressObject3DTab.colors.forEach((setting, id) => {
				const state = ImpressObject3DTab.stateOf(setting);
				const button = document.getElementById(id) as HTMLButtonElement | null;
				if (
					button &&
					ImpressObject3DTab.written.get(id) !== ImpressObject3DTab.keyOf(state)
				)
					ImpressObject3DTab.writeColor(id, button, state);
			});
			ImpressObject3DTab.lists.forEach((setting, id) => {
				const state = ImpressObject3DTab.stateOf(setting);
				const container = document.getElementById(id);
				if (
					container &&
					ImpressObject3DTab.written.get(id) !== ImpressObject3DTab.keyOf(state)
				)
					ImpressObject3DTab.writeList(id, container, state);
			});
			if (ImpressObject3DTab.isLightListStale())
				ImpressObject3DTab.buildLightList?.();
			if (ImpressObject3DTab.isSphereStale()) ImpressObject3DTab.drawSphere();
			const hidden = !ImpressObject3DTab.hasGeometry();
			for (const id of ['object3d-geometry-break', 'object3d-geometry'])
				document.getElementById(id)?.classList.toggle('hidden', hidden);
		});
	}

	/// Whether the field or its label shows something else than the state.
	private static isStale(id: string, state: Object3DState): boolean {
		const label = document.getElementById(id + '-label');
		return (
			ImpressObject3DTab.written.get(id) !== ImpressObject3DTab.keyOf(state) ||
			(label !== null && label.textContent !== state.label)
		);
	}

	/// Shows the state in a field or on a slider that kept its number while the state changed.
	private static writeMissed(
		id: string,
		setting: Object3DNumber,
		input: HTMLInputElement,
	): void {
		if (input.dataset.updateMissed === undefined) return;
		ImpressObject3DTab.write(id, setting, ImpressObject3DTab.stateOf(setting));
	}

	/// Sends the value shown in a field. ids lists the objects to change, separated by commas.
	private static send(
		setting: Object3DNumber,
		shown: number,
		ids: string,
	): void {
		ImpressObject3DTab.sendValue(setting, setting.sent(shown), ids);
		if (!setting.ofTheLight) return;
		if (!ids || ids !== GraphicSelection.selectedObjectIDs.join(',')) return;

		ImpressObject3DTab.expectPlace(
			ImpressObject3DTab.placeWith(setting, shown),
		);
	}

	/// Sends the value of a setting. ids lists the objects to change, separated by commas.
	private static sendValue(
		setting: Object3DSetting,
		value: number,
		ids: string,
	): void {
		if (!ids) return;

		ChangeOutbox.sendEverythingAhead();
		const light =
			setting.ofTheLight ? ' light=' + (ImpressObject3DTab.lightShown + 1) : '';
		app.socket.sendMessage(
			setting.message +
				' ids=' +
				ids +
				light +
				' ' +
				(setting.sentAs?.(value) ?? setting.valueName + '=' + value),
		);
	}

	/// Forgets the states that are of other objects or of another selection than there are now.
	private static dropOldStates(): void {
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
			ImpressObject3DTab.sphereState = null;
			ImpressObject3DTab.statesOf = {
				data: data,
				version: data?.version,
				selected: selected.join(','),
			};
		}
	}

	/*
		The value of the setting on the objects that are selected or lie in a selected scene. The
		setting is hidden if no object has it, off if changing it has no effect, and empty if the
		objects have different values. When it is off, a number is empty, and a check box or a list
		still shows the value of the objects.
	*/
	private static stateOf(setting: Object3DSetting): Object3DState {
		ImpressObject3DTab.dropOldStates();
		const data = RenderGeometrySection.currentPart();
		const selected = GraphicSelection.selectedObjectIDs;
		const kept = ImpressObject3DTab.states.get(setting);
		if (kept) return kept;

		let enabled = false;
		const values: Set<number> = new Set();
		const idleValues: Set<number> = new Set();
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
				const sceneId = cool.Scene3D.sceneOf(data, id);
				const scene =
					sceneId !== undefined ?
						data.objects.get(sceneId)?.scene3D
					:	undefined;
				const shown = setting.shown(primitive, scene);
				const idle = setting.idleOn?.(primitive, scene) ?? false;
				if (!idle) enabled = true;
				if (!idle) values.add(shown);
				else idleValues.add(shown);
			}
		}
		if (!enabled && !setting.scale)
			idleValues.forEach((value) => values.add(value));

		const state: Object3DState = {
			enabled: enabled,
			hidden: types.size === 0,
			value:
				values.size === 1 ? (values.values().next().value as number) : null,
			unit: setting.scale?.().unit ?? '',
			label: setting.label?.(types) ?? '',
		};
		ImpressObject3DTab.states.set(setting, state);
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

	/// The scale of a length that goes from least to most, in hundredths of a millimetre.
	private static lengthScale(least: number, most: number): Object3DScale {
		const { unit, size, step, places } = ImpressObject3DTab.lengthUnit();
		return {
			unit: unit,
			min: Math.ceil((least / size) * places) / places,
			max: Math.floor((most / size) * places) / places,
			step: step,
		};
	}

	/// The number a field shows for a length in hundredths of a millimetre.
	private static shownLength(length: number): number {
		return ImpressObject3DTab.keptLength(
			length / ImpressObject3DTab.lengthUnit().size,
		);
	}

	/// The length in hundredths of a millimetre for the number a field shows.
	private static sentLength(shown: number): number {
		return Math.round(shown * ImpressObject3DTab.lengthUnit().size);
	}

	/// The number with only the decimals a field shows of a length.
	private static keptLength(typed: number): number {
		const places = ImpressObject3DTab.lengthUnit().places;
		return Math.round(typed * places) / places;
	}

	/// What a field shows for the state, with the objects and the light it shows it for, so a field
	/// is written again when other objects are selected or another light is shown.
	private static keyOf(state: Object3DState): string {
		return (
			(state.hidden ? 'hidden:'
			: state.enabled ? 'on:'
			: 'off:') +
			(state.value ?? '') +
			':' +
			state.unit +
			':' +
			(ImpressObject3DTab.statesOf?.selected ?? '') +
			':' +
			ImpressObject3DTab.lightShown
		);
	}

	private static write(
		id: string,
		setting: Object3DNumber,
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

	/// Where the thumb of a slider is while there is not one value: at the front for a light, and
	/// at the start for the other settings.
	private static emptyValue(setting: Object3DNumber): number {
		return setting.ofTheLight ? 0 : setting.scale().min;
	}

	/// Shows the state on a slider and its number. A thumb that is held, or that keys moved to a
	/// value the engine does not have yet, keeps its place.
	private static writeSlider(
		id: string,
		setting: Object3DNumber,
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
			slider.value = String(
				state.value ?? ImpressObject3DTab.emptyValue(setting),
			);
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
JSDialog.Object3DSwitch = ImpressObject3DTab.switch;
JSDialog.Object3DColor = ImpressObject3DTab.color;
JSDialog.Object3DList = ImpressObject3DTab.list;
JSDialog.Object3DLights = ImpressObject3DTab.lights;
JSDialog.Object3DLightSphere = ImpressObject3DTab.lightSphere;
