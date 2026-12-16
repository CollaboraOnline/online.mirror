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

describe('VectorColors', function () {
	const luminanceOf = (color: string): number => {
		const rgb = cool.VectorColors.parse(color);
		nodeassert.ok(rgb, 'not a readable color: ' + color);
		return cool.VectorColors.wcagLuminance(rgb);
	};

	describe('reading and writing colors', function () {
		it('reads the channels of a hex color', function () {
			const color = cool.VectorColors.parse('#336699');
			nodeassert.ok(Math.abs(color.r - 0x33 / 255) < 1e-9);
			nodeassert.ok(Math.abs(color.g - 0x66 / 255) < 1e-9);
			nodeassert.ok(Math.abs(color.b - 0x99 / 255) < 1e-9);
		});

		it('has no channels to read for the automatic marker', function () {
			nodeassert.strictEqual(
				cool.VectorColors.parse(cool.VectorColors.AUTOMATIC),
				undefined,
			);
		});

		it('has no channels to read for a color with a bad digit', function () {
			nodeassert.strictEqual(cool.VectorColors.parse('#12345G'), undefined);
			nodeassert.strictEqual(cool.VectorColors.parse('#1234567'), undefined);
		});

		it('writes a color back as it was read', function () {
			nodeassert.strictEqual(
				cool.VectorColors.format(cool.VectorColors.parse('#0A1B2C')),
				'#0A1B2C',
			);
		});
	});

	describe('telling dark from light', function () {
		it('calls the dark document background dark', function () {
			nodeassert.ok(cool.VectorColors.isDark('#1C1C1C'));
		});

		it('calls the light document background light', function () {
			nodeassert.ok(!cool.VectorColors.isDark('#FFFFFF'));
		});

		it('puts the threshold at a luminance byte of 87', function () {
			// The engine compares a byte of WCAG luminance against 87,
			// and for grey that byte crosses 87 between 9E and 9F.
			const belowThreshold = '#9E9E9E';
			const aboveThreshold = '#9F9F9F';
			nodeassert.ok(Math.trunc(luminanceOf(belowThreshold) * 255) <= 87);
			nodeassert.ok(Math.trunc(luminanceOf(aboveThreshold) * 255) > 87);
			nodeassert.ok(cool.VectorColors.isDark(belowThreshold));
			nodeassert.ok(!cool.VectorColors.isDark(aboveThreshold));
		});

		it('has no answer for a color it cannot read', function () {
			nodeassert.ok(!cool.VectorColors.isDark(cool.VectorColors.AUTOMATIC));
		});
	});

	describe('mixing a fill with what lies behind it', function () {
		it('shows the fill alone when it lets nothing through', function () {
			nodeassert.strictEqual(
				cool.VectorColors.blend('#FF0000', '#0000FF', 0),
				'#FF0000',
			);
		});

		it('shows what lies behind in the share the fill lets through', function () {
			// A tenth of white over the dark background stays dark.
			const mixed = cool.VectorColors.blend('#FFFFFF', '#1C1C1C', 0.9);
			nodeassert.strictEqual(mixed, '#333333');
			nodeassert.ok(cool.VectorColors.isDark(mixed));
		});

		it('leaves a fill alone when a color cannot be read', function () {
			nodeassert.strictEqual(
				cool.VectorColors.blend('#FF0000', cool.VectorColors.AUTOMATIC, 0.5),
				'#FF0000',
			);
		});
	});

	describe('the light variant', function () {
		// The same expectations the engine's BColorTest makes: whatever
		// goes in, the result is a color that carries on a dark
		// background.
		const readable = (color: string): boolean => {
			const light = cool.VectorColors.getLightVariant(color);
			const luminance = luminanceOf(light);
			return luminance >= 0.5 - 1e-6 && luminance <= 1 + 1e-6;
		};

		it('lifts dark colors above half luminance', function () {
			for (const color of [
				'#000000',
				'#1A1A1A',
				'#331A1A',
				'#000080',
				'#4D1A33',
			])
				nodeassert.ok(readable(color), color);
		});

		it('keeps light colors above half luminance', function () {
			for (const color of ['#E6E6E6', '#FFFFFF', '#CCCCB3', '#B3CCE6'])
				nodeassert.ok(readable(color), color);
		});

		it('keeps the hue of a saturated color', function () {
			// Dark blue comes back a brighter blue, not white: blue
			// stays the largest channel.
			const light = cool.VectorColors.parse(
				cool.VectorColors.getLightVariant('#000080'),
			);
			nodeassert.ok(light.b > light.r);
			nodeassert.ok(light.b > light.g);
		});

		it('leaves a color it cannot read alone', function () {
			nodeassert.strictEqual(
				cool.VectorColors.getLightVariant(cool.VectorColors.AUTOMATIC),
				cool.VectorColors.AUTOMATIC,
			);
		});
	});

	describe('contrast', function () {
		it('runs from 1 for equal colors to 21 for black and white', function () {
			nodeassert.strictEqual(
				cool.VectorColors.contrast('#336699', '#336699'),
				1,
			);
			const widest = cool.VectorColors.contrast('#000000', '#FFFFFF');
			nodeassert.ok(Math.abs(widest - 21) < 1e-9);
			nodeassert.strictEqual(
				cool.VectorColors.contrast('#FFFFFF', '#000000'),
				widest,
			);
		});

		it('has no answer for a color it cannot read', function () {
			nodeassert.strictEqual(
				cool.VectorColors.contrast('#000000', cool.VectorColors.AUTOMATIC),
				undefined,
			);
		});
	});

	describe('the readable variant', function () {
		const readableOn = (color: string, surface: string): number =>
			cool.VectorColors.contrast(
				cool.VectorColors.getReadableVariant(color, surface),
				surface,
			);

		it('is the light variant where that already reads', function () {
			nodeassert.strictEqual(
				cool.VectorColors.getReadableVariant('#000080', '#1C1C1C'),
				cool.VectorColors.getLightVariant('#000080'),
			);
		});

		it('reaches the text contrast on a surface too light for the light variant', function () {
			for (const surface of ['#606060', '#805000']) {
				nodeassert.ok(
					cool.VectorColors.contrast(
						cool.VectorColors.getLightVariant('#000080'),
						surface,
					) < cool.VectorColors.TEXT_CONTRAST,
					surface,
				);
				for (const color of ['#000080', '#800000', '#000000', '#336699'])
					nodeassert.ok(
						readableOn(color, surface) >=
							cool.VectorColors.TEXT_CONTRAST - 0.05,
						color + ' on ' + surface,
					);
			}
		});

		it('keeps the hue of a saturated color it makes lighter', function () {
			const readable = cool.VectorColors.parse(
				cool.VectorColors.getReadableVariant('#000080', '#606060'),
			);
			nodeassert.ok(readable.b > readable.r);
			nodeassert.ok(readable.b > readable.g);
		});

		it('comes back white on a surface too light to reach the contrast', function () {
			nodeassert.strictEqual(
				cool.VectorColors.getReadableVariant('#000080', '#9E9E9E'),
				'#FFFFFF',
			);
		});

		it('leaves a color it cannot read alone', function () {
			nodeassert.strictEqual(
				cool.VectorColors.getReadableVariant(
					cool.VectorColors.AUTOMATIC,
					'#1C1C1C',
				),
				cool.VectorColors.AUTOMATIC,
			);
		});
	});

	describe('the visible variant', function () {
		const PAGE = '#1C1C1C';
		const visible = (color: string, page = PAGE): string =>
			cool.VectorColors.getVisibleVariant(color, page);
		// A yellow page turns lighter than the dark fills on it.
		const LIGHTER_PAGE = cool.VectorColors.getDarkVariant('#FFFF00', PAGE);

		it('raises a fill that merges with the page to at least the surface contrast', function () {
			for (const color of ['#000000', '#102030', '#1C1C1C']) {
				const drawn = visible(color);
				nodeassert.ok(luminanceOf(drawn) > luminanceOf(PAGE), color);
				nodeassert.ok(
					cool.VectorColors.contrast(drawn, PAGE) >=
						cool.VectorColors.SURFACE_CONTRAST - 0.005,
					color,
				);
			}
		});

		it('keeps the order of the dark fills', function () {
			for (const page of [PAGE, LIGHTER_PAGE]) {
				let previous = -1;
				for (const color of ['#000000', '#101010', '#202020', '#303030']) {
					const drawn = luminanceOf(visible(color, page));
					nodeassert.ok(drawn > previous, color + ' on ' + page);
					previous = drawn;
				}
			}
		});

		it('moves a fill below a page too light for light text on a fill above it', function () {
			const gray = cool.VectorColors.getDarkVariant('#808080', PAGE);
			for (const color of ['#000000', gray]) {
				const drawn = visible(color, LIGHTER_PAGE);
				nodeassert.ok(luminanceOf(drawn) < luminanceOf(LIGHTER_PAGE), color);
				nodeassert.ok(
					cool.VectorColors.contrast(drawn, LIGHTER_PAGE) >=
						cool.VectorColors.SURFACE_CONTRAST - 0.005,
					color,
				);
				nodeassert.ok(
					cool.VectorColors.contrast('#FFFFFF', drawn) >=
						cool.VectorColors.TEXT_CONTRAST,
					color,
				);
			}
		});

		it('keeps the hue of a saturated color', function () {
			const drawn = cool.VectorColors.parse(visible('#000040'));
			nodeassert.ok(drawn.b > drawn.r);
			nodeassert.ok(drawn.b > drawn.g);
		});

		it('leaves a fill that stands out from the page alone', function () {
			for (const color of ['#CC0000', '#808080', '#FFFFFF'])
				nodeassert.strictEqual(visible(color), color);
		});

		it('leaves a color it cannot read alone', function () {
			nodeassert.strictEqual(
				visible(cool.VectorColors.AUTOMATIC),
				cool.VectorColors.AUTOMATIC,
			);
		});
	});

	describe('dark variant', function () {
		const BACKGROUND = '#1C1C1C';
		const darkVariant = (color: string): string =>
			cool.VectorColors.getDarkVariant(color, BACKGROUND);

		it('turns white into the background', function () {
			nodeassert.strictEqual(darkVariant('#FFFFFF'), BACKGROUND);
		});

		it('turns light colors dark', function () {
			for (const color of ['#FFFFFF', '#E6E6E6', '#FFEE99', '#B3CCE6'])
				nodeassert.ok(cool.VectorColors.isDark(darkVariant(color)), color);
		});

		it('turns a lighter color darker', function () {
			const fromLighter = luminanceOf(darkVariant('#F2F2F2'));
			const fromDarker = luminanceOf(darkVariant('#BFBFBF'));
			nodeassert.ok(fromLighter < fromDarker);
		});

		it('keeps the hue of a saturated color', function () {
			// Yellow comes back a dark yellow, not black: red and green stay
			// above blue.
			const dark = cool.VectorColors.parse(darkVariant('#FFFF00'));
			nodeassert.ok(dark.r > dark.b);
			nodeassert.ok(dark.g > dark.b);
			const yellow = luminanceOf(darkVariant('#FFFF00'));
			nodeassert.ok(yellow > luminanceOf(BACKGROUND));
		});

		it('leaves a dark color alone', function () {
			for (const color of ['#000000', '#102030', '#800000', '#000080'])
				nodeassert.strictEqual(darkVariant(color), color);
		});

		it('carries white text at the text contrast', function () {
			for (const fill of [
				'#FFFFFF',
				'#FFEE99',
				'#FFFF00',
				'#FF0000',
				'#729FCF',
				'#808080',
				'#9E9E9E',
			])
				nodeassert.ok(
					cool.VectorColors.contrast('#FFFFFF', darkVariant(fill)) >=
						cool.VectorColors.TEXT_CONTRAST,
					fill,
				);
		});

		it('turns white darker than a lighter background, so light text reads on it', function () {
			const background = '#606060';
			const drawn = cool.VectorColors.getDarkVariant('#FFFFFF', background);
			nodeassert.ok(luminanceOf(drawn) < luminanceOf(background), drawn);
			nodeassert.ok(
				cool.VectorColors.contrast(
					cool.VectorColors.getLightVariant('#FFFFFF'),
					drawn,
				) >=
					cool.VectorColors.TEXT_CONTRAST - 0.01,
				drawn,
			);
		});

		it('keeps a mid tone and a vivid color lighter than a light gray and a pastel', function () {
			const midGray = luminanceOf(darkVariant('#808080'));
			nodeassert.ok(midGray < luminanceOf('#808080'));
			nodeassert.ok(midGray > luminanceOf(darkVariant('#E6E6E6')));

			const yellow = luminanceOf(darkVariant('#FFFF00'));
			nodeassert.ok(yellow > luminanceOf(darkVariant('#FFEE99')));
			nodeassert.ok(yellow > luminanceOf(darkVariant('#F2F2F2')));
		});

		it('turns the grays from black to white into colors without a jump', function () {
			// Two neighbors come back a step apart at most.
			const gray = (level: number): string => {
				const digits = level.toString(16).toUpperCase().padStart(2, '0');
				return '#' + digits + digits + digits;
			};
			let previous = luminanceOf(darkVariant(gray(0)));
			for (let level = 1; level <= 0xff; level++) {
				const drawn = luminanceOf(darkVariant(gray(level)));
				nodeassert.ok(Math.abs(previous - drawn) < 0.01, gray(level));
				previous = drawn;
			}
		});

		it('leaves a color it cannot read alone', function () {
			nodeassert.strictEqual(
				darkVariant(cool.VectorColors.AUTOMATIC),
				cool.VectorColors.AUTOMATIC,
			);
		});
	});
});
