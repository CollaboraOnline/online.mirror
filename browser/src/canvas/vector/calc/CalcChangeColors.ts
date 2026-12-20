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

/*
 * The colors of the marks of tracked changes. The engine sends them as .uno:TrackedChangeColors
 * with the first content of a view, and again when they change. A change has the color of its
 * type when the type has one, otherwise the color of its author.
 */

namespace cool {
	/// The color of the changes of one type.
	export interface CalcChangeTypeColor {
		/// The type, by the name a tracked change gives it.
		type: string;
		color: string;
	}

	/// The color of the changes of one author.
	export interface CalcChangeAuthorColor {
		name: string;
		color: string;
	}

	/// The colors of the tracked changes of a document.
	export interface CalcChangeColorTable {
		/// The types of change that have a color of their own.
		types: CalcChangeTypeColor[];
		/// The authors that the change track of the document names.
		authors: CalcChangeAuthorColor[];
		/// The color of the changes of any other author.
		unknownAuthor: string;
	}

	export class CalcChangeColors {
		private readonly _onChanged: () => void;
		private _types = new Map<string, string>();
		private _authors = new Map<string, string>();
		private _unknownAuthor: string | undefined = undefined;

		/// onChanged is called when the colors changed.
		constructor(onChanged: () => void) {
			this._onChanged = onChanged;
		}

		/// The color of the mark of a tracked change. Undefined until the engine told it.
		colorOf(content: CalcChangeContent): string | undefined {
			const color =
				this._types.get(content.type) ?? this._authors.get(content.author);
			if (color !== undefined) return color;
			// A named author that is missing is new, and comes with the next colors.
			return content.author === '' ? this._unknownAuthor : undefined;
		}

		/// Take the colors that the engine told.
		take(table: CalcChangeColorTable): void {
			this._types = new Map(
				table.types.map((entry) => [entry.type, entry.color]),
			);
			this._authors = new Map(
				table.authors.map((entry) => [entry.name, entry.color]),
			);
			this._unknownAuthor = table.unknownAuthor;
			this._onChanged();
		}
	}
}
