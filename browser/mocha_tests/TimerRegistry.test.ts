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

describe('TimerRegistry', function () {
	// A window that counts its animation frames from 1, as each browser window does.
	function makeWindow() {
		const pending = new Map<number, () => void>();
		let lastId = 0;
		return {
			pending,
			requestAnimationFrame: (callback: () => void) => {
				pending.set(++lastId, callback);
				return lastId;
			},
			cancelAnimationFrame: (id: number) => pending.delete(id),
		};
	}

	it('keeps apart the frames of two windows that share an id', function () {
		const registry = new TimerRegistry();
		const first = makeWindow();
		const second = makeWindow();

		const firstFrame = registry.requestAnimationFrame(
			'first',
			() => {},
			first as any,
		);
		registry.requestAnimationFrame('second', () => {}, second as any);

		registry.cancelAnimationFrame(firstFrame);
		nodeassert.equal(first.pending.size, 0);
		nodeassert.equal(second.pending.size, 1);
		nodeassert.equal(registry.hasActive('first'), false);
		nodeassert.equal(registry.hasActive('second'), true);
	});

	it('keeps a frame that a callback asks another window for', function () {
		const registry = new TimerRegistry();
		const first = makeWindow();
		const second = makeWindow();

		registry.requestAnimationFrame(
			'update',
			() => {
				registry.requestAnimationFrame('update', () => {}, second as any);
			},
			first as any,
		);
		first.pending.get(1)();

		nodeassert.equal(registry.hasActive('update'), true);
	});
});
