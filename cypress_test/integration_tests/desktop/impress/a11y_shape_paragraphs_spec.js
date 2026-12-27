/* global describe expect it cy before require */

const helper = require('../../common/helper');
const impressHelper = require('../../common/impress_helper');
const a11yHelper = require('../../common/a11y_helper');

// The rectangles of the copies of the paragraphs around the caret are measured from the shape.
describe(['tagdesktop'], 'Shape text given to the reader', { testIsolation: false }, function () {
	let win;

	function waitForIdle() {
		cy.then(function () {
			return a11yHelper.processToIdleWithA11yContext(win);
		});
	}

	function expectEditing() {
		cy.then(function () {
			const textInput = win.app.map._textInput;
			expect(textInput._isEditingInSelection, 'the text editing').to.equal(true);
			expect(win.app.file.textCursor.visible, 'the text cursor').to.equal(true);
			expect(textInput.getPlainTextContent(), 'the paragraph being edited')
				.to.contain('Plums.');
		});
	}

	// the selection is where a reader in browse mode reads
	function readFirstCopy(offset) {
		const first = Array.from(win.document.querySelectorAll('#a11y-context-before > span'))
			.find(function (span) { return span.textContent === 'Apples.'; });
		expect(first, 'the copy of the first paragraph').to.not.equal(undefined);
		win.document.activeElement.blur();
		win.getSelection().collapse(first.firstChild, offset);
		return first;
	}

	before(function () {
		helper.setupAndLoadDocument('impress/a11y_shape_paragraphs.fodp', false, false, undefined,
			'vector=false');
		cy.getFrameWindow().then(function (frameWindow) {
			win = frameWindow;
		});
		cy.then(function () {
			win.app.map.setAccessibilityState(true);
			return a11yHelper.processToIdleWithA11yContext(win);
		});
		// the lines end over 2 cm before the middle: a click nearer to text starts the editing
		impressHelper.selectTextShapeInTheCenter();
		impressHelper.dblclickOnSelectedShape();
		cy.then(function () {
			helper.waitForTimers(win, 'clicktimer');
			helper.processToIdle(win);
		});
		helper.typeIntoDocument('{ctrl}{end}');
		waitForIdle();
		cy.cGet('#a11y-context-before').should('contain.text', 'Pears.');
		expectEditing();
	});

	it('activating a copy keeps the text editing', function () {
		cy.then(function () {
			const first = readFirstCopy(0);
			const options = { bubbles: true, cancelable: true };
			first.dispatchEvent(new win.MouseEvent('mousedown', options));
			first.dispatchEvent(new win.MouseEvent('click', options));
		});
		waitForIdle();
		expectEditing();
	});

	it('a key reaching the page from a copy gives the focus back to the text editing', function () {
		cy.then(function () {
			readFirstCopy(1);
			win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown',
				code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
		});
		waitForIdle();
		expectEditing();
		cy.then(function () {
			expect(win.document.activeElement.id, 'the focus').to.equal('clipboard-area');
		});
	});
});
