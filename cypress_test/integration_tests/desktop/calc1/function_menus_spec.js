/* global describe it cy beforeEach require expect */

var helper = require('../../common/helper');
var desktopHelper = require('../../common/desktop_helper');

describe(['tagdesktop'], 'Function menus of the Formulas tab', function() {
	beforeEach(function() {
		// A narrow toolbar hides the function menus in an overflow group.
		cy.viewport(1920, 720);
		helper.setupAndLoadDocument('calc/cell_edit.fods', false, false, undefined, 'vector=false');
		desktopHelper.switchUIToNotebookbar();

		// The engine sends the names while the document loads.
		cy.getFrameWindow().its('app.map.calcFunctions').should('not.be.empty');
	});

	it('a function picked from a menu goes into the formula bar', function() {
		cy.cGet('#Formula-tab-label').click();
		cy.cGet('#Formula-LogicalFunctions').click();
		desktopHelper.getOpenMenuEntries().contains(/^IF$/).click();

		cy.cGet('#sc_input_window.formulabar').should('contain.text', '=IF(');
	});

	it('no function menu is empty', function() {
		const menus = [
			'FinancialFunctionsMenu',
			'LogicalFunctionsMenu',
			'TextFunctionsMenu',
			'DateAndTimeFunctionsMenu',
			'LookupAndRefFunctionsMenu',
			'MathAndTrigFunctionsMenu',
			'MoreFunctionsMenu',
		];

		cy.getFrameWindow().then(function(win) {
			for (const menu of menus)
				expect(win.JSDialog.MenuDefinitions.get(menu), menu).to.not.be.empty;
		});
	});
});
