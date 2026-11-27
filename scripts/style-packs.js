// Every blueprint style pack the planner renders, and how one pack's
// .blueprint files become a style catalog (styles/<id>.json).
//
// Caledonia and Medieval Spruce have hand-sourced catalogs (from the
// style-explorer site) and only take render data from their blueprints. Every
// other style's catalog is generated here, straight from the blueprints:
// generate_style_catalogs.js writes them, generate_rooftop_renders.js uses
// the same grouping to find each shape's blueprint.
//
// Blueprints are read from a folder of extracted packs (BLUEPRINT_ROOT,
// laid out <namespace>/<pack>/... as in the jars) - see extract_jars.py.

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const NBT = require("../lib/nbt.js");

const REPO_ROOT = path.join(__dirname, "..");

function blueprintRoot() {
	const root = process.env.MINECOLONIES_BLUEPRINTS;
	if (!root || !fs.existsSync(root)) {
		console.error(
			"Set MINECOLONIES_BLUEPRINTS to a folder of extracted blueprint packs, made with\n" +
				"  python3 scripts/extract_jars.py blueprints <out-dir> <path/to/mods>/*.jar",
		);
		process.exit(1);
	}
	return root;
}

// id: the style's id (styles/<id>.json, images/<id>/). dir: the pack folder
// under the blueprint root. group: the jar it ships in, for the style picker.
// handSourced: catalog not generated here (see above).
// Left out on purpose: minecolonies/template (empty), the Chinese copy of
// Sword and Kingdom (same 370 blueprints as the English one), and Cyan
// Ancient City's 青岭城 (its pack.json says it only exists so old buildings
// can still upgrade) and A-青岭告示板-A (a two-scan notice board).
const PACKS = [
	...[
		["caledonia", "Caledonia", true],
		["medievalspruce", "Medieval Spruce", true],
		["acacia", "Urban Savanna"],
		["ancientathens", "Ancient Athens"],
		["birch", "Urban Birch"],
		["cavern", "Cavern"],
		["colonial", "Colonial"],
		["darkoak", "Dark Oak Treehouse"],
		["fortress", "Fortress"],
		["incan", "Incan"],
		["jungle", "Jungle Treehouse"],
		["lostcity", "Lost Mesa City"],
		["medievalbirch", "Medieval Birch"],
		["medievaldarkoak", "Medieval Dark Oak"],
		["medievaloak", "Medieval Oak"],
		["nordic", "Nordic Spruce"],
		["original", "MineColonies Original"],
		["pagoda", "Pagoda"],
		["sandstone", "Desert Oasis"],
		["shire", "Shire"],
		["spacewars", "Space Wars"],
		["truedwarven", "Stalactite Caves"],
		["warped", "Warped Netherlands"],
	].map(([id, label, handSourced]) => ({ id, label, dir: `minecolonies/${id}`, group: "MineColonies", handSourced: !!handSourced })),
	...[
		["antique", "Antique", "Antique"],
		["crimsonkeep", "Crimson Keep", "Crimson_Keep"],
		["farthestfrontier", "Farthest Frontier", "Farthest Frontier"],
		["functionalfantasy", "Functional Fantasy", "Functional Fantasy"],
		["highmagic", "High Magic", "High Magic"],
		["hive", "Hive", "Hive"],
		["tropical", "Tropical", "Tropical"],
		["aquatica", "Aquatica", "aquatica"],
		["corrupted", "Corrupted", "corrupted"],
		["fairytale", "FairyTale", "fairytale"],
		["frontier", "Frontier", "frontier"],
		["steampunk", "Steampunk", "steampunk"],
		["underwaterbase", "Underwater Base", "underwaterbase"],
	].map(([id, label, folder]) => ({ id, label, dir: `stylecolonies/${folder}`, group: "Stylecolonies" })),
	{ id: "wintervillage", label: "Winter Village", dir: "christmascolonies/wintervillage", group: "Christmas Colonies" },
	{ id: "christmastree", label: "Christmas Tree", dir: "christmascolonies/christmastree", group: "Christmas Colonies" },
	{ id: "littleton", label: "Littleton", dir: "smallcolonies/littleton", group: "Small Colonies" },
	{ id: "sandyton", label: "Sandyton", dir: "smallcolonies/sandyton", group: "Small Colonies" },
	{ id: "thaylardecorations", label: "Thaylar's Decorations", dir: "smallcolonies/decorations", group: "Small Colonies" },
	{ id: "byzantine", label: "Byzantine", dir: "byzantine/Byzantine_for_1.20", group: "Byzantine" },
	{ id: "nile", label: "Nile", dir: "byzantine/Nile", group: "Byzantine" },
	{ id: "shogun", label: "Shogun", dir: "byzantine/Shogun", group: "Byzantine" },
	{ id: "rebelbase", label: "Rebel Base", dir: "byzantine/Rebel_Base", group: "Byzantine" },
	{ id: "qinglingcity", label: "New Qingling City (新青岭城)", dir: "cyan_ancient_city/新青岭城", group: "Cyan Ancient City" },
	{ id: "qinglingmarket", label: "Qingling Market Town (青岭市井)", dir: "cyan_ancient_city/青岭市井", group: "Cyan Ancient City" },
	{ id: "qinglinggardens", label: "Qingling Gardens (青岭园林)", dir: "cyan_ancient_city/青岭园林", group: "Cyan Ancient City" },
	{
		id: "bitsandbobs",
		label: "Hog's Bits and Bobs",
		dir: "bitsandbobs/Bits-n-bobs",
		group: "Other packs",
		// Folders that hold several kinds of piece: their subfolders are the
		// tray's sub-tabs instead (landscaping/ -> Sun Shades, Parks, ...).
		splitFolders: ["landscaping", "markets", "player"],
		// Within a sub-tab, pieces are grouped by their first word (Defence
		// "cyan_gate" and "cyan_roof" -> Cyan), with these spellings merged.
		familyGroups: { crumbeling: "crumbling", run: "run_down", rundown: "run_down" },
	},
	{ id: "rustic", label: "Rustic", dir: "rustic/rustic", group: "Other packs" },
	{ id: "swordandkingdom", label: "Sword and Kingdom", dir: "sword_and_kingdom_schematic/sword_and_kingdom", group: "Other packs" },
];

// ---------- blueprint reading ----------

function loadBlueprint(file) {
	const buf = zlib.gunzipSync(fs.readFileSync(file));
	return NBT.parseNbtBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)).value;
}

// Two palette indices per Int32, high half first (see the render script).
function unpackIndices(v) {
	const total = v.size_x * v.size_y * v.size_z;
	const idx = new Uint16Array(total);
	let i = 0;
	for (const b of v.blocks) {
		idx[i++] = (b >>> 16) & 0xffff;
		if (i < total) idx[i++] = b & 0xffff;
	}
	return idx;
}

// Not materials: nothing gets placed (the same set the existing catalogs
// leave out - they do count water and banners).
const NOT_MATERIALS = new Set([
	"minecraft:air",
	"minecraft:structure_void",
	"structurize:blocksolidsubstitution",
	"structurize:blocksubstitution",
	"structurize:blocktagsubstitution",
	"structurize:blockfluidsubstitution",
]);

// Each cell's material name. A Domum Ornamentum block is a different item
// per texture combination, so it's named "<block>@@<textures, sorted>" from
// its tile entity's textureData - the same keys the hand-sourced catalogs
// use (planner/materials.js splits them back up).
function materialNames(bp, idx) {
	const textured = new Map();
	for (const te of bp.tile_entities || []) {
		if (te.x == null || !te.textureData) continue;
		textured.set((te.y * bp.size_z + te.z) * bp.size_x + te.x, [...new Set(Object.values(te.textureData))].sort().join(","));
	}
	const names = new Array(idx.length);
	for (let i = 0; i < idx.length; i++) {
		const name = bp.palette[idx[i]].Name;
		const textures = textured.get(i);
		// Its vanilla_*_compat blocks (fences, walls, stairs... in a vanilla
		// wood) stay one item each, as in the hand-sourced catalogs.
		const split = textures && name.startsWith("domum_ornamentum:") && !/:vanilla_\w+_compat$/.test(name);
		names[i] = split ? `${name}@@${textures}` : name;
	}
	return names;
}

// Hut blocks aren't materials either: the player places those.
const isMaterial = (name) => !NOT_MATERIALS.has(name) && !name.startsWith("minecolonies:blockhut");

function tally(names, include = () => true) {
	const counts = {};
	names.forEach((name, i) => {
		if (isMaterial(name) && include(i)) counts[name] = (counts[name] || 0) + 1;
	});
	return counts;
}

// Blocks to place going from `prev` to `next`: every cell whose block
// changes, counted by its new block. Levels that change size are a rebuild,
// so the whole of `next`.
function upgradeCost(prev, next) {
	const { size_x, size_y, size_z } = prev.bp;
	if (size_x !== next.bp.size_x || size_y !== next.bp.size_y || size_z !== next.bp.size_z) return tally(next.names);
	// Same block in another state (a stair turned, a log on its side) gets
	// placed again too.
	const state = (level, i) => {
		const entry = level.bp.palette[level.idx[i]];
		return `${level.names[i]}${JSON.stringify(entry.Properties || {})}`;
	};
	return tally(next.names, (i) => state(prev, i) !== state(next, i));
}

// The hut block the colony registers the building by, from the blueprint's
// own primary_offset - "minecolonies:blockhutfarmer" -> "farmer".
function primaryHut(bp, idx) {
	const po = bp.optional_data?.structurize?.primary_offset;
	if (!po) return null;
	const i = (po.y * bp.size_z + po.z) * bp.size_x + po.x;
	const name = bp.palette[idx[i]]?.Name || "";
	return name.startsWith("minecolonies:blockhut") ? name.slice("minecolonies:blockhut".length) : null;
}

// ---------- classification ----------

// Hut type -> how the planner names and files it. Labels and categories
// follow the hand-sourced catalogs (Plan Check finds buildings by these
// labels); huts those don't have follow the same pattern.
const HUTS = {
	alchemist: ["Alchemist", "craftsmanship", "luxury", "⚗️"],
	archery: ["Archery", "military", "", "🏹"],
	baker: ["Baker", "craftsmanship", "luxury", "🥖"],
	barracks: ["Barracks", "military", "", "🪖"],
	barrackstower: ["Barracks Tower", "military", "", "🪖"],
	beekeeper: ["Beekeeper", "farming", "husbandry", "🐝"],
	blacksmith: ["Blacksmith", "craftsmanship", "metallurgy", "⚒️"],
	builder: ["Builder", "fundamentals", "", "🏗️"],
	chickenherder: ["Chicken Herder", "farming", "husbandry", "🐔"],
	citizen: ["Residence", "fundamentals", "", "🏠"],
	combatacademy: ["Combat Academy", "military", "", "🎓"],
	composter: ["Composter", "farming", "horticulture", "♻️"],
	concretemixer: ["Concrete Mixer", "craftsmanship", "luxury", "🧱"],
	cook: ["Cook", "fundamentals", "", "🍳"],
	cowboy: ["Cowboy", "farming", "husbandry", "🐄"],
	crusher: ["Crusher", "craftsmanship", "masonry", "🪨"],
	deliveryman: ["Deliveryman", "craftsmanship", "storage", "📦"],
	dyer: ["Dyer", "craftsmanship", "luxury", "🎨"],
	enchanter: ["Enchanter", "mystic", "", "🔮"],
	farmer: ["Farmer", "farming", "horticulture", "🌾"],
	field: ["Field", "farming", "horticulture", "🌾"],
	fisherman: ["Fisherman", "farming", "husbandry", "🎣"],
	fletcher: ["Fletcher", "craftsmanship", "carpentry", "🏹"],
	florist: ["Florist", "farming", "horticulture", "🌸"],
	gatehouse: ["Gatehouse", "military", "", "🛡️"],
	glassblower: ["Glassblower", "craftsmanship", "luxury", "🧪"],
	graveyard: ["Graveyard", "mystic", "", "🔮"],
	guardtower: ["Guard Tower", "military", "", "🛡️"],
	hospital: ["Hospital", "fundamentals", "", "🏥"],
	kitchen: ["Kitchen", "craftsmanship", "luxury", "🍳"],
	library: ["Library", "education", "", "📚"],
	lumberjack: ["Lumberjack", "fundamentals", "", "🪓"],
	mechanic: ["Mechanic", "craftsmanship", "metallurgy", "🛠️"],
	miner: ["Miner", "fundamentals", "", "⛏️"],
	mysticalsite: ["Mystical Site", "mystic", "", "🔮"],
	netherworker: ["Nether Worker", "mystic", "", "🔮"],
	plantation: ["Plantation", "farming", "horticulture", "🌴"],
	plantationfield: ["Plantation Field", "farming", "horticulture", "🌴"],
	rabbithutch: ["Rabbit Hutch", "farming", "husbandry", "🐇"],
	sawmill: ["Sawmill", "craftsmanship", "carpentry", "🪓"],
	school: ["School", "education", "", "🏫"],
	shepherd: ["Shepherd", "farming", "husbandry", "🐑"],
	sifter: ["Sifter", "craftsmanship", "masonry", "🧺"],
	smeltery: ["Smeltery", "craftsmanship", "metallurgy", "🔥"],
	stable: ["Stable", "military", "", "🐴"],
	stonemason: ["Stone Mason", "craftsmanship", "masonry", "🪨"],
	stonesmeltery: ["Stone Smeltery", "craftsmanship", "masonry", "🔥"],
	swineherder: ["Swineherder", "farming", "husbandry", "🐖"],
	tavern: ["Tavern", "fundamentals", "", "🍺"],
	townhall: ["Town Hall", "fundamentals", "", "🏛️"],
	university: ["University", "education", "", "🎓"],
	warehouse: ["Warehouse", "craftsmanship", "storage", "📦"],
};

// A pack's top-level folder -> planner category. Chinese packs suffix their
// folder names per pack ("农业_", "农业cy", "农业》"); those are stripped first.
// Folders not listed (landscaping, keep, garden, ...) are classified by the
// blueprint's hut instead, or are decoration if it has none.
const FOLDER_CATEGORIES = {
	agriculture: "farming",
	farms: "farming",
	craftsmanship: "craftsmanship",
	decorations: "decoration",
	education: "education",
	fundamentals: "fundamentals",
	infrastructure: "infrastructure",
	roads: "infrastructure",
	sewer: "infrastructure",
	military: "military",
	mystic: "mystic",
	mystical: "mystic",
	walls: "walls",
	基础: "fundamentals",
	工业: "craftsmanship",
	农业: "farming",
	军事: "military",
	城墙: "walls",
	奥秘: "mystic",
	教育: "education",
	水道: "infrastructure",
};

const CATEGORY_EMOJI = {
	farming: "🌾",
	craftsmanship: "⚒️",
	decoration: "🌿",
	education: "📚",
	fundamentals: "🏠",
	infrastructure: "🛣️",
	military: "🛡️",
	mystic: "🔮",
	walls: "🧱",
};

function folderKey(name) {
	return name.toLowerCase().replace(/(cy|[_》])+$/u, "");
}

const isAscii = (s) => /^[\x20-\x7e]*$/.test(s);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

// "pully_tower" -> "Pully Tower", "UniversityLibrary" -> "University Library".
function titleCase(s) {
	if (!isAscii(s)) return s.replace(/[_-]+/g, " ").trim();
	return s
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.replace(/[_-]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

// The shape's name: a hut's own name when the file is named after it
// ("farmer" -> "Farmer", "altfarmer" -> "Alt Farmer"), else the hut's name
// with the file's in brackets ("jinohotel" with a citizen hut -> "Residence
// (Jinohotel)") so Plan Check still knows what it is.
function shapeLabel(stem, hut) {
	if (!hut || !HUTS[hut]) return titleCase(stem) || stem;
	const hutLabel = HUTS[hut][0];
	const n = norm(stem);
	if (n === hut || n === norm(hutLabel)) return hutLabel;
	if (n === `alt${hut}` || n === `alt${norm(hutLabel)}`) return `Alt ${hutLabel}`;
	return `${hutLabel} (${titleCase(stem)})`;
}

// ---------- pack -> shapes ----------

function walk(dir, out) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) walk(full, out);
		else if (entry.name.endsWith(".blueprint")) out.push(full);
	}
}

// Groups a pack's files into shapes: "farmer1".."farmer5" in one folder are
// one shape with five levels. A run that doesn't go 1, 2, 3... (a lone
// "basement0", a "foo" next to "foo1") stays as separate one-level shapes.
// -> [{ folder: ["agriculture", "horticulture"], stem, levels: [rel, ...] }]
// with rel the blueprint path relative to the pack, lowest level first.
function groupBlueprints(packDir) {
	const files = [];
	walk(packDir, files);
	const groups = new Map();
	for (const full of files.sort()) {
		const rel = path.relative(packDir, full).split(path.sep).join("/");
		const folder = path.posix.dirname(rel);
		const base = path.posix.basename(rel, ".blueprint");
		const [, stem, digits] = base.match(/^(.*?)(\d*)$/);
		const key = `${folder}/${stem}`;
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push({ rel, base, stem, level: digits ? parseInt(digits, 10) : null });
	}
	const shapes = [];
	for (const entries of groups.values()) {
		entries.sort((a, b) => (a.level ?? -1) - (b.level ?? -1));
		const folder = path.posix.dirname(entries[0].rel).split("/").filter((p) => p !== ".");
		// Some packs (Byzantine's) also ship a level 0: the hut before it's
		// built, not a level the planner shows.
		const built = entries.length > 1 && entries[0].level === 0 ? entries.slice(1) : entries;
		const sequential = built.every((e, i) => e.level === i + 1) && entries[0].stem;
		if (sequential) {
			shapes.push({ folder, stem: entries[0].stem, levels: built.map((e) => e.rel) });
		} else {
			for (const e of entries) shapes.push({ folder, stem: e.base, levels: [e.rel] });
		}
	}
	return shapes;
}

// Category, subcategory, id stem for one grouped shape, and `depth`: how
// many folders the category and subcategory used up (the rest, if any, say
// which group within the sub-tab it's in).
function classify(folder, hut, pack = {}) {
	const top = folder[0] || "";
	const folderCategory = FOLDER_CATEGORIES[folderKey(top)];
	if (folderCategory) {
		const sub = folder[1] && isAscii(folder[1]) ? slug(folder[1]) : "";
		return { category: folderCategory, subcategory: sub, idPrefix: [sub || folderCategory, ...folder.slice(2)], depth: 2 };
	}
	if (hut && HUTS[hut]) {
		const [, category, sub] = HUTS[hut];
		return { category, subcategory: sub, idPrefix: [sub || category], depth: folder.length };
	}
	const sub = top && isAscii(top) ? slug(top) : "";
	// (The id keeps the whole path, so ids don't change with the split.)
	const idPrefix = [sub || "decoration", ...folder.slice(1)];
	if (pack.splitFolders?.includes(sub) && folder[1] && isAscii(folder[1])) {
		return { category: "decoration", subcategory: slug(folder[1]), idPrefix, depth: 2, split: true };
	}
	return { category: "decoration", subcategory: sub, idPrefix, depth: 1 };
}

// The group a piece sits in within its sub-tab: the next folder down
// (lighting/organic/), or for packs with familyGroups the first word of its
// name after the sub-tab's own (defence/defence_cyan_gate -> "cyan").
function trayGroup(pack, folder, depth, stem) {
	if (folder[depth] && isAscii(folder[depth])) return slug(folder[depth]);
	if (!pack.familyGroups || !isAscii(stem)) return "";
	const words = slug(stem).split("_");
	const own = slug(folder[depth - 1] || "").split("_");
	while (words.length > 1 && words[0] === own[0]) {
		words.shift();
		own.shift();
	}
	const first = words[0] || "";
	return pack.familyGroups[first] || first;
}

// Groups worth showing: a sub-tab's pieces are grouped only when at least
// two groups have two or more pieces; a lone piece goes ungrouped (shown
// under "Other"). A split-out sub-tab with a single piece moves to "misc".
function tidyGroups(shapes) {
	const bySub = new Map();
	for (const shape of shapes) {
		const key = `${shape.category}/${shape.subcategory || ""}`;
		if (!bySub.has(key)) bySub.set(key, []);
		bySub.get(key).push(shape);
	}
	for (const members of bySub.values()) {
		if (members.length === 1 && members[0].splitOut) members[0].subcategory = "misc";
		const counts = new Map();
		for (const { group } of members) if (group) counts.set(group, (counts.get(group) || 0) + 1);
		const real = [...counts].filter(([, n]) => n >= 2).map(([g]) => g);
		for (const shape of members) {
			if (real.length < 2 || !real.includes(shape.group)) delete shape.group;
		}
	}
	for (const shape of shapes) delete shape.splitOut;
}

// The folders that say what a non-hut piece is ("Granite Ramp Long", not
// just "Ramp Long"): those under its category folder, or all of them when
// the top one isn't a category (less a split folder, which the tray no
// longer shows: "Parks Hedge Maze", not "Landscaping Parks Hedge Maze").
function labelFolders(folder, pack = {}) {
	const top = folder[0] || "";
	let parts = FOLDER_CATEGORIES[folderKey(top)] ? folder.slice(1) : folder;
	if (parts === folder && folder[1] && pack.splitFolders?.includes(slug(top))) parts = folder.slice(1);
	return parts.filter(isAscii);
}

function shortHash(s) {
	return crypto.createHash("sha1").update(s).digest("hex").slice(0, 8);
}

// Builds one pack's catalog: { name, shapes } in the styles/*.json format,
// and each shape's blueprint (highest level, pack-relative) for the render
// script. Shapes come out in a stable order (sorted paths), so ids made
// unique by suffixing stay the same between runs.
function buildCatalog(pack, root = blueprintRoot()) {
	const packDir = path.join(root, pack.dir);
	const shapes = [];
	const blueprints = new Map(); // shape id -> pack-relative .blueprint path
	const usedIds = new Set();
	const folders = new Map(); // shape -> its folder path, for labels
	for (const group of groupBlueprints(packDir)) {
		const loaded = group.levels.map((rel) => {
			const bp = loadBlueprint(path.join(packDir, rel));
			const idx = unpackIndices(bp);
			return { rel, bp, idx, names: materialNames(bp, idx) };
		});
		const top = loaded[loaded.length - 1];
		const hut = primaryHut(top.bp, top.idx);
		const { category, subcategory, idPrefix, depth, split } = classify(group.folder, hut, pack);

		let id = slug([...idPrefix, group.stem].filter(isAscii).join("_"));
		if (!isAscii(group.stem) || !id) id = `${slug(idPrefix.filter(isAscii).join("_")) || category}_${shortHash(top.rel)}`;
		if (usedIds.has(id)) {
			let n = 2;
			while (usedIds.has(`${id}_${n}`)) n++;
			id = `${id}_${n}`;
		}
		usedIds.add(id);

		const levels = loaded.map((level, i) => {
			const materials = tally(level.names);
			const cost = i === 0 ? materials : upgradeCost(loaded[i - 1], level);
			return { level: i + 1, materials, upgradeCost: cost };
		});
		// A blueprint that's all air/substitution has nothing to show or build.
		if (Object.keys(levels[levels.length - 1].materials).length === 0) {
			usedIds.delete(id);
			continue;
		}
		const shape = {
			id,
			// (A folder named like the piece in it says it once: "Lighthouse".)
			label: hut ? shapeLabel(group.stem, hut) : titleCase([...labelFolders(group.folder, pack), group.stem].join(" ")).replace(/\b(\w+)(?: \1\b)+/g, "$1"),
			w: top.bp.size_x,
			h: top.bp.size_z,
			category,
			emoji: (hut && HUTS[hut]?.[3]) || CATEGORY_EMOJI[category],
			levels,
		};
		if (subcategory) shape.subcategory = subcategory;
		const trayGroupName = hut ? "" : trayGroup(pack, group.folder, depth, group.stem);
		if (trayGroupName) shape.group = trayGroupName;
		if (split) shape.splitOut = true;
		shapes.push(shape);
		blueprints.set(id, top.rel);
		folders.set(shape, group.folder);
	}
	disambiguateLabels(shapes, folders);
	tidyGroups(shapes);
	return { catalog: { name: pack.label, shapes }, blueprints };
}

// The same building can sit in several folders (Cavern's default/ and
// megahall/ Farmer, an Alchemist under both craftsmanship/ and mystic/).
// The first keeps its plain label - Plan Check looks buildings up by exact
// label - and the rest get the folder that tells them apart:
// "Farmer (Megahall)".
function disambiguateLabels(shapes, folders) {
	const byLabel = new Map();
	for (const shape of shapes) {
		if (!byLabel.has(shape.label)) byLabel.set(shape.label, []);
		byLabel.get(shape.label).push(shape);
	}
	for (const group of byLabel.values()) {
		if (group.length < 2) continue;
		const shared = (part) => group.every((shape) => folders.get(shape).includes(part));
		group.slice(1).forEach((shape, i) => {
			const own = folders.get(shape).filter((part) => !shared(part) && isAscii(part));
			const tag = own.length ? titleCase(own.join(" ")) : String(i + 2);
			shape.label = shape.label.endsWith(")") ? `${shape.label.slice(0, -1)}, ${tag})` : `${shape.label} (${tag})`;
		});
	}
}

module.exports = {
	REPO_ROOT,
	PACKS,
	HUTS,
	blueprintRoot,
	buildCatalog,
	groupBlueprints,
	loadBlueprint,
	unpackIndices,
	shapeLabel,
	titleCase,
};
