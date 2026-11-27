// Writes styles/<id>.json for every generated style in scripts/style-packs.js
// (all but the hand-sourced Caledonia and Medieval Spruce), straight from the
// packs' blueprints: one shape per building, its footprint, category, and
// per-level materials and upgrade costs.
//
// Run before generate_rooftop_renders.js, which adds each shape's hut
// positions to these files (a rerun keeps the ones already there):
//
//   python3 scripts/extract_jars.py blueprints /tmp/bp <mods>/*.jar
//   MINECOLONIES_BLUEPRINTS=/tmp/bp node scripts/generate_style_catalogs.js [style ids...]
//
// With style ids, only those styles are regenerated.

const fs = require("fs");
const path = require("path");
const { PACKS, REPO_ROOT, blueprintRoot, buildCatalog } = require("./style-packs.js");

const root = blueprintRoot();
const only = new Set(process.argv.slice(2));

for (const pack of PACKS) {
	if (pack.handSourced || (only.size && !only.has(pack.id))) continue;
	const started = Date.now();
	const { catalog } = buildCatalog(pack, root);
	const file = path.join(REPO_ROOT, "styles", `${pack.id}.json`);
	// Hut positions come from generate_rooftop_renders.js, not the
	// blueprints' catalog: keep the ones already written.
	const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).shapes : [];
	const huts = new Map(previous.filter((shape) => shape.huts).map((shape) => [shape.id, shape.huts]));
	for (const shape of catalog.shapes) if (huts.has(shape.id)) shape.huts = huts.get(shape.id);
	fs.writeFileSync(file, JSON.stringify(catalog, null, "\t") + "\n");
	const byCategory = {};
	for (const shape of catalog.shapes) byCategory[shape.category] = (byCategory[shape.category] || 0) + 1;
	console.log(
		`${pack.id.padEnd(20)} ${String(catalog.shapes.length).padStart(4)} shapes  ` +
			`${((Date.now() - started) / 1000).toFixed(1)}s  ${JSON.stringify(byCategory)}`,
	);
}
