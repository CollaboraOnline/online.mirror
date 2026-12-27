/* global describe expect it cy before require */

const helper = require('../../common/helper');
const calcHelper = require('../../common/calc_helper');
const a11yHelper = require('../../common/a11y_helper');

// The rectangles of the copies of the paragraphs around the caret are measured from the cell.
describe(['tagdesktop'], 'Cell text given to the reader', { testIsolation: false }, function () {
	let win;

	function waitForIdle() {
		cy.then(function () {
			return a11yHelper.processToIdleWithA11yContext(win);
		});
	}

	function expectEditing() {
		cy.cGet(helper.addressInputSelector).should('have.value', 'C5');
		cy.then(function () {
			expect(win.app.file.textCursor.visible, 'the text cursor').to.equal(true);
			expect(win.app.map._textInput.getPlainTextContent(), 'the paragraph being edited')
				.to.contain('Kiwis are soft.');
		});
	}

	// the selection is where a reader in browse mode reads
	function readFirstCopy(offset) {
		const first = Array.from(win.document.querySelectorAll('#a11y-context-before > span'))
			.find(function (span) { return span.textContent === 'Figs are sweet.'; });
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
		cy.cGet('#a11y-context-before').should('contain.text', 'Limes are sour.');
		expectEditing();
	});

	it('activating a copy keeps the cell editing', function () {
		cy.then(function () {
			const first = readFirstCopy(0);
			const options = { bubbles: true, cancelable: true };
			first.dispatchEvent(new win.MouseEvent('mousedown', options));
			first.dispatchEvent(new win.MouseEvent('click', options));
		});
		waitForIdle();
		expectEditing();
	});

	it('a key reaching the page from a copy gives the focus back to the cell editing', function () {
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
