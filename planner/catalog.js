// The building catalog: every style's shapes, which style the tray is
// showing, and how shapes are grouped into tabs and sub-tabs.
//
// A style's catalog is fetched the first time it's needed - picked in the
// tray, or used by a plan being loaded - and then stays loaded. There are
// dozens of styles and some catalogs run to megabytes, so they aren't all
// fetched up front. A placed building remembers the style it came from and
// always resolves against that style, so switching the tray to another style
// never changes buildings already on the grid.

import { STYLE_FILES } from "./config.js";
import { emit } from "./events.js";

const styleCache = new Map(); // file -> { id, shapes, byId }

// The style the tray shows and new buildings are placed from.
export let activeStyleFile = STYLE_FILES[0].file;
// That style's shapes.
export let shapes = [];

async function loadStyle(file) {
	const response = await fetch(file);
	if (!response.ok) throw new Error(`Failed to load style file ${file}.`);
	const data = await response.json();
	return Array.isArray(data.shapes) ? data.shapes : [];
}

// A style that fails to load is cached as empty, so the rest still work.
// Announces "style-loaded" (payload: the file) either way.
async function ensureStyleLoaded(file) {
	if (styleCache.has(file)) return;
	const id = STYLE_FILES.find((entry) => entry.file === file)?.id;
	let shapes = [];
	try {
		shapes = await loadStyle(file);
	} catch (error) {
		console.error(`Failed to load style ${file}`, error);
	}
	if (styleCache.has(file)) return; // loaded meanwhile by a parallel call
	styleCache.set(file, { id, shapes, byId: new Map(shapes.map((shape) => [shape.id, shape])) });
	emit("style-loaded", file);
}

// Loads the given style files (unknown ones are ignored), e.g. every style a
// plan uses, before its buildings are resolved.
export async function loadStyles(files) {
	const known = [...new Set(files)].filter((file) => STYLE_FILES.some((entry) => entry.file === file));
	await Promise.all(known.map(ensureStyleLoaded));
}

export function isLoadedStyle(file) {
	return styleCache.has(file);
}

export async function setActiveStyleFile(file) {
	await ensureStyleLoaded(file);
	activeStyleFile = file;
	shapes = getStyleShapes(file);
}

export function getStyleShapes(file) {
	return styleCache.get(file)?.shapes || [];
}

// The catalog's own entry for a shape, a placed building or anything else
// with an id (and a styleFile, else the active style's), or null if that
// style isn't loaded or has no such shape. It carries the catalog-only data,
// like which renders the shape has.
export function getCatalogShape(shape) {
	if (!shape?.id) return null;
	return styleCache.get(shape.styleFile || activeStyleFile)?.byId.get(shape.id) || null;
}

// The shape's renders, from the flags the generators set on it in
// styles/*.json (paths follow from the style and shape id):
// iso-renders/<style>/<id>_{front,back,top,thumb}.webp ("render": true,
// scripts/generate_iso_renders.js) and rooftop-data/<style>_<id>.json
// ("rooftop": true, scripts/generate_rooftop_renders.js).
export function getRenderBase(shape) {
	const entry = getCatalogShape(shape);
	return entry?.render ? `iso-renders/${getStyleIdForFile(shape.styleFile || activeStyleFile)}/${entry.id}` : null;
}

export function getRooftopDataFile(shape) {
	const entry = getCatalogShape(shape);
	return entry?.rooftop ? `rooftop-data/${getStyleIdForFile(shape.styleFile || activeStyleFile)}_${entry.id}.json` : null;
}

// ---------- per-level materials ----------

// Each style's levels file (styles/<id>.levels.json, written by
// scripts/style-levels.js): { "<shape id>": [{ level, materials,
// upgradeCost }, ...] }. Only the cost panel needs it and it's most of a
// style's data, so it's fetched the first time it's asked for.
const levelsCache = new Map(); // style id -> Promise<object>

// The shape's levels, or null (no level data, or its style unknown or not
// loaded). A failed fetch isn't cached, so the next call tries again.
export async function getShapeLevels(shape) {
	const entry = getCatalogShape(shape);
	if (!entry) return null;
	const styleId = getStyleIdForFile(shape.styleFile || activeStyleFile);
	if (!levelsCache.has(styleId)) {
		const request = fetch(`styles/${styleId}.levels.json`).then((response) => {
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return response.json();
		});
		levelsCache.set(styleId, request);
		request.catch(() => levelsCache.delete(styleId));
	}
	try {
		const levels = await levelsCache.get(styleId);
		return Object.hasOwn(levels, entry.id) ? levels[entry.id] : null;
	} catch {
		return null;
	}
}

// The shapes of every loaded style, styles in STYLE_FILES order.
export function* loadedShapes() {
	for (const { file } of STYLE_FILES) {
		for (const shape of getStyleShapes(file)) yield { shape, styleFile: file };
	}
}

// The style's folder name under images/ (e.g. "caledonia").
export function getStyleIdForFile(file) {
	const idFor = (f) => styleCache.get(f)?.id || STYLE_FILES.find((entry) => entry.file === f)?.id;
	return idFor(file) || idFor(activeStyleFile) || STYLE_FILES[0].id;
}

// Possible front-view photo URLs for a shape, best guess first:
// images/<style>/<name>_front.jpg, where <name> is tried as the shape id,
// the id's last word, then the label. Only some shapes have one.
// Styles without photos (see STYLE_FILES) have none to try.
export function getFrontImageCandidates(shape) {
	const styleFile = shape.styleFile || activeStyleFile;
	if (!STYLE_FILES.find((entry) => entry.file === styleFile)?.photos) return [];
	const id = String(shape.id || "").trim().toLowerCase();
	const lastToken = id.split("_").filter(Boolean).pop() || "";
	const label = (shape.label || "").trim().toLowerCase().replace(/\s+/g, "_");
	const styleId = getStyleIdForFile(styleFile);
	return [...new Set([id, lastToken, label].filter(Boolean))].map((name) => `images/${styleId}/${name}_front.jpg`);
}

// ---------- tabs ----------

// Shape categories, in tray order. "roads" isn't a category any shape has:
// it's the tab for the road/river brush (see path-tool.js).
export const TABS = [
	{ id: "farming", label: "Farming" },
	{ id: "craftsmanship", label: "Craftsmanship" },
	{ id: "decoration", label: "Decoration" },
	{ id: "education", label: "Education" },
	{ id: "fundamentals", label: "Fundamentals" },
	{ id: "infrastructure", label: "Infrastructure" },
	{ id: "military", label: "Military" },
	{ id: "mystic", label: "Mystic" },
	{ id: "walls", label: "Walls" },
	{ id: "roads", label: "Roads & Rivers" },
];

export const CATEGORY_IDS = TABS.map((tab) => tab.id).filter((id) => id !== "roads");

export function getCategory(shape) {
	return shape.category || "farming";
}

// Sub-tabs per category. Most shapes don't declare a subcategory; it's
// derived from the id prefix (e.g. "alleys_long" -> "alleys").
export const SUBCATEGORIES = {
	farming: ["horticulture", "husbandry"],
	craftsmanship: ["carpentry", "luxury", "masonry", "metallurgy", "storage"],
	decoration: ["arches", "decorative", "planning", "plaza", "supplies", "utility", "misc"],
	infrastructure: ["alleys", "avenues", "birail", "fields", "monorail", "plaza", "roads", "canal"],
	walls: ["corners", "gates", "misc", "stairs", "walls", "corner", "gate", "segment", "tower"],
};

export function getSubcategory(shape) {
	if (shape.subcategory) return shape.subcategory;
	const category = shape.category || "";
	const id = shape.id || "";
	const allowed = SUBCATEGORIES[category];
	if (!allowed) return "";
	if (category === "walls" && id.startsWith("walls_")) {
		if (id.startsWith("walls_corners_")) return "corners";
		if (id.startsWith("walls_gates_")) return "gates";
		if (id.startsWith("walls_misc_")) return "misc";
		if (id.startsWith("walls_stairs_")) return "stairs";
		return "walls";
	}
	const firstToken = id.split("_")[0] || "";
	if (allowed.includes(firstToken)) return firstToken;
	if (id.startsWith("infra_plaza_")) return "plaza";
	return "";
}

// Folder names that read badly as a tab or group name.
const SUBCATEGORY_LABELS = {
	beach: "Sun Shades",
	gazebo: "Gazebos",
	ghast_dock: "Ghast Docks",
	house: "Houses",
	trellis: "Trellises",
	tree_farm: "Tree Farms",
};

// "horticulture" -> "Horticulture", "some_key" -> "Some Key".
export function formatSubcategoryLabel(key) {
	return SUBCATEGORY_LABELS[key] || key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

// The group a shape sits in within its sub-tab (Bits and Bobs' bridges are
// Raised or Roofed, its defence walls go by style), or "" when it has none.
// Set by the catalog script (scripts/style-packs.js).
export function getGroup(shape) {
	return shape.group || "";
}
