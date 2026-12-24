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

namespace cool {
	/// Where a light comes from, in degrees: round the vertical from the viewer to the right, from
	/// 0 up to 360, and above the horizontal, from -90 to 90.
	export interface LightPlace {
		direction: number;
		elevation: number;
	}

	/// A light that is on: its number, counted from 0, its color as #rrggbb, and where it comes
	/// from.
	export interface SphereLight {
		light: number;
		color: string;
		place: LightPlace;
	}

	/*
		A sphere in the light of a 3D scene, seen from the front. The light that is chosen stands as
		a dot on the side it comes from, larger where it is nearer to the viewer. The sphere covers
		it where it comes from behind.
	*/
	export class LightSphere3D {
		/// how far the light stands from the middle of the sphere, as a part of the size of the
		/// picture
		private static readonly lightDistance = 0.4;

		/// the radius of the sphere and of the dot, and how far the eye is from the middle, as
		/// parts of the distance of the light
		private static readonly sphereRadius = 0.7;
		private static readonly dotRadius = 0.18;
		private static readonly eyeDistance = 5;

		/// how much of the light the sphere throws back
		private static readonly brightness = 0.8;

		/// a grey that shows on a light and on a dark background
		private static readonly outline = '#808080';

		/// the pixels a pointer goes before it drags a light
		private static readonly dragStart = 3;

		/// The size is of the sides of the picture, in CSS pixels.
		constructor(
			public readonly canvas: HTMLCanvasElement,
			private readonly size: number,
		) {}

		/// The vector of length 1 that points to a light at the given place. x points right, y
		/// points up and z points to the viewer.
		static vectorOf(place: LightPlace): number[] {
			const direction = (place.direction * Math.PI) / 180;
			const elevation = (place.elevation * Math.PI) / 180;
			return [
				Math.cos(elevation) * Math.sin(direction),
				Math.sin(elevation),
				Math.cos(elevation) * Math.cos(direction),
			];
		}

		/// The place of a light that a vector points to, with one decimal.
		static placeOf(vector: (number | string)[]): LightPlace {
			const [x, y, z] = vector.map(Number);
			const degrees = 180 / Math.PI;
			return LightSphere3D.rounded({
				direction: Math.atan2(x, z) * degrees,
				elevation: Math.atan2(y, Math.hypot(x, z)) * degrees,
			});
		}

		/// Whether two places are the same but for the rounding on the way to the engine and back.
		static isSamePlace(one: LightPlace, other: LightPlace): boolean {
			const [x, y, z] = LightSphere3D.vectorOf(one);
			const [u, v, w] = LightSphere3D.vectorOf(other);
			return Math.hypot(x - u, y - v, z - w) < 0.003;
		}

		/// Whether the pointer has moved far enough to drag a light.
		static isDrag(dx: number, dy: number): boolean {
			return Math.hypot(dx, dy) >= LightSphere3D.dragStart;
		}

		/// The place of a light after a drag, at one degree per pixel. The direction can go all the
		/// way around. The elevation stops straight above and straight below.
		static placeAfter(start: LightPlace, dx: number, dy: number): LightPlace {
			return LightSphere3D.rounded({
				direction: start.direction + dx,
				elevation: Math.min(90, Math.max(-90, start.elevation - dy)),
			});
		}

		/// Draws the sphere, lit by the given lights and by the ambient light. Also draws the dot
		/// of the chosen light, if it is one of the given lights.
		public draw(lights: SphereLight[], chosen: number, ambient: string): void {
			const scale = Math.max(1, window.devicePixelRatio || 1);
			const pixels = Math.round(this.size * scale);
			const canvas = this.canvas;
			if (canvas.width !== pixels || canvas.height !== pixels) {
				canvas.width = pixels;
				canvas.height = pixels;
			}
			const context = canvas.getContext('2d');
			if (!context) return;

			context.setTransform(1, 0, 0, 1, 0, 0);
			context.globalCompositeOperation = 'source-over';
			context.clearRect(0, 0, pixels, pixels);
			this.drawSphere(context, pixels, lights, ambient);

			const light = lights.find((one) => one.light === chosen);
			if (!light) return;
			context.setTransform(pixels / this.size, 0, 0, pixels / this.size, 0, 0);
			context.lineWidth = 1;
			this.drawDot(context, light);
		}

		private drawSphere(
			context: CanvasRenderingContext2D,
			pixels: number,
			lights: SphereLight[],
			ambient: string,
		): void {
			const radius =
				LightSphere3D.sphereRadius * LightSphere3D.lightDistance * pixels;
			const middle = pixels / 2;
			const shining = lights.map((light) => ({
				color: LightSphere3D.channels(light.color),
				at: LightSphere3D.vectorOf(light.place),
			}));
			const fromAllSides = LightSphere3D.channels(ambient);
			const image = context.createImageData(pixels, pixels);
			for (let row = 0; row < pixels; row++) {
				for (let column = 0; column < pixels; column++) {
					const right = column + 0.5 - middle;
					const up = middle - row - 0.5;
					// the edge fades over one pixel
					const covered = radius - Math.hypot(right, up) + 0.5;
					if (covered <= 0) continue;

					const x = right / radius;
					const y = up / radius;
					const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
					const lit = fromAllSides.slice();
					for (const { color, at } of shining) {
						const facing = x * at[0] + y * at[1] + z * at[2];
						if (facing <= 0) continue;
						for (let channel = 0; channel < 3; channel++)
							lit[channel] += color[channel] * facing;
					}
					const pixel = (row * pixels + column) * 4;
					for (let channel = 0; channel < 3; channel++)
						image.data[pixel + channel] =
							lit[channel] * LightSphere3D.brightness;
					image.data[pixel + 3] = Math.min(1, covered) * 255;
				}
			}
			context.putImageData(image, 0, 0);
		}

		private drawDot(
			context: CanvasRenderingContext2D,
			light: SphereLight,
		): void {
			const vector = LightSphere3D.vectorOf(light.place);
			const at = this.seenAt(vector);
			const isBehind = vector[2] < 0;
			const radius =
				LightSphere3D.dotRadius *
				LightSphere3D.lightDistance *
				this.size *
				at.scale;
			// a dot behind the sphere goes under what is drawn already
			context.globalCompositeOperation =
				isBehind ? 'destination-over' : 'source-over';
			context.strokeStyle = LightSphere3D.outline;
			context.fillStyle = light.color;
			context.beginPath();
			context.arc(at.x, at.y, radius, 0, 2 * Math.PI);
			// the outline covers the edge of the dot
			if (isBehind) context.stroke();
			context.fill();
			if (!isBehind) context.stroke();
		}

		/// Where the eye sees a point of the scene in the picture, and how much larger or smaller
		/// than a thing in the middle.
		private seenAt(point: number[]): { x: number; y: number; scale: number } {
			const scale =
				LightSphere3D.eyeDistance / (LightSphere3D.eyeDistance - point[2]);
			const distance = LightSphere3D.lightDistance * this.size * scale;
			return {
				x: this.size / 2 + point[0] * distance,
				y: this.size / 2 - point[1] * distance,
				scale: scale,
			};
		}

		/// red, green and blue of a color #rrggbb, from 0 to 255
		private static channels(color: string): number[] {
			const value = parseInt(color.replace('#', ''), 16) || 0;
			return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
		}

		private static rounded(place: LightPlace): LightPlace {
			const tenths = (degrees: number) => Math.round(degrees * 10);
			return {
				direction: (((tenths(place.direction) % 3600) + 3600) % 3600) / 10,
				elevation: tenths(place.elevation) / 10,
			};
		}
	}
}
