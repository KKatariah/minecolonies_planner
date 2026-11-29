// Isometric renders: for buildings with no front photo, a picture of the
// blocks seen from outside, from the front corner and the back corner, for
// the preview's Front and Back views. Writes
// iso-renders/<style>/<shape id>_{front,back,top}.webp (top: straight down,
// for the grid's and preview's top-down views), plus the tray's small
// <shape id>_thumb.webp (generate_thumbnails.js), and marks each rendered
// shape `"render": true` in styles/<style>.json - the planner finds the
// pictures from that.
//
//   MINECOLONIES_BLUEPRINTS=/tmp/bp MINECOLONIES_ASSETS=/tmp/assets \
//     node scripts/generate_iso_renders.js [--with-photos] [--data DIR] [--shapes ID,ID] <style ids...>
//
// Buildings with a front photo are skipped unless --with-photos is given.
// --shapes renders just those shape ids, keeping the style's other renders.
// --data also writes each building's render data (below) to DIR as JSON.
//
// Each block is drawn from its real game model (scripts/block-models.js):
// every face of every element, turned by the blockstate, with Domum
// Ornamentum's materials swapped in. Blocks the game draws in code (chests,
// beds, signs, banners, skulls, decorated pots, bells, water, the scarecrow)
// and item frames and paintings are rebuilt from their entity textures
// (scripts/drawn-models.js). The blocks go to lib/iso-render.js,
// run in a headless browser, which draws the picture. Its data:
//
//   { size_x, size_y, size_z,
//     textures: ["images/materials/....png", ...],
//     palette: [{ solid, quads: [[t, cull, x0, y0, z0, x1, y1, z1, x2, y2, z2,
//                                 u0, v0, u1, v1, u2, v2], ...] }],
//     (corners and texture coordinates in 16ths of a block)
//     blocks: [x, y, z, paletteIndex, ...] }
//
// A quad is a parallelogram in the block's cell: corner 0 is its
// texture's top-left, 1 its top-right, 2 its bottom-left, with the texture
// coordinates at each; t indexes `textures`. Faces pointing away from both
// the front and the back corner are left out. cull is the side
// (0-5: down, up, north, south, west, east) it lies flat against, or -1:
// it's hidden when the neighbour that way is `solid` (fills its whole
// cell); a palette entry with `liquid` ("water" | "lava") also hides its
// faces against the same liquid. Only blocks with a face open to the air on
// top or a side are kept.

const fs = require("fs");
const path = require("path");
const { PACKS, REPO_ROOT, blueprintRoot, buildCatalog, loadBlueprint, unpackIndices } = require("./style-packs.js");
const { assetsRoot, resolveBlockTexture, exportTexture } = require("./block-textures.js");
const { bakeBlock, boxQuads, coversCell, normalOf } = require("./block-models.js");
const { entityQuads } = require("./drawn-models.js");
const { generateThumbnails } = require("./generate_thumbnails.js");

const OUT_DIR = path.join(REPO_ROOT, "iso-renders");
// The pictures' size limit, in pixels (the preview box at 2x, roughly), and
// WebP quality. Small pieces stop at 32 pixels a block (twice the textures'
// own): the preview scales them up from there, pixels kept sharp. 0.75 is
// ~20% smaller than 0.85 with little visible difference at preview size -
// the published site must stay under GitHub Pages' 1 GB, and renders are
// most of it.
const IMAGE = { maxWidth: 640, maxHeight: 480, maxScale: 32, quality: 0.75 };
// The top-down picture: straight down, 16 pixels a block (the textures' own
// size), the blueprint's footprint exactly - the planner's grid draws it.
const TOP_SCALE = 16;
const materialIcons = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "images/material-icons.json"), "utf8"));

const NOTHING = /^(minecraft:(air|cave_air|structure_void|barrier|light|fire|soul_fire|cobweb|tripwire|redstone_wire)|structurize:block(substitution|fluidsubstitution|tagsubstitution)|minecolonies:(blockminecoloniesnamedgrave|colony_wall_banner|colony_banner|decorationcontroller))$/;

// Lets "domum_ornamentum:vanilla_fence_compat" follow the fence rules.
function shapeName(name) {
	const compat = name.match(/^domum_ornamentum:vanilla_(\w+?)s?_compat$/);
	if (compat) return `compat_${compat[1]}`;
	if (name === "domum_ornamentum:fancy_door") return "fancy_door";
	if (name === "domum_ornamentum:panel") return "panel_trapdoor";
	if (name === "domum_ornamentum:blocktiledpaperwall") return "paper_pane";
	return name;
}

const PLANT = /(sapling|flower|tulip|poppy|dandelion|orchid|allium|bluet|daisy|cornflower|lily_of_the_valley|rose_bush|lilac|peony|sunflower|grass$|fern$|wheat|carrots|potatoes|beetroots|bush$|berry_bush|mushroom$|fungus$|roots$|seagrass|kelp|sugar_cane|dripleaf|pitcher_plant|nether_wart|petals|twisting_vines|weeping_vines|sea_pickle|attached_.*_stem|torchflower$|azalea$)/;

// A block's boxes in its cell, [x0, y0, z0, x1, y1, z1] in 0-1 units.
// Facing is where the block's back/high side points (north = -z).
function boxesFor(name, props = {}) {
	const n = shapeName(name);
	const facing = props.facing;
	const top = props.half === "top" || props.half === "upper" && /trapdoor/.test(n);
	// A slab of the cell on one side: north = low z, etc.
	const side = (dir, depth, y0 = 0, y1 = 1) =>
		({
			north: [0, y0, 0, 1, y1, depth],
			south: [0, y0, 1 - depth, 1, y1, 1],
			west: [0, y0, 0, depth, y1, 1],
			east: [1 - depth, y0, 0, 1, y1, 1],
		})[dir] || [0, y0, 0, 1, y1, 1];
	const opposite = { north: "south", south: "north", east: "west", west: "east" };

	if (/(_slab|shingle_slab|shingle_flat_lower)$/.test(n)) {
		if (props.type === "double") return [[0, 0, 0, 1, 1, 1]];
		return [props.type === "top" ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1]];
	}
	if (/(_stairs|shingle|shingle_steep|shingle_flat|shingle_steep_lower)$/.test(n)) {
		return props.half === "top"
			? [[0, 0.5, 0, 1, 1, 1], side(facing, 0.5, 0, 0.5)]
			: [[0, 0, 0, 1, 0.5, 1], side(facing, 0.5, 0.5, 1)];
	}
	if (/_fence_gate$/.test(n)) {
		return [facing === "east" || facing === "west" ? [0.4375, 0.3, 0, 0.5625, 0.95, 1] : [0, 0.3, 0.4375, 1, 0.95, 0.5625]];
	}
	const arms = (post, width, y0, y1, open) => {
		const [lo, hi] = [0.5 - width / 2, 0.5 + width / 2];
		const boxes = [post];
		if (open(props.north)) boxes.push([lo, y0, 0, hi, y1, 0.5]);
		if (open(props.south)) boxes.push([lo, y0, 0.5, hi, y1, 1]);
		if (open(props.west)) boxes.push([0, y0, lo, 0.5, y1, hi]);
		if (open(props.east)) boxes.push([0.5, y0, lo, 1, y1, hi]);
		return boxes;
	};
	if (/_fence$/.test(n)) return arms([0.375, 0, 0.375, 0.625, 1, 0.625], 0.125, 0.375, 0.9375, (v) => v === "true");
	if (/_wall$/.test(n)) return arms([0.25, 0, 0.25, 0.75, 1, 0.75], 0.375, 0, 0.875, (v) => v && v !== "none" && v !== "false");
	if (/(_pane|iron_bars|paper_pane)$/.test(n)) return arms([0.4375, 0, 0.4375, 0.5625, 1, 0.5625], 0.125, 0, 1, (v) => v === "true");
	if (/_door$/.test(n)) return [side(opposite[facing] || "south", 0.1875)];
	if (/trapdoor$/.test(n)) {
		if (props.open === "true") return [side(opposite[facing] || "south", 0.1875)];
		return [top ? [0, 0.8125, 0, 1, 1, 1] : [0, 0, 0, 1, 0.1875, 1]];
	}
	if (/(_carpet|lily_pad)$/.test(n)) return [[0, 0, 0, 1, 0.0625, 1]];
	if (n === "minecraft:snow") return [[0, 0, 0, 1, (Number(props.layers) || 1) / 8, 1]];
	if (/_pressure_plate$/.test(n)) return [[0.0625, 0, 0.0625, 0.9375, 0.0625, 0.9375]];
	if (/[:_]rail$/.test(n)) return [[0, 0, 0, 1, 0.0625, 1]];
	if (n === "minecraft:ladder") return [side(opposite[facing] || "south", 0.125)];
	if (n === "minecraft:chain" && props.axis === "x") return [[0, 0.4375, 0.4375, 1, 0.5625, 0.5625]];
	if (n === "minecraft:chain" && props.axis === "z") return [[0.4375, 0.4375, 0, 0.5625, 0.5625, 1]];
	if (/(torch|end_rod|lightning_rod|chain|domum_ornamentum:post|candle)$/.test(n)) return [[0.4375, 0, 0.4375, 0.5625, 0.625, 0.5625]];
	if (/lantern$/.test(n)) return [[0.3125, 0, 0.3125, 0.6875, 0.5, 0.6875]];
	if (/(flower_pot|^minecraft:potted_)/.test(n)) return [[0.3125, 0, 0.3125, 0.6875, 0.375, 0.6875]];
	if (/(^minecraft:(chest|trapped_chest|ender_chest))$/.test(n)) return [[0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375]];
	if (/_bed$/.test(n)) return [[0, 0, 0, 1, 0.5625, 1]];
	if (/(campfire|stonecutter|daylight_detector)$/.test(n)) return [[0, 0, 0, 1, 0.4375, 1]];
	if (/(water|lava)$/.test(n)) return [[0, 0, 0, 1, 0.875, 1]];
	if (/(farmland|dirt_path)$/.test(n)) return [[0, 0, 0, 1, 0.9375, 1]];
	if (PLANT.test(n)) return [[0.15, 0, 0.15, 0.85, 0.8, 0.85]];
	return [[0, 0, 0, 1, 1, 1]];
}

// See-through full blocks: they don't hide what's behind them.
// (Leaves aren't: they're drawn solid - see lib/iso-render.js.)
const SEE_THROUGH = /(glass$|^minecraft:ice$|scaffolding|spawner|slime_block|honey_block|beacon|^minecraft:water$|^minecraft:lava$)/;

const sideCache = new Map();
function sideIcon(blockId) {
	if (!sideCache.has(blockId)) {
		const texture = resolveBlockTexture(blockId, { face: "side" });
		sideCache.set(blockId, (texture && exportTexture(texture)) || materialIcons[blockId] || null);
	}
	return sideCache.get(blockId);
}

// Domum Ornamentum blocks take their look from the blocks in their
// textureData; shingles' roof surface is the one under "minecraft:block/clay"
// (see generate_rooftop_renders.js), and is used on every face.
const SHINGLE_KEY = {
	"domum_ornamentum:shingle": "minecraft:block/clay",
	"domum_ornamentum:shingle_flat": "minecraft:block/clay",
	"domum_ornamentum:shingle_flat_lower": "minecraft:block/clay",
	"domum_ornamentum:shingle_steep": "minecraft:block/clay",
	"domum_ornamentum:shingle_steep_lower": "minecraft:block/clay",
	"domum_ornamentum:shingle_slab": "minecraft:block/oak_planks",
};

// Structurize's "fill with solid ground" marker: the builder puts the
// surrounding terrain block there, which in-game photos show as dirt.
const GROUND_FILL = "structurize:blocksolidsubstitution";

function textures(name, textureData) {
	if (name === GROUND_FILL) return { top: materialIcons["minecraft:dirt"], side: materialIcons["minecraft:dirt"] };
	if (textureData && name.startsWith("domum_ornamentum:")) {
		const shingle = SHINGLE_KEY[name];
		const block = (shingle && textureData[shingle]) || Object.values(textureData)[0];
		if (materialIcons[block]) return { top: materialIcons[block], side: shingle ? materialIcons[block] : sideIcon(block) };
	}
	return { top: materialIcons[name] || sideIcon(name), side: sideIcon(name) || materialIcons[name] };
}

// Fluids: their faces against the same fluid aren't drawn (palette
// `liquid`; see lib/iso-render.js).
const LIQUID = { "minecraft:water": "water", "minecraft:bubble_column": "water", "minecraft:lava": "lava" };

// Blocks the game draws in code rather than from a model.
const CODE_DRAWN = /(_bed|chest|^minecraft:(water|lava|decorated_pot)|shulker_box|^minecolonies:blockhutfield)$/;

const hasBlockstate = (blockId) => {
	const [ns, name] = blockId.split(":");
	return fs.existsSync(path.join(assetsRoot(), ns, "blockstates", `${name}.json`));
};

// Blocks with no usable model, reported at the end.
const drawnAsBoxes = new Set();

const round = (v) => Math.round(v * 100) / 100;

// The side (0-5: down, up, north, south, west, east) a quad lies flat
// against, or -1.
function cullSide(points) {
	const n = normalOf(points);
	const length = Math.hypot(...n);
	const [p0, p1, p2] = points;
	const p3 = p1.map((v, i) => v + p2[i] - p0[i]);
	for (let axis = 0; axis < 3; axis++) {
		if (Math.abs(n[axis]) / length < 0.999) continue;
		const side = n[axis] > 0 ? 1 : 0;
		if (![p0, p1, p2, p3].every((p) => Math.abs(p[axis] - side) < 1e-6)) return -1;
		return [[4, 5], [0, 1], [2, 3]][axis][side];
	}
	return -1;
}

// A baked quad as stored: [t, cull, corners..., uvs...].
function packQuad(quad, textureNumber) {
	const file = quad.texture.startsWith("images/") ? quad.texture : exportTexture({ textureId: quad.texture, tint: quad.tint, forceTint: quad.forceTint });
	if (!file) return null;
	return [textureNumber(file), cullSide(quad.points), ...quad.points.flat().map((v) => round(v * 16)), ...quad.uv.flat().map(round)];
}

// -> { solid, quads } from the block's real model, or null if it has none.
function paletteEntry(name, props, textureData, textureNumber) {
	const baked = bakeBlock(name, props, textureData);
	if (!baked.length) return null;
	return packEntry(baked, textureNumber, coversCell(baked) && !SEE_THROUGH.test(name));
}

// Baked quads -> a palette entry, keeping the faces the preview can see.
function packEntry(baked, textureNumber, solid = false) {
	// The preview looks down from the front corner and the back one
	// (lib/iso-render.js rotations 0 and 2): a face pointing away from both,
	// from any height, is never seen.
	const seen = baked.filter((q) => {
		const [nx, ny, nz] = normalOf(q.points);
		return ny > 1e-9 || nx + nz > 1e-9 || -nx - nz > 1e-9;
	});
	const quads = seen.map((q) => packQuad(q, textureNumber)).filter(Boolean);
	if (!quads.length) return null;
	return { solid, quads };
}

// The lowest layer to show. A blueprint's anchor (primary_offset: the hut
// block, or a road's decoration controller) sits on the first floor;
// checked against the style explorer's in-game photos, the layer two below
// it is the one flush with the ground, and everything under it is
// foundation the terrain hides. Pieces anchored at the bottom (walls,
// alleys, plots) are shown whole.
//
// Some huts sit on a raised floor above a yard (Medieval Spruce's composter
// has its hut block four layers up), so a lower layer wins if it has a fair
// amount of open ground: grass and the like with nothing but air or plants
// above it.
const SURFACE = /^minecraft:(grass_block|dirt_path|podzol|mycelium|moss_block|farmland)$/;
const OPEN_ABOVE = /(torch|lantern|button|_carpet|lever|rail|pressure_plate|snow)$/;
function groundY(bp, idx) {
	const offset = bp.optional_data?.structurize?.primary_offset;
	if (!offset) return 0;
	const anchored = Math.max(0, offset.y - 2);
	const { size_x: sx, size_y: sy, size_z: sz } = bp;
	const openGround = new Array(sy).fill(0);
	for (let z = 0; z < sz; z++) {
		for (let x = 0; x < sx; x++) {
			for (let y = sy - 1; y >= 0; y--) {
				const name = bp.palette[idx[(y * sz + z) * sx + x]].Name;
				if (NOTHING.test(name) || PLANT.test(name.replace(/^\w+:/, "")) || OPEN_ABOVE.test(name)) continue;
				if (SURFACE.test(name)) openGround[y]++;
				break;
			}
		}
	}
	const enough = Math.max(8, 0.03 * sx * sz);
	for (let y = 0; y < anchored; y++) if (openGround[y] >= enough) return y;
	return anchored;
}

// Blocks older blueprints name by what the game used to call them.
const RENAMED = { "minecraft:grass": "minecraft:short_grass" };

function isoData(bp) {
	bp = { ...bp, palette: bp.palette.map((e) => (RENAMED[e.Name] ? { ...e, Name: RENAMED[e.Name] } : e)) };
	const idx = unpackIndices(bp);
	const { size_x: sx, size_y: sy, size_z: sz } = bp;
	const textureAt = new Map();
	for (const te of bp.tile_entities || []) {
		if (te.x != null && te.textureData) textureAt.set((te.y * sz + te.z) * sx + te.x, te.textureData);
	}
	const palette = [];
	const keyIndex = new Map();
	const textureList = [];
	const textureIndex = new Map();
	const textureNumber = (file) => {
		if (!textureIndex.has(file)) {
			textureIndex.set(file, textureList.length);
			textureList.push(file);
		}
		return textureIndex.get(file);
	};
	const cell = new Int32Array(idx.length).fill(-1);
	for (let i = 0; i < idx.length; i++) {
		const entry = bp.palette[idx[i]];
		if (NOTHING.test(entry.Name)) continue;
		const textureData = textureAt.get(i);
		// Water or lava with more of it above fills its cell to the top.
		const liquid = LIQUID[entry.Name];
		const above = i + sx * sz < idx.length ? bp.palette[idx[i + sx * sz]].Name : "";
		const props = liquid && LIQUID[above] === liquid ? { ...entry.Properties, covered: "true" } : entry.Properties;
		const key = JSON.stringify([entry.Name, props || {}, textureData || null]);
		if (!keyIndex.has(key)) {
			const baked = entry.Name === GROUND_FILL ? null : paletteEntry(entry.Name, props, textureData, textureNumber);
			if (baked && liquid) baked.liquid = liquid;
			keyIndex.set(key, baked ? palette.length : -1);
			if (baked) palette.push(baked);
		}
		cell[i] = keyIndex.get(key);
	}
	// Ground fill, blocks the game draws in code, and blocks from mods we
	// have no models for: rough boxes. (Other blocks with an empty model,
	// like an empty rack, are invisible.)
	for (let i = 0; i < idx.length; i++) {
		if (cell[i] !== -1) continue;
		const entry = bp.palette[idx[i]];
		if (NOTHING.test(entry.Name)) continue;
		if (entry.Name !== GROUND_FILL && hasBlockstate(entry.Name) && !CODE_DRAWN.test(entry.Name)) continue;
		const textureData = textureAt.get(i);
		const key = JSON.stringify([entry.Name, entry.Properties || {}, textureData || null, "boxes"]);
		if (!keyIndex.has(key)) {
			const { top, side } = textures(entry.Name, textureData);
			if (entry.Name !== GROUND_FILL) drawnAsBoxes.add(entry.Name);
			if (!top && !side) {
				keyIndex.set(key, -1);
			} else {
				const boxes = boxesFor(entry.Name, entry.Properties);
				const full = boxes.length === 1 && boxes[0].join() === "0,0,0,1,1,1";
				keyIndex.set(key, palette.length);
				palette.push({
					solid: full && !SEE_THROUGH.test(entry.Name),
					quads: boxQuads(boxes, top || side, side || top).map((q) => packQuad(q, textureNumber)),
				});
			}
		}
		cell[i] = keyIndex.get(key);
	}
	const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? -1 : cell[(y * sz + z) * sx + x]);
	const solid = (x, y, z) => {
		const p = at(x, y, z);
		return p >= 0 && palette[p].solid;
	};
	const blocks = [];
	const bottom = groundY(bp, idx);
	for (let y = bottom; y < sy; y++) {
		for (let z = 0; z < sz; z++) {
			for (let x = 0; x < sx; x++) {
				const p = at(x, y, z);
				if (p < 0) continue;
				const hidden = solid(x, y + 1, z) && solid(x + 1, y, z) && solid(x - 1, y, z) && solid(x, y, z + 1) && solid(x, y, z - 1);
				if (!hidden) blocks.push(x, y, z, p);
			}
		}
	}
	// Item frames and paintings: entities, each drawn in the cell it hangs in.
	for (const entity of bp.entities || []) {
		for (const { cell: [x, y, z], quads } of entityQuads(entity)) {
			if (x < 0 || z < 0 || x >= sx || z >= sz || y < bottom || y >= sy) continue;
			const entry = packEntry(quads, textureNumber);
			if (!entry) continue;
			palette.push(entry);
			blocks.push(x, y, z, palette.length - 1);
		}
	}
	// Drop palette entries no kept block uses.
	const used = [...new Set(blocks.filter((_, i) => i % 4 === 3))].sort((a, b) => a - b);
	const remap = new Map(used.map((p, i) => [p, i]));
	for (let i = 3; i < blocks.length; i += 4) blocks[i] = remap.get(blocks[i]);
	// Renumber textures to those the kept entries use.
	const kept = used.map((p) => palette[p]);
	const usedTextures = [...new Set(kept.flatMap((e) => e.quads.map((q) => q[0])))].sort((a, b) => a - b);
	const texRemap = new Map(usedTextures.map((t, i) => [t, i]));
	for (const entry of kept) for (const q of entry.quads) q[0] = texRemap.get(q[0]);
	return { size_x: sx, size_y: sy, size_z: sz, textures: usedTextures.map((t) => textureList[t]), palette: kept, blocks };
}

// Hand-sourced shape ids whose blueprint goes by another name (the mod's own
// typos and abbreviations - see OVERRIDES in generate_rooftop_renders.js).
const HAND_SOURCED_ALIASES = {
	horticulture_altfarmer: "horticulture_alfarmer",
	birail_plug_b: "birail_plub_b",
	monorail_plug_b: "monorail_plub_b",
	// The pack has one short monorail piece; the catalog lists it twice.
	monorail_short_a: "monorail_short",
	monorail_short_b: "monorail_short",
	infra_plaza_large: "plaza_large",
	infra_plaza_medium: "plaza_medium",
	infra_plaza_small: "plaza_small",
	roads_station_medium: "roads_station_med",
	walls_corners_corner_a: "corners_corner_a",
	walls_corners_corner_b: "corners_corner_b",
	walls_corners_tower: "corners_tower",
	walls_gates_double: "gates_double",
	walls_gates_double_house: "gates_double_house",
	walls_gates_single: "gates_single",
	walls_gates_single_house: "gates_single_house",
	walls_misc_cross: "misc_cross",
	walls_misc_diagonal: "misc_diagonal",
	walls_misc_end_tower: "misc_end_tower",
	canal_bridge: "canal_canal_bridge",
	canal_corner: "canal_canal_corner",
	canal_innercorner: "canal_canal_innercorner",
	canal_straight: "canal_canal_straight",
	walls_corner: "corner_corner",
	walls_innercorner: "corner_innercorner",
	walls_tcorner: "corner_tcorner",
	walls_gate: "gate_gate",
	walls_segment: "segment_segment",
	walls_tower: "tower_tower",
};

// A headless browser running lib/iso-render.js, served from the repo so
// it finds the textures. -> { render(data, rotation) -> webp Buffer, close }
async function startRenderer() {
	const http = require("http");
	const { chromium } = require("playwright");
	const types = { ".js": "text/javascript", ".png": "image/png", ".html": "text/html" };
	const server = http.createServer((req, res) => {
		// A blank page at the root, so the textures' repo-relative paths
		// resolve.
		if (req.url === "/") {
			res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html>");
			return;
		}
		const file = path.join(REPO_ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
		if (!file.startsWith(REPO_ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
			res.writeHead(404).end();
			return;
		}
		res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
		fs.createReadStream(file).pipe(res);
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const browser = await chromium.launch();
	const page = await browser.newPage({ deviceScaleFactor: 1 });
	await page.goto(`http://127.0.0.1:${server.address().port}/`);
	return {
		// view: "front" | "back" (from those corners) | "top".
		async render(data, view) {
			const options =
				view === "top"
					? { view: "top", maxWidth: data.size_x * TOP_SCALE, maxHeight: data.size_z * TOP_SCALE, maxScale: TOP_SCALE }
					: { rotation: view === "back" ? 2 : 0, maxWidth: IMAGE.maxWidth, maxHeight: IMAGE.maxHeight, maxScale: IMAGE.maxScale };
			const url = await page.evaluate(
				async ({ data, options, quality }) => {
					const { renderIso } = await import("/lib/iso-render.js");
					const canvas = document.createElement("canvas");
					await renderIso(data, canvas, options);
					return canvas.toDataURL("image/webp", quality);
				},
				{ data, options, quality: IMAGE.quality },
			);
			return Buffer.from(url.split(",")[1], "base64");
		},
		async close() {
			await browser.close();
			server.close();
		},
	};
}

async function main() {
	assetsRoot();
	const root = blueprintRoot();
	const args = process.argv.slice(2);
	const withPhotos = args.includes("--with-photos");
	const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
	const dataDir = valueOf("--data") && path.resolve(valueOf("--data"));
	// --shapes a,b: just those shapes, leaving the style's other renders.
	const onlyShapes = valueOf("--shapes") ? new Set(valueOf("--shapes").split(",")) : null;
	const only = new Set(args.filter((arg, i) => !arg.startsWith("--") && !["--data", "--shapes"].includes(args[i - 1])));
	if (!only.size) {
		console.error("Name the styles to render, e.g. node scripts/generate_iso_renders.js rustic");
		process.exit(1);
	}
	if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
	const renderer = await startRenderer();

	for (const pack of PACKS.filter((p) => only.has(p.id))) {
		const styleFile = `styles/${pack.id}.json`;
		const styleDir = path.join(OUT_DIR, pack.id);
		if (!onlyShapes) fs.rmSync(styleDir, { recursive: true, force: true });
		fs.mkdirSync(styleDir, { recursive: true });
		const { catalog, blueprints } = buildCatalog(pack, root);
		// The style's file on disk gets the `render` flags; its shapes are
		// the catalog's (generated styles' are written from the same
		// blueprints by generate_style_catalogs.js). Hand-sourced styles have
		// their own shape ids; find each one's blueprint through the
		// generated catalog (same id, an alias, or same label).
		const styleData = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, styleFile), "utf8"));
		for (const shape of styleData.shapes) if (!onlyShapes || onlyShapes.has(shape.id)) delete shape.render;
		const rendered = new Set();
		const shapes = (pack.handSourced ? styleData.shapes : catalog.shapes).filter((shape) => !onlyShapes || onlyShapes.has(shape.id));
		const generatedByLabel = new Map(catalog.shapes.map((s) => [s.label, s.id]));
		const blueprintFor = (shape) => {
			if (!pack.handSourced) return blueprints.get(shape.id);
			const id = [HAND_SOURCED_ALIASES[shape.id], shape.id, generatedByLabel.get(shape.label)].find((c) => c && blueprints.has(c));
			return id ? blueprints.get(id) : null;
		};
		let written = 0;
		let bytes = 0;
		for (const shape of shapes) {
			// A photo beats an approximation.
			if (!withPhotos && fs.existsSync(path.join(REPO_ROOT, "images", pack.id, `${shape.id}_front.jpg`))) continue;
			const blueprint = blueprintFor(shape);
			if (!blueprint) {
				console.warn(`  skip ${shape.id}: no blueprint`);
				continue;
			}
			const data = isoData(loadBlueprint(path.join(root, pack.dir, blueprint)));
			if (dataDir) fs.writeFileSync(path.join(dataDir, `${pack.id}_${shape.id}.json`), JSON.stringify(data));
			for (const view of ["front", "back", "top"]) {
				const webp = await renderer.render(data, view);
				fs.writeFileSync(path.join(styleDir, `${shape.id}_${view}.webp`), webp);
				bytes += webp.length;
			}
			rendered.add(shape.id);
			written++;
		}
		for (const shape of styleData.shapes) if (rendered.has(shape.id)) shape.render = true;
		fs.writeFileSync(path.join(REPO_ROOT, styleFile), JSON.stringify(styleData, null, "\t") + "\n");
		console.log(`${pack.id}: ${written} buildings, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
	}
	await renderer.close();
	if (drawnAsBoxes.size) console.log(`Drawn as rough boxes (no model): ${[...drawnAsBoxes].sort().join(", ")}`);
	const thumbs = await generateThumbnails([...only]);
	console.log(`${thumbs.written} thumbnails, ${(thumbs.bytes / 1024 / 1024).toFixed(1)} MB`);
}

if (require.main === module) {
	main().catch((error) => {
		console.error(error);
		process.exit(1);
	});
}

module.exports = { isoData };
