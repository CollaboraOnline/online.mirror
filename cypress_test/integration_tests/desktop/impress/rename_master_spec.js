/* -*- js-indent-level: 8 -*- */
/* global describe it cy require beforeEach expect */

const helper = require('../../common/helper');
const desktopHelper = require('../../common/desktop_helper');

describe(['tagdesktop'], 'Rename Master dialog', function() {

	beforeEach(function() {
		helper.setupAndLoadDocument('impress/slideshow.odp');
		desktopHelper.switchUIToNotebookbar();
		cy.getFrameWindow().then((win) => {
			this.win = win;
			win.app.map.sendUnoCommand('.uno:SlideMasterPage');
		});
		cy.getFrameWindow().should((win) => {
			expect(win.app.map.context.context).to.equal('MasterPage');
		});
		cy.then(() => {
			helper.processToIdle(this.win);
		});
	});

	it('renames the master from the Master tab and from the slide pane', function() {
		desktopHelper.getNbItem('RenameMasterPage', 'MasterPage').should('not.have.attr', 'disabled');
		desktopHelper.getNbIcon('RenameMasterPage', 'MasterPage').click();
		cy.cGet('#NameDialog #name_entry-input').should('be.visible');
		helper.processToIdle(this.win);
		cy.cGet('#modal-dialog-cool_alert').should('not.exist');

		cy.cGet('#NameDialog #name_entry-input').type('{selectall}{backspace}Renamed master');
		helper.processToIdle(this.win);
		cy.cGet('#NameDialog #ok-button').click();
		cy.cGet('#NameDialog').should('not.exist');
		helper.processToIdle(this.win);

		cy.cGet('#slide-sorter .preview-frame:not(#first-drop-site) .preview-img').eq(0).rightclick();
		cy.cGet('#slide-img-menu-dropdown').contains('.ui-combobox-entry', 'Rename Master').click();
		cy.cGet('#NameDialog #name_entry-input').should('have.value', 'Renamed master');
		helper.processToIdle(this.win);
		cy.cGet('#modal-dialog-cool_alert').should('not.exist');
		cy.cGet('#NameDialog #cancel-button').click();
		cy.cGet('#NameDialog').should('not.exist');
	});
});
