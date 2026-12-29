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

describe('Title of a dialog on the tab that has the focus when it opens', function () {
	const dialogId = '77';

	let page: DocumentPage;
	let platform: { mac: boolean; win: boolean };

	before(async function () {
		this.timeout(60000);
		page = await openDocumentPage(this, 'text');
		// The page has no server address, and says so in a dialog.
		page.map.uiManager.closeModal(
			page.window.JSDialog.generateModalId('empty-host-url-modal'),
		);
		const browser = page.window.L.Browser;
		platform = { mac: browser.mac, win: browser.win };
	});

	after(function () {
		page?.close();
	});

	beforeEach(function () {
		setPlatform({ mac: false, win: false });
	});

	afterEach(async function () {
		page.serverSays(
			'jsdialog: ' +
				JSON.stringify({ id: dialogId, jsontype: 'dialog', action: 'close' }),
		);
		await page.waitFor(() => !dialog(), 'the dialog is closed');
		setPlatform(platform);
		nodeassert.deepEqual(page.errors, []);
	});

	function setPlatform(to: { mac: boolean; win: boolean }): void {
		Object.assign(page.window.L.Browser, to);
	}

	function dialog(): HTMLElement | null {
		return page.window.document.getElementById(dialogId);
	}

	function nameOf(id: string): string | null {
		return dialog()
			.querySelector('#' + id)
			.getAttribute('aria-label');
	}

	function tab(id: string): HTMLElement {
		return dialog().querySelector('#' + id);
	}

	function tabControl(buttonText: string): any {
		const tabPage = (id: string, text: string) => ({
			id: id,
			type: 'tabpage',
			children: [{ id: id + 'button', type: 'pushbutton', text: text }],
		});
		return {
			id: 'tabcontrol',
			type: 'tabcontrol',
			selected: 'general',
			tabs: [
				{ id: 'general', name: 'GeneralPage', text: 'General' },
				{ id: 'links', name: 'LinksPage', text: 'Links' },
			],
			children: [tabPage('first', buttonText), tabPage('second', 'Convert')],
		};
	}

	// The server sends a dialog with two tabs.
	function sendDialog(buttonText: string, initialFocusId?: string): void {
		page.serverSays(
			'jsdialog: ' +
				JSON.stringify({
					id: dialogId,
					jsontype: 'dialog',
					type: 'dialog',
					title: 'PDF Options',
					init_focus_id: initialFocusId,
					children: [tabControl(buttonText)],
				}),
		);
	}

	// The focus starts on the given widget, or on the selected tab when none is given.
	async function openDialog(initialFocusId?: string): Promise<void> {
		sendDialog('Export', initialFocusId);
		await page.waitFor(
			() => dialog()?.contains(page.window.document.activeElement),
			'the focus is in the dialog',
		);
	}

	// The server sends the dialog, or only its tabs, again, and the page builds new tabs.
	async function rebuild(what: 'dialog' | 'tabs'): Promise<void> {
		const before = tab('general');
		const focusedId = page.window.document.activeElement.id;
		if (what === 'dialog') sendDialog('Export now');
		else
			page.serverSays(
				'jsdialog: ' +
					JSON.stringify({
						id: dialogId,
						jsontype: 'dialog',
						action: 'update',
						control: tabControl('Export now'),
					}),
			);
		await page.waitFor(
			() =>
				tab('general') &&
				tab('general') !== before &&
				page.window.document.activeElement === tab(focusedId),
			'the new tabs are built and have the focus',
		);
	}

	it('the name of the tab starts with the title', async function () {
		await openDialog();
		nodeassert.equal(page.window.document.activeElement.id, 'general');
		nodeassert.equal(nameOf('general'), 'PDF Options, General');
		nodeassert.equal(nameOf('links'), 'Links');
	});

	it('the tab has only its own name when the focus comes back to it', async function () {
		await openDialog();
		tab('links').focus();
		nodeassert.equal(nameOf('general'), 'General');
		tab('general').focus();
		nodeassert.equal(nameOf('general'), 'General');
		nodeassert.equal(nameOf('links'), 'Links');
	});

	it('the tab keeps its own name when the focus starts on another widget', async function () {
		await openDialog('firstbutton');
		nodeassert.notEqual(page.window.document.activeElement.id, 'general');
		nodeassert.equal(nameOf('general'), 'General');
	});

	for (const what of ['dialog', 'tabs'] as const) {
		it(
			'the title stays when the server sends the ' + what + ' again',
			async function () {
				await openDialog();
				await rebuild(what);
				nodeassert.equal(nameOf('general'), 'PDF Options, General');
				await rebuild(what);
				nodeassert.equal(nameOf('general'), 'PDF Options, General');

				tab('links').focus();
				nodeassert.equal(nameOf('general'), 'General');
				nodeassert.equal(nameOf('links'), 'Links');
			},
		);

		it(
			'no title comes back with new ' + what + ' after the focus moved',
			async function () {
				await openDialog();
				tab('links').focus();
				tab('general').focus();
				await rebuild(what);
				nodeassert.equal(nameOf('general'), 'General');
				nodeassert.equal(nameOf('links'), 'Links');
			},
		);
	}

	for (const name of ['mac', 'win'] as const) {
		it('the tab keeps its own name on ' + name, async function () {
			setPlatform({ mac: false, win: false, [name]: true });
			await openDialog();
			nodeassert.equal(page.window.document.activeElement.id, 'general');
			nodeassert.equal(nameOf('general'), 'General');
		});
	}
});
