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

// The places of these groups in the engine's list of categories.
const LOGICAL = 4;
const MATHEMATICAL = 5;
const ADDIN = 10;

// The tests run in order on one page, like a user who has opened a spreadsheet.
describe('The function menus of the Formulas tab', function () {
	let page: DocumentPage;
	let logicalButton: HTMLElement;

	before(async function () {
		this.timeout(60000);
		page = await openNotebookbarLayoutPage(this, 'spreadsheet');

		const document = page.window.document;
		document.getElementById('Formula-tab-label').click();

		logicalButton = await page.waitFor(
			() => document.getElementById('Formula-LogicalFunctions'),
			'the Logical button',
		);
	});

	after(function () {
		nodeassert.deepEqual(page?.errors, [], 'the page reported no errors');
		page?.close();
	});

	async function engineSends(
		functions: Array<CalcFunction>,
		english: boolean,
	): Promise<void> {
		const reply = {
			commandName: '.uno:CalcFunctionList',
			commandValues: { english, functions },
		};
		const handled = new Promise((resolve) =>
			page.map.once('commandvalues', resolve),
		);
		page.serverSays('commandvalues: ' + JSON.stringify(reply));
		await handled;
	}

	function menuEntries(menuId: string): Array<any> {
		return page.window.JSDialog.MenuDefinitions.get(menuId);
	}

	function namesInOpenMenu(): Array<string> {
		const entries = page.window.document.querySelectorAll(
			'.modalpopup .ui-combobox-entry',
		);
		return Array.from(entries, (entry: any) => entry.textContent.trim());
	}

	it('are empty at first, with their buttons enabled', function () {
		nodeassert.ok(
			page.sent.includes('commandvalues command=.uno:CalcFunctionList'),
			'the page asks for the list',
		);
		nodeassert.equal(menuEntries('LogicalFunctionsMenu').length, 0);
		nodeassert.ok(!logicalButton.hasAttribute('disabled'));
	});

	it('ignore the English list that the AI chat asked for', async function () {
		await engineSends([{ name: 'IF', category: LOGICAL }], true);
		nodeassert.equal(menuEntries('LogicalFunctionsMenu').length, 0);
	});

	it('show the names of their category, sorted', async function () {
		// The last one is not a logical function, so the Logical menu must not show it.
		const functions = [
			{ name: 'WENN', category: LOGICAL },
			{ name: 'ODER', category: LOGICAL },
			{ name: 'ZÄHLENWENN', category: MATHEMATICAL },
		];
		await engineSends(functions, false);

		logicalButton.click();
		await page.waitFor(() => namesInOpenMenu().length > 0, 'the open menu');
		nodeassert.deepEqual(namesInOpenMenu(), ['ODER', 'WENN']);
	});

	it("insert a function by its name in the user's language", function () {
		nodeassert.equal(
			menuEntries('MathAndTrigFunctionsMenu')[0].uno,
			'.uno:InsertFunction?FunctionName:string=Z%C3%84HLENWENN&FunctionCategory:short=6',
		);
	});

	it('show the add-in functions in More Functions', async function () {
		await engineSends([{ name: 'BIN2DEC', category: ADDIN }], false);

		nodeassert.equal(menuEntries('MoreFunctionsMenu')[0]?.text, 'BIN2DEC');
	});
});
