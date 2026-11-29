// Per-level materials live apart from the style catalogs, in
// styles/<id>.levels.json: { "<shape id>": [{ level, materials,
// upgradeCost }, ...] }. Only the preview's cost panel reads them, and they
// are most of a catalog's size, so the planner fetches a style's levels
// file the first time the panel shows one of its buildings
// (planner/catalog.js getShapeLevels).
//
// One shape per line: small, and a regenerated style still diffs by
// building.

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.join(__dirname, "..");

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

module.exports = { formatLevelsFile, writeLevelsFile, levelsFilePath };
