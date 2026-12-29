/* global describe expect it cy before require */

const helper = require('../../common/helper');
const calcHelper = require('../../common/calc_helper');
const a11yHelper = require('../../common/a11y_helper');

// A jump to a copy of a paragraph around the caret puts the caret there, in the edited cell.
describe(['tagdesktop'], 'Cell text given to the reader', { testIsolation: false }, function () {
	let win;

	function waitForIdle() {
		cy.then(function () {
			return a11yHelper.processToIdleWithA11yContext(win);
		});
	}

	function expectEditing(paragraph, caret) {
		cy.cGet(helper.addressInputSelector).should('have.value', 'C5');
		cy.then(function () {
			const textInput = win.app.map._textInput;
			expect(win.app.file.textCursor.visible, 'the text cursor').to.equal(true);
			expect(textInput.getPlainTextContent(), 'the paragraph being edited')
				.to.contain(paragraph);
			if (caret !== undefined)
				expect(textInput._getSelectionEnd(), 'the caret').to.equal(caret);
		});
	}

	function editLastParagraph() {
		helper.typeIntoDocument('{ctrl}{end}');
		waitForIdle();
		cy.cGet('#a11y-context-before').should('contain.text', 'Figs are sweet.');
		expectEditing('Kiwis are soft.');
	}

	// the selection is where a reader in browse mode reads; X first on a retry of the last test
	function readFirstCopy(offset) {
		const first = Array.from(win.document.querySelectorAll('#a11y-context-before > span'))
			.find(function (span) { return span.textContent.endsWith('Figs are sweet.'); });
		expect(first, 'the copy of the first paragraph').to.not.equal(undefined);
		win.document.activeElement.blur();
		win.getSelection().collapse(first.firstChild, offset);
		return first;
	}

	before(function () {
		helper.setupAndLoadDocument('calc/a11y_cell_paragraphs.fods', false, false, undefined,
			'vector=false');
		cy.getFrameWindow().then(function (frameWindow) {
			win = frameWindow;
		});
		cy.then(function () {
			win.app.map.setAccessibilityState(true);
			return a11yHelper.processToIdleWithA11yContext(win);
		});
		cy.then(function () {
			calcHelper.enterCellAddressAndConfirm(win, 'C5');
		});
		cy.then(function () {
			win.app.map._docLayer.postKeyboardEvent('input', 0, win.UNOKey.F2);
			win.app.map._docLayer.postKeyboardEvent('up', 0, win.UNOKey.F2);
		});
		waitForIdle();
	});

	it('activating a copy puts the caret at the start of its paragraph', function () {
		editLastParagraph();
		let cursorTop;
		cy.then(function () {
			cursorTop = win.app.file.textCursor.rectangle.toArray()[1];
			const first = readFirstCopy(0);
			const options = { bubbles: true, cancelable: true };
			first.dispatchEvent(new win.MouseEvent('mousedown', options));
			first.dispatchEvent(new win.MouseEvent('click', options));
		});
		waitForIdle();
		expectEditing('Figs are sweet.', 0);
		cy.then(function () {
			expect(win.app.file.textCursor.rectangle.toArray()[1], 'the cursor shown')
				.to.be.below(cursorTop);
		});
	});

	it('Down reaching the page from a copy puts the caret on the next paragraph', function () {
		editLastParagraph();
		cy.then(function () {
			readFirstCopy(1);
			win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown',
				code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
		});
		waitForIdle();
		expectEditing('Limes are sour.', 0);
		cy.then(function () {
			expect(win.document.activeElement.id, 'the focus').to.equal('clipboard-area');
		});
	});

	// last, as it changes the text the tests above read
	it('typing after a jump goes in at the start of the paragraph', function () {
		editLastParagraph();
		cy.then(function () {
			const first = readFirstCopy(0);
			const options = { bubbles: true, cancelable: true };
			first.dispatchEvent(new win.MouseEvent('mousedown', options));
			first.dispatchEvent(new win.MouseEvent('click', options));
		});
		waitForIdle();
		helper.typeIntoDocument('X');
		waitForIdle();
		expectEditing('XFigs are sweet.', 1);
	});
});
