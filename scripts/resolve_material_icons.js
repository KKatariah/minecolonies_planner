// Fills in images/material-icons.json for every block the style packs use
// that it doesn't map yet, by reading the game's own resources: blockstate ->
// model (following parents) -> the texture seen from above. Each texture is
// copied to images/materials/<namespace>_<texture path>.png, cut to its first
// frame if animated and tinted if the game tints it (leaves, grass, vines).
// Blocks it can't resolve (a mod whose jar wasn't extracted) are listed and
// left out; the renders draw those cells without an icon.
//
// Run after extracting both blueprints and textures (see extract_jars.py),
// then re-run generate_rooftop_renders.js so the renders pick the icons up:
//
//   MINECOLONIES_BLUEPRINTS=/tmp/bp MINECOLONIES_ASSETS=/tmp/assets \
//     node scripts/resolve_material_icons.js
//
// Existing entries are never changed - several were picked by hand.

const fs = require("fs");
const path = require("path");
const { PACKS, REPO_ROOT, blueprintRoot, loadBlueprint } = require("./style-packs.js");
const { assetsRoot, resolveBlockTexture, exportTexture } = require("./block-textures.js");

const ICONS_FILE = path.join(REPO_ROOT, "images/material-icons.json");
const MATERIALS_DIR = path.join(REPO_ROOT, "images/materials");

assetsRoot(); // exits with instructions if MINECOLONIES_ASSETS isn't set

const SKIP = new Set([
	"minecraft:air",
	"minecraft:cave_air",
	"minecraft:void_air",
	"minecraft:structure_void",
	"structurize:blocksolidsubstitution",
	"structurize:blocksubstitution",
	"structurize:blocktagsubstitution",
	"structurize:blockfluidsubstitution",
]);

// ---------- main ----------

function usedBlockIds() {
	const root = blueprintRoot();
	const ids = new Map();
	const walk = (dir) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (entry.name.endsWith(".blueprint")) {
				const bp = loadBlueprint(full);
				for (const { Name } of bp.palette) ids.set(Name, (ids.get(Name) || 0) + 1);
				// Domum Ornamentum blocks are drawn with the blocks in their textureData.
				for (const te of bp.tile_entities || []) {
					for (const block of Object.values(te.textureData || {})) ids.set(block, (ids.get(block) || 0) + 1);
				}
			}
		}
	};
	for (const pack of PACKS) walk(path.join(root, pack.dir));
	return ids;
}

const icons = JSON.parse(fs.readFileSync(ICONS_FILE, "utf8"));
const used = usedBlockIds();
fs.mkdirSync(MATERIALS_DIR, { recursive: true });
let added = 0;
const unresolved = [];
for (const [id, uses] of [...used].sort((a, b) => b[1] - a[1])) {
	if (icons[id] || SKIP.has(id)) continue;
	const texture = resolveBlockTexture(id);
	const rel = texture && exportTexture(texture);
	if (rel) {
		icons[id] = rel;
		added++;
	} else {
		unresolved.push(`${id} (${uses})`);
	}
}
const sorted = Object.fromEntries(Object.entries(icons).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(ICONS_FILE, JSON.stringify(sorted, null, "\t") + "\n");
console.log(`Added ${added} icons; ${unresolved.length} blocks left without one:`);
console.log(unresolved.join("\n"));
