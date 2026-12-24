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

describe('The sphere that shows where the lights of a 3D scene come from', function () {
	it('a vector and the place it points to stand for the same light', function () {
		nodeassert.deepStrictEqual(cool.LightSphere3D.placeOf([0, 0, 1]), {
			direction: 0,
			elevation: 0,
		});
		nodeassert.deepStrictEqual(cool.LightSphere3D.placeOf(['1', '0', '0']), {
			direction: 90,
			elevation: 0,
		});
		const place = { direction: 214.5, elevation: -32.1 };
		nodeassert.deepStrictEqual(
			cool.LightSphere3D.placeOf(cool.LightSphere3D.vectorOf(place)),
			place,
		);
	});

	it('a light goes a degree a pixel and right round the sphere', function () {
		nodeassert.deepStrictEqual(
			cool.LightSphere3D.placeAfter({ direction: 350, elevation: 10 }, 20, -5),
			{ direction: 10, elevation: 15 },
		);
		nodeassert.deepStrictEqual(
			cool.LightSphere3D.placeAfter({ direction: 5, elevation: 0 }, -10, 0),
			{ direction: 355, elevation: 0 },
		);
	});

	it('a light goes no further than straight above and below', function () {
		const start = { direction: 40, elevation: 80 };
		nodeassert.deepStrictEqual(cool.LightSphere3D.placeAfter(start, 0, -50), {
			direction: 40,
			elevation: 90,
		});
		nodeassert.deepStrictEqual(cool.LightSphere3D.placeAfter(start, 0, 500), {
			direction: 40,
			elevation: -90,
		});
	});

	it('all directions are the same place straight above', function () {
		nodeassert.ok(
			cool.LightSphere3D.isSamePlace(
				{ direction: 0, elevation: 90 },
				{ direction: 120, elevation: 90 },
			),
		);
		nodeassert.ok(
			!cool.LightSphere3D.isSamePlace(
				{ direction: 0, elevation: 0 },
				{ direction: 1, elevation: 0 },
			),
		);
	});
});
