/* global describe expect it cy before require */

const helper = require('../../common/helper');
const a11yHelper = require('../../common/a11y_helper');

// A jump to a copy of a paragraph around the caret puts the caret there, even in a turned shape;
// the copies go with the editing.
describe(['tagdesktop'], 'Shape text given to the reader', { testIsolation: false }, function () {
	let win;

	function waitForIdle() {
		cy.then(function () {
			return a11yHelper.processToIdleWithA11yContext(win);
		});
	}

	function expectEditing(paragraph, caret) {
		cy.then(function () {
			const textInput = win.app.map._textInput;
			expect(textInput._isEditingInSelection, 'the text editing').to.equal(true);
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
		cy.cGet('#a11y-context-before').should('contain.text', 'Apples.');
		expectEditing('Plums.');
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
		// the editing started from the keyboard, as a reader does
		cy.then(function () {
			win.app.map.sendUnoCommand('.uno:SelectAll');
		});
		waitForIdle();
		helper.typeIntoDocument('{enter}');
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
		expectEditing('Apples.', 0);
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
		expectEditing('Pears.', 0);
		cy.then(function () {
			expect(win.document.activeElement.id, 'the focus').to.equal('clipboard-area');
		});
	});

	it('activating a copy after the caret puts the caret at its start', function () {
		helper.typeIntoDocument('{ctrl}{home}');
		waitForIdle();
		cy.cGet('#a11y-context-before').should('not.contain.text', 'Apples.');
		cy.cGet('#a11y-context-after').should('contain.text', 'Plums.');
		expectEditing('Apples.');
		cy.then(function () {
			const last = Array.from(win.document.querySelectorAll('#a11y-context-after > span'))
				.find(function (span) { return span.textContent === 'Plums.'; });
			expect(last, 'the copy of the last paragraph').to.not.equal(undefined);
			win.document.activeElement.blur();
			win.getSelection().collapse(last.firstChild, 0);
			const options = { bubbles: true, cancelable: true };
			last.dispatchEvent(new win.MouseEvent('mousedown', options));
			last.dispatchEvent(new win.MouseEvent('click', options));
		});
		waitForIdle();
		expectEditing('Plums.', 0);
	});

	// last, as it ends the editing
	it('the copies go when Escape ends the editing', function () {
		editLastParagraph();
		helper.typeIntoDocument('{uparrow}');
		waitForIdle();
		cy.cGet('#a11y-context-before').should('contain.text', 'Apples.');
		cy.cGet('#a11y-context-after').should('contain.text', 'Plums.');
		expectEditing('Pears.');
		helper.typeIntoDocument('{esc}');
		waitForIdle();
		cy.then(function () {
			expect(win.app.map._textInput._isEditingInSelection, 'the text editing')
				.to.equal(false);
		});
		cy.cGet('#a11y-context-before > span').should('not.exist');
		cy.cGet('#a11y-context-after > span').should('not.exist');
	});
});
