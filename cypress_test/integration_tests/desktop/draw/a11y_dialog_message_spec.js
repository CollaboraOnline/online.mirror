/* -*- js-indent-level: 8; fill-column: 100 -*- */
/* global describe expect it cy require */

const helper = require('../../common/helper');
const desktopHelper = require('../../common/desktop_helper');
const a11yHelper = require('../../common/a11y_helper');
const repairHelper = require('../../common/repair_document_helper');

describe(['tagdesktop'], 'The message of a dialog for the reader', function () {
	function load(test, document) {
		if (!a11yHelper.axTreeAvailable()) {
			test._runnable.title += ' (skipped: needs a chromium browser)';
			test.skip();
		}

		cy.viewport(1920, 1080);
		helper.setupAndLoadDocument(document, false, false, undefined, 'vector=false');
		desktopHelper.switchUIToNotebookbar();

		cy.getFrameWindow().then((win) => {
			test.win = win;
		});
	}

	// Checks what the browser gives to a screen reader for the dialog in the given element.
	function assertDialogReads(test, selector, name, message) {
		cy.then(() => helper.processToIdle(test.win));
		cy.then(() => a11yHelper.getAXNodesWithin(selector)).then((nodes) => {
			const dialog = nodes.find((node) => !node.ignored && node.role === 'dialog');
			expect(dialog, 'the dialog node').to.exist;
			expect(dialog.name, 'the name of the dialog').to.equal(name);
			expect(dialog.description, 'the description of the dialog').to.contain(message);
		});
	}

	it('Repair Document with nothing to undo', function () {
		load(this, 'draw/to_curve.fodg');

		repairHelper.openRepairDialog(false, true);
		cy.cGet('#DocumentRepairDialog #ok-button').should('have.focus');
		assertDialogReads(this, '#DocumentRepairDialog', 'Repair Document',
			'You have not done anything to rollback yet');

		a11yHelper.closeActiveDialog(1);
	});

	it('a message box from the engine', function () {
		load(this, 'writer/presets.odt');

		cy.cGet('#Review-tab-label').click();
		cy.cGet('.notebookbar > .unoSpellingAndGrammarDialog > button').first().click();
		cy.cGet('.jsdialog-window.messagebox button.button-primary').should('have.focus');
		assertDialogReads(this, '.jsdialog-window.messagebox', 'Information',
			'The spellcheck is complete');

		cy.cGet('.jsdialog-window.messagebox button.button-primary').click();
		cy.cGet('.jsdialog-window.messagebox').should('not.exist');
	});
});
