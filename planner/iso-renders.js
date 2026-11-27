// Isometric renders (iso-renders/, made by scripts/generate_iso_renders.js):
// pictures of a building's blueprint from the front corner and the back
// corner, for the preview's Front and Back views and for tray thumbnails of
// buildings with no photo.

import { activeStyleFile } from "./catalog.js";

let manifest = {}; // "<styleFile>::<shapeId>" -> "iso-renders/<style>/<id>"

// Resolves once the list of renders is loaded (empty if it can't be).
export const isoRendersLoaded = (async () => {
	try {
		const response = await fetch("iso-renders/manifest.json");
		manifest = response.ok ? await response.json() : {};
	} catch {
		manifest = {};
	}
})();

// The shape's render from the front or back ("front" | "back"), or null.
export function getIsoRender(shape, view = "front") {
	const base = shape && manifest[`${shape.styleFile || activeStyleFile}::${shape.id}`];
	return base ? `${base}_${view}.webp` : null;
}
