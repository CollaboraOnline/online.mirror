/* global describe expect it cy before require */

const helper = require('../../common/helper');
const a11yHelper = require('../../common/a11y_helper');

// Escape ends the editing of a shape's text and drops the copies of its other paragraphs, and Enter
// starts it again, in a shape anchored as a character and in one anchored to a paragraph.
describe(['tagdesktop'], 'Shape text editing ended', { testIsolation: false }, function () {
	let win;

	function waitForIdle() {
		cy.then(function () {
			return a11yHelper.processToIdleWithA11yContext(win);
		});
	}

	function expectEditing(editing) {
		cy.cGet('#clipboard-area').should(function () {
			expect(win.app.map._textInput._isEditingInSelection, 'the text editing')
				.to.equal(editing);
		});
	}

	// the status is emptied 5 s after its message, so it is checked first
	function startEditing(first) {
		cy.realPress('Enter');
		cy.cGet('#a11y-jump-status').should('contain.text', 'Editing activated.');
		waitForIdle();
		expectEditing(true);
		cy.cGet('#a11y-context-before').should('contain.text', first);
	}

	before(function () {
		helper.setupAndLoadDocument('writer/a11y_shape_text.fodt', false, false, undefined,
			'vector=false');
		cy.getFrameWindow().then(function (frameWindow) {
			win = frameWindow;
		});
		cy.then(function () {
			win.app.map.setAccessibilityState(true);
			return a11yHelper.processToIdleWithA11yContext(win);
		});
	});

	// Shift+F4 from the start of the text reaches the shape anchored as a character, from the end
	// of its paragraph the one anchored to the next paragraph
	const shapes = [['Box', '{home}', 'Apples.'], ['Card', '{end}', 'Figs.']];
	shapes.forEach(function ([name, key, first]) {
		it('Escape and Enter in the text of ' + name, function () {
			helper.typeIntoDocument('{ctrl}{home}');
			helper.typeIntoDocument(key);
			waitForIdle();
			cy.realPress(['Shift', 'F4']);
			cy.cGet('#a11y-jump-status').should('contain.text', name + ' selected.');
			startEditing(first);

			cy.realPress('Escape');
			cy.cGet('#a11y-jump-status').should('contain.text', name + ' selected.');
			waitForIdle();
			expectEditing(false);
			cy.cGet('#a11y-context-before > span').should('not.exist');
			cy.cGet('#a11y-context-after > span').should('not.exist');

			startEditing(first);
			// back to the text, for the next shape
			cy.realPress('Escape');
			cy.realPress('Escape');
			waitForIdle();
			expectEditing(false);
		});
	});
});
