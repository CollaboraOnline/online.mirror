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

describe('What a screen reader reads when a dialog with a message opens', function () {
	let page: DocumentPage;

	before(async function () {
		this.timeout(60000);
		page = await openDocumentPage(this, 'text');
		// The page has no server address, and says so in a dialog.
		page.map.uiManager.closeModal(
			page.window.JSDialog.generateModalId('empty-host-url-modal'),
		);
		await page.waitFor(() => !forms().length, 'the page has no dialog');
	});

	after(function () {
		page?.close();
	});

	afterEach(async function () {
		page.map.jsdialog.closeAll();
		await page.waitFor(() => !forms().length, 'the dialogs are closed');
		nodeassert.deepEqual(page.errors, []);
	});

	function forms(): HTMLElement[] {
		return Array.from(
			page.window.document.querySelectorAll('.jsdialog-window form'),
		);
	}

	// Opens a dialog and waits until it has the focus.
	async function open(action: () => void): Promise<HTMLElement> {
		const before = forms();
		action();
		let form: HTMLElement;
		await page.waitFor(() => {
			form = forms().find((candidate) => !before.includes(candidate));
			return form?.contains(page.window.document.activeElement);
		}, 'the focus is in the dialog');
		return form;
	}

	// The texts of the description, or null when the dialog has none.
	function description(form: HTMLElement): string[] | null {
		const ids = form.getAttribute('aria-describedby');
		if (ids === null) return null;
		return ids.split(' ').map((id) => {
			const text = page.window.document.getElementById(id);
			nodeassert.ok(form.contains(text), id + ' is in the dialog');
			return text.textContent;
		});
	}

	function fromServer(data: any): void {
		page.serverSays(
			'jsdialog: ' +
				JSON.stringify({ jsontype: 'dialog', title: 'Title', ...data }),
		);
	}

	const okButton = { id: 'ok', type: 'pushbutton', text: 'OK' };

	const message = 'The file is locked. Do you want to open a copy?';
	const helpers: { [name: string]: (uiManager: any) => void } = {
		'an info box': (uiManager) =>
			uiManager.showInfoModal('box', 'Title', message, '', 'OK'),
		'a confirm box': (uiManager) =>
			uiManager.showConfirmModal('box', 'Title', message, 'OK', null),
		'a box with Yes and No': (uiManager) =>
			uiManager.showYesNoButton(
				'box',
				'Title',
				message,
				'Yes',
				'No',
				null,
				null,
				true,
			),
		'an error box with technical details': (uiManager) =>
			uiManager.showErrorModal(message, 'error 42'),
		'a box with its own buttons': (uiManager) =>
			uiManager.showModalWithCustomButtons(
				'box',
				'Title',
				message,
				true,
				[{ id: 'copy', text: 'Open a Copy' }],
				[{ id: 'copy' }],
			),
		'a progress box': (uiManager) =>
			uiManager.showProgressBarDialog('box', 'Title', message, '', null, 20),
	};

	for (const [name, show] of Object.entries(helpers)) {
		it('the message of ' + name + ' is read', async function () {
			const form = await open(() => show(page.map.uiManager));
			nodeassert.deepEqual(description(form), [message]);
		});
	}

	it('both lines of an info box are read', async function () {
		const form = await open(() =>
			page.map.uiManager.showInfoModal('box', 'Title', 'One', 'Two', 'OK'),
		);
		nodeassert.deepEqual(description(form), ['One', 'Two']);
	});

	it('each of two open boxes is read with its own message', async function () {
		const show = (id: string, text: string) => () =>
			page.map.uiManager.showConfirmModal(id, 'Title', text, 'OK', null);
		const first = await open(show('first', 'First message'));
		const second = await open(show('second', 'Second message'));
		nodeassert.deepEqual(description(first), ['First message']);
		nodeassert.deepEqual(description(second), ['Second message']);
	});

	// Changes the message of an open box, as the box of a large copy does after the download.
	async function changeMessage(id: string, form: HTMLElement, text: string) {
		page.window.JSDialog.setMessageInModal(id, text);
		await page.waitFor(
			() => form.textContent.includes(text),
			'the box shows "' + text + '"',
		);
	}

	it('a message that changes in an open box is read with its new text', async function () {
		const form = await open(() =>
			page.map.uiManager.showProgressBarDialog(
				'box',
				'Title',
				'Downloading',
				'',
				null,
				20,
			),
		);
		await changeMessage('box', form, 'Download completed');
		await page.waitFor(
			() => description(form)?.join() === 'Download completed',
			'the description has the new text',
		);
	});

	it('a message can change while another box is open', async function () {
		const first = await open(() =>
			page.map.uiManager.showConfirmModal(
				'first',
				'Title',
				'First message',
				'OK',
				null,
			),
		);
		const second = await open(() =>
			page.map.uiManager.showProgressBarDialog(
				'second',
				'Title',
				'Downloading',
				'',
				null,
				20,
			),
		);
		// The second change has to find the text that the first one put there.
		for (const text of ['Almost done', 'Download completed']) {
			await changeMessage('second', second, text);
			await page.waitFor(
				() => description(second)?.join() === text,
				'the description has the new text',
			);
		}
		nodeassert.ok(!second.textContent.includes('Downloading'));
		nodeassert.deepEqual(description(first), ['First message']);
	});

	it('the message above an input is read once, as the label of the input', async function () {
		const form = await open(() =>
			page.map.uiManager.showInputModal(
				'box',
				'Title',
				message,
				'',
				'OK',
				null,
			),
		);
		nodeassert.equal(description(form), null);
		// The dialog logs this when its input has the focus before it is asked for.
		const logged = page.errors.splice(0);
		nodeassert.ok(logged.every((error) => /Cannot get focus/.test(error)));
	});

	it('a message box from the engine is read, also when its texts have no id', async function () {
		const form = await open(() =>
			fromServer({
				id: 7,
				type: 'messagebox',
				children: [
					{ id: '', type: 'fixedtext', text: 'The search is at the end.' },
					{ id: '', type: 'fixedtext', text: 'Continue at the beginning?' },
					{ id: '', type: 'fixedtext', text: '' },
					okButton,
				],
			}),
		);
		nodeassert.deepEqual(description(form), [
			'The search is at the end.',
			'Continue at the beginning?',
		]);
	});

	it('the labels and values of any other dialog are not read all at once', async function () {
		const form = await open(() =>
			fromServer({
				id: 8,
				type: 'dialog',
				children: [
					{ id: 'words', type: 'fixedtext', text: 'Words' },
					{ id: 'count', type: 'fixedtext', text: '115' },
					okButton,
				],
			}),
		);
		nodeassert.equal(description(form), null);
	});

	// The server answers a press of Repair with the changes that can be undone.
	function openRepair(undoComments: string[]): Promise<HTMLElement> {
		return open(() =>
			page.serverSays(
				'commandvalues: ' +
					JSON.stringify({
						commandName: '.uno:DocumentRepair',
						Redo: { actions: [] },
						Undo: {
							actions: undoComments.map((comment, index) => ({
								index: index,
								comment: comment,
								viewId: '0',
								userName: 'Ana',
								dateTime: '2026-12-29T10:00:00,000000000',
							})),
						},
					}),
			),
		);
	}

	it('Repair Document says that there is nothing to undo', async function () {
		const form = await openRepair([]);
		nodeassert.match(
			description(form).join(),
			/^You have not done anything to rollback/,
		);
	});

	it('Repair Document does not read the list of changes as one long text', async function () {
		const form = await openRepair(['Insert Page', 'Typing: "a"']);
		nodeassert.match(
			form.querySelector('#versions').textContent,
			/Insert Page/,
		);
		nodeassert.equal(description(form), null);
	});

	it('Version History says that there are no versions', async function () {
		const form = await open(() =>
			page.serverSays('versionhistory: ' + JSON.stringify({ entries: [] })),
		);
		nodeassert.deepEqual(description(form), [
			'No versions of this document have been kept yet.',
			'Versions are kept on this computer.',
		]);
	});
});
