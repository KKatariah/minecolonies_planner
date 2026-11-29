// Isometric renders (iso-renders/, made by scripts/generate_iso_renders.js):
// pictures of a building's blueprint from the front corner and the back
// corner, for the preview's Front and Back views, a small copy of the front
// for tray thumbnails (style photos are only used where a building has no
// render), and one from straight above for the top-down views. Which
// buildings have them comes with their style (catalog.js getRenderBase).

import { getRenderBase } from "./catalog.js";

// The shape's render ("front" | "back" | "top" | "thumb"), or null.
export function getIsoRender(shape, view = "front") {
	const base = getRenderBase(shape);
	return base ? `${base}_${view}.webp` : null;
}
