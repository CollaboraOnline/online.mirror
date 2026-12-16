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

namespace cool {
	/// A color with its channels in [0, 1].
	export interface VectorRgb {
		r: number;
		g: number;
		b: number;
	}

	/// Color arithmetic for the vector renderer. The results follow the
	/// engine's basegfx and tools helpers, so the same document reads
	/// the same whether the engine painted it or the client did.
	export namespace VectorColors {
		/// The color of text that carries no color of its own. It is
		/// chosen for contrast against the surface under the text.
		export const AUTOMATIC = 'auto';

		/// The document background before the engine has named one.
		export const DEFAULT_DOCUMENT_BACKGROUND = '#FFFFFF';

		/// The document background of the view this client paints in, as
		/// the engine last reported it for the view.
		export function documentBackground(): string {
			const color =
				app.sectionContainer ?
					app.sectionContainer.getDocumentBackgroundColor().trim()
				:	'';
			return parse(color) ? color : DEFAULT_DOCUMENT_BACKGROUND;
		}

		const RGB_HEX = /^#[0-9a-fA-F]{6}$/;

		/// Read a "#RRGGBB" color. Anything else, the automatic marker
		/// included, has no channels to read and gives undefined.
		export function parse(color: string | undefined): VectorRgb | undefined {
			if (!color || !RGB_HEX.test(color)) return undefined;
			const value = Number.parseInt(color.substring(1), 16);
			return {
				r: ((value >> 16) & 0xff) / 255,
				g: ((value >> 8) & 0xff) / 255,
				b: (value & 0xff) / 255,
			};
		}

		export function format(color: VectorRgb): string {
			const channel = (value: number): string => {
				const byte = Math.round(clamp(value) * 255);
				const digits = byte.toString(16).toUpperCase();
				return byte < 16 ? '0' + digits : digits;
			};
			return '#' + channel(color.r) + channel(color.g) + channel(color.b);
		}

		/// The color a fill shows over what lies behind it, when the fill
		/// lets a share of that show through: transparency 0 is the fill
		/// alone and 1 is what lies behind alone. A color that cannot be
		/// read leaves the fill as it was given.
		export function blend(
			fill: string,
			behind: string,
			transparency: number,
		): string {
			const front = parse(fill);
			const back = parse(behind);
			if (!front || !back) return fill;
			const opacity = 1 - transparency;
			return format({
				r: front.r * opacity + back.r * transparency,
				g: front.g * opacity + back.g * transparency,
				b: front.b * opacity + back.b * transparency,
			});
		}

		function clamp(value: number): number {
			return Math.min(1, Math.max(0, value));
		}

		function srgbToLinear(value: number): number {
			return value < 0.04045 ?
					value / 12.92
				:	Math.pow((value + 0.055) / 1.055, 2.4);
		}

		function linearToSrgb(value: number): number {
			return value <= 0.0031308 ?
					value * 12.92
				:	1.055 * Math.pow(value, 1 / 2.4) - 0.055;
		}

		/// Relative luminance following WCAG 2.1, in [0, 1].
		export function wcagLuminance(color: VectorRgb): number {
			return (
				srgbToLinear(clamp(color.r)) * 0.2126 +
				srgbToLinear(clamp(color.g)) * 0.7152 +
				srgbToLinear(clamp(color.b)) * 0.0722
			);
		}

		/// The WCAG 2.1 contrast ratio that text needs against its surface.
		export const TEXT_CONTRAST = 4.5;

		/// The contrast ratio a fill keeps against the page it lies on.
		export const SURFACE_CONTRAST = 1.5;

		/// The WCAG 2.1 contrast ratio of two luminances, from 1 to 21.
		export function contrastOfLuminances(
			first: number,
			second: number,
		): number {
			return (
				(Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
			);
		}

		/// The WCAG 2.1 contrast ratio of two colors, or undefined when one
		/// cannot be read.
		export function contrast(
			first: string,
			second: string,
		): number | undefined {
			const firstRgb = parse(first);
			const secondRgb = parse(second);
			if (!firstRgb || !secondRgb) return undefined;
			return contrastOfLuminances(
				wcagLuminance(firstRgb),
				wcagLuminance(secondRgb),
			);
		}

		// The luminance a color needs to reach the ratio above a darker one.
		function luminanceAbove(darker: number, ratio: number): number {
			return ratio * (darker + 0.05) - 0.05;
		}

		// The luminance a color needs to reach the ratio below a lighter one.
		function luminanceBelow(lighter: number, ratio: number): number {
			return (lighter + 0.05) / ratio - 0.05;
		}

		// The lowest luminance of a light variant.
		const LIGHT_VARIANT_LUMINANCE = 0.5;

		// The lightest surface on which every light variant reaches the
		// text contrast.
		const DARK_SURFACE_LUMINANCE =
			(LIGHT_VARIANT_LUMINANCE + 0.05) / TEXT_CONTRAST - 0.05;

		// The color at the target luminance, with its hue kept. Black comes
		// back gray, and a channel above 1.0 desaturates to fit.
		function withLuminance(color: VectorRgb, target: number): string {
			const luminance = wcagLuminance(color);
			let r: number;
			let g: number;
			let b: number;
			if (luminance < 0.001) {
				r = g = b = target;
			} else {
				const ratio = target / luminance;
				r = srgbToLinear(clamp(color.r)) * ratio;
				g = srgbToLinear(clamp(color.g)) * ratio;
				b = srgbToLinear(clamp(color.b)) * ratio;
			}

			const brightest = Math.max(r, g, b);
			if (brightest > 1.0) {
				const desaturate = (1.0 - target) / (brightest - target);
				r = target + (r - target) * desaturate;
				g = target + (g - target) * desaturate;
				b = target + (b - target) * desaturate;
			}

			return format({
				r: linearToSrgb(r),
				g: linearToSrgb(g),
				b: linearToSrgb(b),
			});
		}

		// The highest WCAG luminance of a dark color, as a byte.
		const DARK_LUMINANCE_BYTE = 87;

		/// True for a color dark enough to carry light text. The
		/// thresholds are the engine's: a byte of WCAG luminance at 87
		/// or below, and for the default shape fill the weighted
		/// luminance at 62 or below.
		export function isDark(color: string): boolean {
			const rgb = parse(color);
			if (!rgb) return false;

			const red = Math.round(rgb.r * 255);
			const green = Math.round(rgb.g * 255);
			const blue = Math.round(rgb.b * 255);

			if (red === 0x72 && green === 0x9f && blue === 0xcf) {
				const weighted = (blue * 29 + green * 151 + red * 76) >> 8;
				return weighted <= 62;
			}

			return Math.trunc(wcagLuminance(rgb) * 255) <= DARK_LUMINANCE_BYTE;
		}

		/// Map a color to a lighter variant so it stays readable on a
		/// dark background. A dark input comes back bright and a bright
		/// input comes back a little darker, both above half luminance.
		/// Saturated colors keep their hue instead of washing out.
		export function getLightVariant(color: string): string {
			const rgb = parse(color);
			if (!rgb) return color;

			const red = clamp(rgb.r);
			const green = clamp(rgb.g);
			const blue = clamp(rgb.b);

			// Saturation in sRGB space, which sets the luminance cap.
			const maxChannel = Math.max(red, green, blue);
			const minChannel = Math.min(red, green, blue);
			const saturation =
				maxChannel < 0.001 ? 0 : (maxChannel - minChannel) / maxChannel;

			const luminance = wcagLuminance({ r: red, g: green, b: blue });

			const maximumOutput = 1.0;
			const minimumOutput = LIGHT_VARIANT_LUMINANCE;
			const cap = maximumOutput - saturation * (maximumOutput - minimumOutput);

			// Flip the input luminance into the range between the cap
			// and the floor.
			const target = cap - luminance * (cap - minimumOutput);

			return withLuminance({ r: red, g: green, b: blue }, target);
		}

		/// The light variant of a text color, made lighter until it reaches
		/// the text contrast against the surface, or white where it cannot.
		export function getReadableVariant(color: string, surface: string): string {
			const light = getLightVariant(color);
			const lightRgb = parse(light);
			const surfaceRgb = parse(surface);
			if (!lightRgb || !surfaceRgb) return light;

			const surfaceLuminance = wcagLuminance(surfaceRgb);
			const needed = luminanceAbove(surfaceLuminance, TEXT_CONTRAST);
			if (wcagLuminance(lightRgb) >= needed) return light;
			return withLuminance(lightRgb, Math.min(1, needed));
		}

		/// Move a dark fill away from the dark page until the two reach the
		/// surface contrast, with the order of the fills kept. The fills up to
		/// the dark surface luminance spread out above the page. Where that
		/// would be too light for light text, the fills up to the surface
		/// contrast above the page go below it instead.
		export function getVisibleVariant(color: string, page: string): string {
			const rgb = parse(color);
			const pageRgb = parse(page);
			if (!rgb || !pageRgb) return color;

			const luminance = wcagLuminance(rgb);
			const pageLuminance = wcagLuminance(pageRgb);
			const above = luminanceAbove(pageLuminance, SURFACE_CONTRAST);
			if (above <= DARK_SURFACE_LUMINANCE) {
				if (luminance >= DARK_SURFACE_LUMINANCE) return color;
				const share = luminance / DARK_SURFACE_LUMINANCE;
				return withLuminance(
					rgb,
					above + share * (DARK_SURFACE_LUMINANCE - above),
				);
			}

			if (luminance >= above) return color;
			const below = luminanceBelow(pageLuminance, SURFACE_CONTRAST);
			return withLuminance(rgb, (luminance / above) * below);
		}

		// The highest luminance of a dark color.
		const MID_TONE_LUMINANCE = DARK_LUMINANCE_BYTE / 255;

		// The luminance range above the mid tones over which a gray comes
		// down to the dark surface luminance.
		const LIGHT_GRAY_RANGE = 0.2;

		// The exponent of the saturation. The result is the share of its
		// luminance that a color keeps, so a pastel keeps almost none.
		const VIVID_POWER = 3.5;

		// The share of its luminance above the dark surface that a fill
		// keeps.
		const KEPT_SHARE = 0.09;

		// The luminance of a gray fill before the kept share applies. A mid
		// tone stays, a lighter gray comes down to the dark surface
		// luminance, and white to the darkest.
		function grayTarget(luminance: number, darkest: number): number {
			if (luminance <= MID_TONE_LUMINANCE) return luminance;

			const above = luminance - MID_TONE_LUMINANCE;
			if (above <= LIGHT_GRAY_RANGE)
				return (
					MID_TONE_LUMINANCE -
					(above / LIGHT_GRAY_RANGE) *
						(MID_TONE_LUMINANCE - DARK_SURFACE_LUMINANCE)
				);

			const lightest = 1 - MID_TONE_LUMINANCE - LIGHT_GRAY_RANGE;
			return (
				DARK_SURFACE_LUMINANCE -
				((above - LIGHT_GRAY_RANGE) / lightest) *
					(DARK_SURFACE_LUMINANCE - darkest)
			);
		}

		/// Map a fill to a darker one for a dark background. White lands on
		/// the background, or on the dark surface luminance where the
		/// background is lighter. A mid tone or a vivid color keeps a small
		/// share of its luminance, so it stays lighter than a light gray or
		/// a pastel. White text reaches the text contrast on every result.
		export function getDarkVariant(color: string, background: string): string {
			const rgb = parse(color);
			if (!rgb) return color;

			const red = clamp(rgb.r);
			const green = clamp(rgb.g);
			const blue = clamp(rgb.b);

			const luminance = wcagLuminance({ r: red, g: green, b: blue });
			if (luminance <= DARK_SURFACE_LUMINANCE) return color;

			const maxChannel = Math.max(red, green, blue);
			const minChannel = Math.min(red, green, blue);
			const saturation =
				maxChannel < 0.001 ? 0 : (maxChannel - minChannel) / maxChannel;

			const backgroundRgb = parse(background);
			const backgroundLuminance =
				backgroundRgb ? wcagLuminance(backgroundRgb) : 0;
			const darkest = Math.min(backgroundLuminance, DARK_SURFACE_LUMINANCE);

			// A vivid color moves from the gray target back towards its own
			// luminance.
			const gray = grayTarget(luminance, darkest);
			const vivid =
				gray + Math.pow(saturation, VIVID_POWER) * (luminance - gray);
			const target =
				vivid > DARK_SURFACE_LUMINANCE ?
					DARK_SURFACE_LUMINANCE + (vivid - DARK_SURFACE_LUMINANCE) * KEPT_SHARE
				:	vivid;

			// The target is below the input, so the ratio keeps every
			// channel in range and the hue as it was.
			const ratio = target / luminance;
			return format({
				r: linearToSrgb(srgbToLinear(red) * ratio),
				g: linearToSrgb(srgbToLinear(green) * ratio),
				b: linearToSrgb(srgbToLinear(blue) * ratio),
			});
		}
	}
}
