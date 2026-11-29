// Writes styles/<id>.json for every generated style in scripts/style-packs.js
// (all but the hand-sourced Caledonia and Medieval Spruce), straight from the
// packs' blueprints: one shape per building, its footprint and category,
// with its per-level materials and upgrade costs in styles/<id>.levels.json.
//
// Run before generate_rooftop_renders.js and generate_iso_renders.js, which
// add each shape's hut positions and render flags to these files (a rerun
// keeps the ones already there):
//
//   python3 scripts/extract_jars.py blueprints /tmp/bp <mods>/*.jar
//   MINECOLONIES_BLUEPRINTS=/tmp/bp node scripts/generate_style_catalogs.js [style ids...]
//
// With style ids, only those styles are regenerated.

const fs = require("fs");
const path = require("path");
const { PACKS, REPO_ROOT, blueprintRoot, buildCatalog } = require("./style-packs.js");
const { writeLevelsFile, writeStyleFile } = require("./style-files.js");

const root = blueprintRoot();
const only = new Set(process.argv.slice(2));

for (const pack of PACKS) {
	if (pack.handSourced || (only.size && !only.has(pack.id))) continue;
	const started = Date.now();
	const { catalog } = buildCatalog(pack, root);
	const file = path.join(REPO_ROOT, "styles", `${pack.id}.json`);
	// Hut positions and the render flags come from generate_rooftop_renders.js
	// and generate_iso_renders.js, not the blueprints' catalog: keep the ones
	// already written.
	const previous = new Map((fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).shapes : []).map((shape) => [shape.id, shape]));
	for (const shape of catalog.shapes) {
		const before = previous.get(shape.id);
		for (const key of ["huts", "doors", "render", "rooftop"]) if (before?.[key] !== undefined) shape[key] = before[key];
	}
	// Per-level materials go to styles/<id>.levels.json (scripts/style-files.js).
	writeLevelsFile(pack.id, catalog.shapes);
	writeStyleFile(`styles/${pack.id}.json`, catalog);
	const byCategory = {};
	for (const shape of catalog.shapes) byCategory[shape.category] = (byCategory[shape.category] || 0) + 1;
	console.log(
		`${pack.id.padEnd(20)} ${String(catalog.shapes.length).padStart(4)} shapes  ` +
			`${((Date.now() - started) / 1000).toFixed(1)}s  ${JSON.stringify(byCategory)}`,
	);
}
