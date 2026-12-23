/* -*- js-indent-level: 8 -*- */
/*
 * Copyright the Collabora Office contributors.
 *
 * SPDX-License-Identifier: MPL-2.0
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

describe('CalcChangeColors', function () {
	let colors: cool.CalcChangeColors;
	let changes: number;

	beforeEach(function () {
		changes = 0;
		colors = new cool.CalcChangeColors(() => changes++);
	});

	function content(type: string, author: string): cool.CalcChangeContent {
		return { type, author };
	}

	// The colors as the engine tells them, with the given types.
	function table(
		types: cool.CalcChangeTypeColor[] = [],
	): cool.CalcChangeColorTable {
		return { types, unknownAuthor: '#808080' };
	}

	const jane = { name: 'Jane Doe', color: 0xff0000 };
	const john = { name: 'John Smith', color: 0x0000ff };

	it('has no color for a change until the engine told the authors and the colors', function () {
		nodeassert.strictEqual(
			colors.colorOf(content('content', jane.name)),
			undefined,
		);
		nodeassert.strictEqual(colors.colorOf(content('content', '')), undefined);
	});

	it('gives the color of the author once told, and says that the colors changed', function () {
		colors.takeAuthors({ authors: [jane, john] });

		nodeassert.strictEqual(changes, 1);
		nodeassert.strictEqual(
			colors.colorOf(content('content', jane.name)),
			'#ff0000',
		);
		nodeassert.strictEqual(
			colors.colorOf(content('move', john.name)),
			'#0000ff',
		);
	});

	it('gives the color of the type before the color of the author', function () {
		colors.takeAuthors({ authors: [jane] });
		colors.take(table([{ type: 'deleteRows', color: '#00ff00' }]));

		nodeassert.strictEqual(changes, 2);
		nodeassert.strictEqual(
			colors.colorOf(content('deleteRows', jane.name)),
			'#00ff00',
		);
		nodeassert.strictEqual(
			colors.colorOf(content('content', jane.name)),
			'#ff0000',
		);
	});

	it('has no color for an author until the authors name the author', function () {
		colors.takeAuthors({ authors: [jane] });
		colors.take(table());

		nodeassert.strictEqual(
			colors.colorOf(content('content', john.name)),
			undefined,
		);

		colors.takeAuthors({ authors: [jane, john] });
		nodeassert.strictEqual(
			colors.colorOf(content('content', john.name)),
			'#0000ff',
		);
	});

	it('gives the color of an unknown author to a change that names no author', function () {
		colors.takeAuthors({ authors: [jane] });
		colors.take(table());

		nodeassert.strictEqual(colors.colorOf(content('content', '')), '#808080');
	});

	it('keeps the authors when the engine tells the other colors again', function () {
		colors.takeAuthors({ authors: [jane] });
		colors.take(table());

		colors.take(table([{ type: 'move', color: '#00ff00' }]));

		nodeassert.strictEqual(
			colors.colorOf(content('content', jane.name)),
			'#ff0000',
		);
		nodeassert.strictEqual(
			colors.colorOf(content('move', jane.name)),
			'#00ff00',
		);
	});
});
