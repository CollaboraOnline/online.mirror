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

describe('MouseControl: a drag from inside the selection', function () {
	let savedEditsTextHere: () => boolean;
	let savedScale: number;

	beforeEach(function () {
		savedEditsTextHere = (MouseControl as any).editsTextHere;
		savedScale = app.dpiScale;
		app.dpiScale = 1;
	});
	afterEach(function () {
		(MouseControl as any).editsTextHere = savedEditsTextHere;
		app.dpiScale = savedScale;
	});

	// A press that has been held for a second before the pointer moves.
	function heldPress(): any {
		const control = Object.create(MouseControl.prototype);
		control.timeOfPress = Date.now() - 1000;
		control.timeOfFirstDragMove = 0;
		return control;
	}

	it('moves the text edited here only once the pointer has moved clearly', function () {
		(MouseControl as any).editsTextHere = () => true;
		const control = heldPress();
		nodeassert.strictEqual(control.isClearSelectionDrag([3, 0]), false);
		nodeassert.ok(control.isClearSelectionDrag([11, 0]));
	});

	it('moves another selection once the button has been held', function () {
		(MouseControl as any).editsTextHere = () => false;
		nodeassert.ok(heldPress().isClearSelectionDrag([3, 0]));
	});
});

describe('MouseControl: a click shown here', function () {
	let savedToDocumentPoint: (point: cool.SimplePoint) => cool.SimplePoint;
	let savedMap: any;
	let savedSequence: number;
	let sent: string[];

	useMouseMessageCodes();

	beforeEach(function () {
		savedToDocumentPoint = (MouseControl as any).toDocumentPoint;
		savedMap = app.map;
		sent = [];
		// Messages are numbered from 10, with no ticket waiting.
		savedSequence = app.file.inputSequence;
		app.file.inputSequence = 10;
		cool.InputSequence.forget();
		app.map = {
			_docLayer: {
				_postMouseEvent: (
					type: string,
					_x: number,
					_y: number,
					_count: number,
					_buttons: number,
					_modifier: number,
					tickets: cool.InputTicket[],
				) => sent.push(cool.InputSequence.stamp('mouse type=' + type, tickets)),
			},
		} as any;
	});
	afterEach(function () {
		(MouseControl as any).toDocumentPoint = savedToDocumentPoint;
		app.map = savedMap;
		app.file.inputSequence = savedSequence;
		cool.InputSequence.forget();
	});

	function clickAt(documentPoint: cool.SimplePoint): void {
		(MouseControl as any).toDocumentPoint = () => documentPoint;
		const control = Object.create(MouseControl.prototype);
		const clickInfo = {
			sendingPosition: new cool.SimplePoint(0, 0),
			buttons: app.LOButtons.left,
			modifier: 0,
		};
		control.sendClick(clickInfo, 1, true);
	}

	// The tickets that hold the number of a message, which must be the one stamped last.
	function ticketsOf(message: string): cool.InputTicket[] {
		return cool.InputSequence.unstamp(message)?.tickets ?? [];
	}

	it('marks the press and the release as shown here', function () {
		clickAt(new cool.SimplePoint(100, 200));
		nodeassert.strictEqual(sent.length, 2);
		nodeassert.strictEqual(ticketsOf(sent[1]).length, 1);
	});

	it('leaves the next message unmarked when the click has no page under it', function () {
		clickAt(new cool.SimplePoint(NaN, NaN));
		nodeassert.strictEqual(sent.length, 0);
		const next = cool.InputSequence.stamp('key type=input char=97 key=0');
		nodeassert.deepStrictEqual(ticketsOf(next), []);
	});
});

describe('MouseControl: the modifier keys held', function () {
	let savedMouseControl: any;
	let savedTiles: any;

	useMouseMessageCodes();
	beforeEach(function () {
		savedMouseControl = (app.CSections as any).MouseControl;
		savedTiles = (app.CSections as any).Tiles;
		// The places of the sections, which the tests leave out. The values are those of
		// CanvasSectionProps.js.
		(app.CSections as any).MouseControl = {
			name: 'mouse-control',
			zIndex: 5,
			processingOrder: 72,
			drawingOrder: 51,
		};
		(app.CSections as any).Tiles = {
			name: 'tiles',
			zIndex: 5,
			processingOrder: 60,
			drawingOrder: 50,
		};
	});
	afterEach(function () {
		(app.CSections as any).MouseControl = savedMouseControl;
		(app.CSections as any).Tiles = savedTiles;
	});

	it('are let go when the window loses focus', function () {
		const control = new MouseControl('mouse control under test');
		(control as any).followTheLassoPointer = () => {};
		try {
			window.dispatchEvent(
				new window.KeyboardEvent('keydown', { key: 'Control', ctrlKey: true }),
			);
			nodeassert.strictEqual((control as any).keysHeld, app.UNOModifier.CTRL);

			window.dispatchEvent(new window.Event('blur'));
			nodeassert.strictEqual((control as any).keysHeld, 0);
		} finally {
			control.onRemove();
		}
	});
});

describe('MouseControl: a move of the mouse with no button held', function () {
	let savedAnswersPointer: () => boolean;
	let savedIdleHandler: any;
	let timesActive: number;

	beforeEach(function () {
		savedAnswersPointer = RenderGeometrySection.answersPointer;
		savedIdleHandler = app.idleHandler;
		timesActive = 0;
		(app as any).idleHandler = { notifyActive: () => ++timesActive };
	});
	afterEach(function () {
		RenderGeometrySection.answersPointer = savedAnswersPointer;
		(app as any).idleHandler = savedIdleHandler;
	});

	// Moves the mouse once. Answers whether the engine is to hear of it.
	function hover(): boolean {
		const control = Object.create(MouseControl.prototype);
		control.currentPosition = new cool.SimplePoint(0, 0);
		control.myTopLeft = [0, 0];
		control.containerObject = { isDraggingSomething: () => false };
		control.refreshPosition = () => {};
		control.setCursorType = () => {};
		control.onMouseMove(new cool.SimplePoint(0, 0), null, {
			type: 'mousemove',
		});
		const goesToTheEngine = control.mouseMoveTimer !== undefined;
		clearTimeout(control.mouseMoveTimer);
		return goesToTheEngine;
	}

	it('counts as activity of the user where the client answers for the pointer', function () {
		RenderGeometrySection.answersPointer = () => true;
		nodeassert.strictEqual(hover(), false);
		nodeassert.strictEqual(timesActive, 1);
	});

	it('counts as activity of the user where the engine answers for the pointer', function () {
		RenderGeometrySection.answersPointer = () => false;
		nodeassert.strictEqual(hover(), true);
		nodeassert.strictEqual(timesActive, 1);
	});
});

describe('SelectionSection: a press after one on the edited text', function () {
	let savedFollowTheGroupButtons: () => void;
	let handedOn: string[];

	beforeEach(function () {
		savedFollowTheGroupButtons = GraphicSelection.followTheGroupButtons;
		GraphicSelection.followTheGroupButtons = () => {};
		handedOn = [];
	});
	afterEach(function () {
		GraphicSelection.followTheGroupButtons = savedFollowTheGroupButtons;
	});

	// A selection whose edited text is the strip above y 1000, with a grey handle below y 2000.
	function selectionInATextEdit(): any {
		const control = {
			onMouseDown: () => handedOn.push('down'),
			onMouseUp: () => handedOn.push('up'),
		};
		const selection = Object.create(SelectionSection.prototype);
		selection.myTopLeft = [0, 0];
		selection.inTheDocument = (point: any) => ({ x: point.pX, y: point.pY });
		selection.handleAt = (_x: number, y: number, grey: boolean = false) =>
			grey && y > 2000 ? { name: 'grey' } : undefined;
		selection.pathGroup = () => undefined;
		selection.isAddingAPathPoint = () => false;
		selection.onTheEditedText = (onCanvas: number[]) => onCanvas[1] < 1000;
		selection.handToTheMouseControl = (_point: any, deliver: any) =>
			deliver(control, { x: 0, y: 0 });
		selection.stopPropagating = () => {};
		selection.endTheHold = () => {};
		selection.tellWhoStandsIn = () => {};
		selection.containerObject = { isDraggingSomething: () => false };
		return selection;
	}

	it('keeps the release of a press on a grey handle for the selection', function () {
		const selection = selectionInATextEdit();
		const event = { stopPropagation: () => {} };
		selection.onMouseDown({ pX: 500, pY: 500 }, event);
		selection.onMouseUp({ pX: 500, pY: 500 }, event);
		selection.onMouseDown({ pX: 500, pY: 3000 }, event);
		selection.onMouseUp({ pX: 500, pY: 3000 }, event);
		nodeassert.deepStrictEqual(handedOn, ['down', 'up']);
	});
});

describe('MouseControl: a press during a text edit', function () {
	let savedInstance: any;
	let savedAnswersPointer: () => boolean;
	let savedEndTheEdit: () => boolean;
	let savedVisible: boolean;
	let ended: number;

	useMouseMessageCodes();

	beforeEach(function () {
		savedInstance = (RenderManager as any)._instance;
		savedAnswersPointer = RenderGeometrySection.answersPointer;
		savedEndTheEdit = ClassicPageContext.endTheEdit;
		savedVisible = app.file.textCursor.visible;
		ended = 0;
		// The edited text is the strip from y 1000 to 2000.
		(RenderManager as any)._instance = {
			pressIsInEditedText: (_x: number, y: number) => y >= 1000 && y <= 2000,
		};
		RenderGeometrySection.answersPointer = () => true;
		ClassicPageContext.endTheEdit = () => {
			++ended;
			return true;
		};
		app.file.textCursor.visible = true;
	});
	afterEach(function () {
		(RenderManager as any)._instance = savedInstance;
		RenderGeometrySection.answersPointer = savedAnswersPointer;
		ClassicPageContext.endTheEdit = savedEndTheEdit;
		app.file.textCursor.visible = savedVisible;
	});

	function press(y: number, modifier = 0): boolean {
		const control = Object.create(MouseControl.prototype);
		return control.endTextEditByPress({
			sendingPosition: { x: 500, y },
			buttons: app.LOButtons.left,
			modifier,
		});
	}

	it('ends the edit for a press outside the edited text', function () {
		nodeassert.ok(press(3000));
		nodeassert.strictEqual(ended, 1);
	});

	it('keeps the edit for a press on the edited text', function () {
		nodeassert.strictEqual(press(1500), false);
		nodeassert.strictEqual(ended, 0);
	});

	it('leaves a press with a modifier to the engine', function () {
		nodeassert.strictEqual(press(3000, app.UNOModifier.SHIFT), false);
		nodeassert.strictEqual(ended, 0);
	});
});

describe('MouseControl: a Ctrl+click on the text of an object', function () {
	let savedAnswersPointer: () => boolean;
	let savedLinkAt: (x: number, y: number) => string | undefined;
	let savedObjectIdAt: (x: number, y: number) => number | undefined;
	let savedContext: () => InteractionContext;
	let savedUpdateSelectionSection: () => void;
	let savedPressedAt: cool.Point | null;
	let savedVisible: boolean;
	let savedInstance: any;
	let savedMap: any;
	let selected: number;
	let opened: string[];

	useMouseMessageCodes();
	beforeEach(function () {
		savedAnswersPointer = RenderGeometrySection.answersPointer;
		savedLinkAt = RenderGeometrySection.linkAt;
		savedObjectIdAt = RenderGeometrySection.objectIdAt;
		savedContext = Interaction.context;
		savedUpdateSelectionSection = GraphicSelection.updateSelectionSection;
		savedPressedAt = GraphicSelection.pressedAt;
		savedVisible = app.file.textCursor.visible;
		savedInstance = (RenderManager as any)._instance;
		savedMap = app.map;
		selected = 0;
		opened = [];
		// One object holds text, and its text from x 0 to 1000 is a hyperlink.
		RenderGeometrySection.answersPointer = () => true;
		RenderGeometrySection.linkAt = (x: number) =>
			x < 1000 ? 'https://example.org' : undefined;
		RenderGeometrySection.objectIdAt = () => 7;
		// A running edit, where there is one, edits the text of that object.
		(RenderManager as any)._instance = { pressIsInEditedText: () => true };
		app.map = {
			fire: (name: string, data: any) => {
				if (name === 'hyperlinkclicked') opened.push(data.url);
			},
		} as any;
		Interaction.context = () =>
			({
				press: () => {
					++selected;
					return true;
				},
			}) as any;
		GraphicSelection.updateSelectionSection = () => {};
		app.file.textCursor.visible = false;
	});
	afterEach(function () {
		RenderGeometrySection.answersPointer = savedAnswersPointer;
		RenderGeometrySection.linkAt = savedLinkAt;
		RenderGeometrySection.objectIdAt = savedObjectIdAt;
		Interaction.context = savedContext;
		GraphicSelection.updateSelectionSection = savedUpdateSelectionSection;
		GraphicSelection.pressedAt = savedPressedAt;
		app.file.textCursor.visible = savedVisible;
		(RenderManager as any)._instance = savedInstance;
		app.map = savedMap;
	});

	// What a click does here: it opens the hyperlink under it, or selects, or else it goes to
	// the engine.
	function click(x: number, modifier: number): 'link' | 'selected' | 'engine' {
		const control = Object.create(MouseControl.prototype);
		const at = { x, y: 500 };
		if (control.followLinkAt(at, app.LOButtons.left, modifier)) return 'link';
		if (control.selectObjectAt(at, app.LOButtons.left, modifier))
			return 'selected';
		return 'engine';
	}

	it('opens the hyperlink under a Ctrl+click and leaves the selection as it is', function () {
		nodeassert.strictEqual(click(500, app.UNOModifier.CTRL), 'link');
		nodeassert.deepStrictEqual(opened, ['https://example.org']);
		nodeassert.strictEqual(selected, 0);
	});

	it('opens the hyperlink under a Command+click', function () {
		nodeassert.strictEqual(click(500, app.UNOModifier.CTRLMAC), 'link');
		nodeassert.deepStrictEqual(opened, ['https://example.org']);
	});

	it('adds the object to the selection for a click on other text', function () {
		nodeassert.strictEqual(click(1500, app.UNOModifier.CTRL), 'selected');
		nodeassert.strictEqual(selected, 1);
		nodeassert.deepStrictEqual(opened, []);
	});

	it('leaves a Ctrl+click in the text of the running edit to the engine', function () {
		app.file.textCursor.visible = true;
		nodeassert.strictEqual(click(500, app.UNOModifier.CTRL), 'engine');
		nodeassert.deepStrictEqual(opened, []);
	});

	it('follows the link only with Command on macOS, where Ctrl+click is a right click', function () {
		const mac = window.L.Browser.mac;
		window.L.Browser.mac = true;
		try {
			nodeassert.strictEqual(
				MouseControl.followsLinkAt(500, 500, app.UNOModifier.CTRL),
				false,
			);
			nodeassert.ok(
				MouseControl.followsLinkAt(500, 500, app.UNOModifier.CTRLMAC),
			);
		} finally {
			window.L.Browser.mac = mac;
		}
	});

	// A mouse event with the keys of that modifier held.
	function eventWith(modifier: number): any {
		return {
			shiftKey: false,
			ctrlKey: (modifier & app.UNOModifier.CTRL) !== 0,
			altKey: false,
			metaKey: (modifier & app.UNOModifier.CTRLMAC) !== 0,
			stopPropagation: () => {},
		};
	}

	// What a click on the selected object does: it opens the hyperlink under it, or the
	// selection answers it, or the handle that the press took does.
	function clickOnTheSelection(
		x: number,
		modifier: number,
		onAHandle: boolean = false,
	): 'link' | 'selection' | 'handle' {
		const savedDocument = app.activeDocument;
		app.activeDocument = {
			mouseControl: Object.create(MouseControl.prototype),
		} as any;
		let answer: 'link' | 'selection' | 'handle' = 'handle';
		const selection = Object.create(SelectionSection.prototype);
		selection.inTheDocument = (point: any) => ({ x: point.pX, y: point.pY });
		selection.stopPropagating = () => {};
		selection.pressedAHandle = onAHandle;
		// The object under the press answers the click of the selection.
		selection.pressedGroup = {
			answersTheClick: () => {
				answer = 'selection';
				return true;
			},
		};
		try {
			selection.onClick({ pX: x, pY: 500 }, eventWith(modifier));
		} finally {
			app.activeDocument = savedDocument;
		}
		return opened.length ? 'link' : answer;
	}

	it('opens the hyperlink of the selected object under a Ctrl+click', function () {
		nodeassert.strictEqual(
			clickOnTheSelection(500, app.UNOModifier.CTRL),
			'link',
		);
		nodeassert.deepStrictEqual(opened, ['https://example.org']);
		nodeassert.strictEqual(selected, 0);
	});

	it('leaves a plain click on the hyperlink of the selected object to the selection', function () {
		nodeassert.strictEqual(clickOnTheSelection(500, 0), 'selection');
		nodeassert.deepStrictEqual(opened, []);
	});

	it('leaves a Ctrl+click on a handle of the selected object to the handle', function () {
		nodeassert.strictEqual(
			clickOnTheSelection(500, app.UNOModifier.CTRL, true),
			'handle',
		);
		nodeassert.deepStrictEqual(opened, []);
	});

	it('leaves a Ctrl+click on other text of the selected object to the selection', function () {
		nodeassert.strictEqual(
			clickOnTheSelection(1500, app.UNOModifier.CTRL),
			'selection',
		);
		nodeassert.deepStrictEqual(opened, []);
	});

	it('moves the selected object for a Ctrl+drag from its hyperlink', function () {
		const move = { tookHoldAt: () => {} };
		let handedOn = false;
		const selection = Object.create(SelectionSection.prototype);
		selection.myTopLeft = [0, 0];
		selection.inTheDocument = (point: any) => ({ x: point.pX, y: point.pY });
		selection.handleAt = () => undefined;
		selection.pathGroup = () => undefined;
		selection.isAddingAPathPoint = () => false;
		selection.onTheEditedText = () => false;
		selection.handToTheMouseControl = () => {
			handedOn = true;
		};
		selection.groups = () => [
			{ takesAPress: () => true, interactionForThePlace: () => move },
		];
		selection.stopPropagating = () => {};
		selection.endTheRest = () => {};

		selection.onMouseDown(
			{ pX: 500, pY: 500 },
			eventWith(app.UNOModifier.CTRL),
		);

		// The press begins the move of the selection, which copies the object for Ctrl.
		nodeassert.strictEqual(selection.interaction, move);
		nodeassert.strictEqual(handedOn, false);
	});

	it('shows the hand over a hyperlink of the selected object with Ctrl held', function () {
		const savedDocument = app.activeDocument;
		const savedCanBeMoved = ObjectHandles.canBeMoved;
		const savedMovesIn3D = Move3DInteraction.movesIn3D;
		const savedPointerAt = RenderGeometrySection.pointerAt;
		ObjectHandles.canBeMoved = () => false;
		Move3DInteraction.movesIn3D = () => false;
		// The text under the mouse is the hyperlink.
		RenderGeometrySection.pointerAt = () => 'pointer';
		const mouseControl = Object.create(MouseControl.prototype);
		app.activeDocument = { mouseControl: mouseControl } as any;

		// The mouse stands on the hyperlink of the selected object, off its handles.
		const selection = Object.create(SelectionSection.prototype);
		selection.myTopLeft = [0, 0];
		selection.hovered = null;
		selection.interaction = null;
		selection.context = { canvas: { style: { cursor: '' } } };
		selection.containerObject = {
			getMousePosition: () => [500, 500],
			isDraggingSomething: () => false,
			requestReDraw: () => {},
		};
		selection.groups = () => [{ takesAPress: () => true }];
		selection.handleAt = () => undefined;
		selection.followTheRest = () => {};
		selection.isAddingAPathPoint = () => false;
		selection.partMarkedAt = () => undefined;
		selection.selectedObjects = () => [7];
		selection.inTheDocument = () => ({ x: 500, y: 500 });
		try {
			mouseControl.keysHeld = app.UNOModifier.CTRL;
			selection.followTheLinkKey();
			nodeassert.strictEqual(selection.context.canvas.style.cursor, 'pointer');

			mouseControl.keysHeld = 0;
			selection.followTheLinkKey();
			nodeassert.strictEqual(selection.context.canvas.style.cursor, 'default');
		} finally {
			app.activeDocument = savedDocument;
			ObjectHandles.canBeMoved = savedCanBeMoved;
			Move3DInteraction.movesIn3D = savedMovesIn3D;
			RenderGeometrySection.pointerAt = savedPointerAt;
		}
	});
});
