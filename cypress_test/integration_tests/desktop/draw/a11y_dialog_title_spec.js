/* -*- js-indent-level: 8; fill-column: 100 -*- */
/* global describe expect it cy beforeEach require */

const helper = require('../../common/helper');
const desktopHelper = require('../../common/desktop_helper');
const a11yHelper = require('../../common/a11y_helper');

// Orca reads the title of a dialog with the focused widget, except when that widget is a tab.
describe(['tagdesktop'], 'Title of a dialog that opens with the focus on a tab', function () {
	beforeEach(function () {
		cy.viewport(1920, 1080);
		helper.setupAndLoadDocument('draw/to_curve.fodg', false, false, undefined, 'vector=false');
		desktopHelper.switchUIToNotebookbar();

		cy.getFrameWindow().then((win) => {
			this.win = win;
			// Orca runs on Linux, and this test can run on any platform.
			win.L.Browser.mac = false;
			win.L.Browser.win = false;
		});
	});

	it('the PDF export options are announced by their title', function () {
		if (!a11yHelper.axTreeAvailable()) {
			this._runnable.title += ' (skipped: needs a chromium browser)';
			this.skip();
		}

		desktopHelper.selectNotebookbarTab('File');
		cy.cGet('#File-container #exportpdf-button').should('be.visible').click();
		a11yHelper.getActiveDialog(1);
		cy.cGet('.ui-dialog [role="tab"]').first().should('have.focus');
		cy.then(() => helper.processToIdle(this.win));

		cy.then(() => a11yHelper.getFocusedAXNode()).then((node) => {
			expect(node.role, 'the role of what the focus is on').to.equal('tab');
			expect(node.name, 'the name of the tab').to.equal('PDF Options, General');
		});

		cy.realPress('ArrowDown');
		cy.cGet('.ui-dialog [role="tab"]').first().should('not.have.focus');
		cy.realPress('ArrowUp');
		cy.cGet('.ui-dialog [role="tab"]').first().should('have.focus');

		cy.then(() => a11yHelper.getFocusedAXNode()).then((node) => {
			expect(node.name, 'the name of the tab, back on it').to.equal('General');
		});

		a11yHelper.closeActiveDialog(1);
	});
});
