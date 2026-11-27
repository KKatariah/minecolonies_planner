// Isometric renders (iso-renders/, made by scripts/generate_iso_renders.js):
// pictures of a building's blueprint from the front corner and the back
// corner, for the preview's Front and Back views and for tray thumbnails
// (style photos are only used where a building has no render).

import { activeStyleFile } from "./catalog.js";

let manifest = {}; // "<styleFile>::<shapeId>" -> "iso-renders/<style>/<id>"

// Whether the list below has arrived (or failed to). Until then
// getIsoRender() can't tell "no render" from "not known yet", so callers
// that would fall back to photos wait for isoRendersLoaded instead.
export let isoRendersReady = false;

// Resolves once the list of renders is loaded (empty if it can't be).
export const isoRendersLoaded = (async () => {
	try {
		const response = await fetch("iso-renders/manifest.json");
		manifest = response.ok ? await response.json() : {};
	} catch {
		manifest = {};
	} finally {
		isoRendersReady = true;
	}
})();

// The shape's render from the front or back ("front" | "back"), or null.
export function getIsoRender(shape, view = "front") {
	const base = shape && manifest[`${shape.styleFile || activeStyleFile}::${shape.id}`];
	return base ? `${base}_${view}.webp` : null;
}
