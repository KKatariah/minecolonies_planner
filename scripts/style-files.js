// Writing the style catalogs (styles/<id>.json) and their per-level
// materials (styles/<id>.levels.json). Several generators each add their
// own fields to the same files, so they all write through here: shape
// fields always come out in one order, and a generator rewriting a file
// changes only what it actually changed.
//
// Per-level materials live apart from the catalogs, in
// styles/<id>.levels.json: { "<shape id>": [{ level, materials,
// upgradeCost }, ...] }. Only the preview's cost panel reads them, and they
// are most of a catalog's size, so the planner fetches a style's levels
// file the first time the panel shows one of its buildings
// (planner/catalog.js getShapeLevels). One shape per line: small, and a
// regenerated style still diffs by building.

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.join(__dirname, "..");

// The order of a shape's fields: what the catalog script writes, then what
// the render scripts add (huts, doors and `rooftop` from
// generate_rooftop_renders.js, `render` from generate_iso_renders.js).
// Anything else follows, in its own order.
const SHAPE_FIELD_ORDER = ["id", "label", "w", "h", "category", "emoji", "subcategory", "group", "huts", "doors", "render", "rooftop"];

function orderShape(shape) {
	const ordered = {};
	for (const key of SHAPE_FIELD_ORDER) if (shape[key] !== undefined) ordered[key] = shape[key];
	for (const [key, value] of Object.entries(shape)) if (!(key in ordered)) ordered[key] = value;
	return ordered;
}

// Writes styles/<file> (a repo-relative path like "styles/rustic.json").
function writeStyleFile(file, data) {
	const out = { ...data, shapes: data.shapes.map(orderShape) };
	fs.writeFileSync(path.join(REPO_ROOT, file), JSON.stringify(out, null, "\t") + "\n");
}

function levelsFilePath(styleId) {
	return path.join(REPO_ROOT, "styles", `${styleId}.levels.json`);
}

function formatLevelsFile(levelsById) {
	const lines = Object.entries(levelsById).map(([id, levels]) => `${JSON.stringify(id)}:${JSON.stringify(levels)}`);
	return `{\n${lines.join(",\n")}\n}\n`;
}

// Moves `levels` off a catalog's shapes into its levels file.
function writeLevelsFile(styleId, shapes) {
	const levels = {};
	for (const shape of shapes) {
		if (shape.levels !== undefined) levels[shape.id] = shape.levels;
		delete shape.levels;
	}
	fs.writeFileSync(levelsFilePath(styleId), formatLevelsFile(levels));
}

module.exports = { SHAPE_FIELD_ORDER, writeStyleFile, formatLevelsFile, writeLevelsFile, levelsFilePath };
