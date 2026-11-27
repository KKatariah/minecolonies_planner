// Fixed values shared across the planner.

// On-screen pixels per block at 100% zoom. Everything placed on the grid is
// positioned in multiples of this.
export const cellSize = 5;

// Minecraft chunk width in blocks; Ctrl/Cmd snaps placement to this.
export const chunkSize = 16;

// The default grid covers one whole region file (512x512 blocks); it grows
// to fit an uploaded world background or a loaded plan.
export const DEFAULT_GRID_SIZE = 32 * 16;

// Largest grid a plan may use, per axis - the same ceiling world-terrain.js
// puts on an uploaded background.
export const MAX_PLAN_GRID_DIMENSION = 16384;

// Every building style the planner can load. A plan can mix them, since a
// colony can in-game. group: the mod the style comes from, for the picker.
// photos: has front-view photos under images/<id>/ (from the style
// explorer; see scripts/import_style_photos.js). Shapes without one, and
// styles without any, are previewed by their top-down render.
// Generated from scripts/style-packs.js - keep the two in step.
export const STYLE_FILES = [
	{ id: "caledonia", label: "Caledonia", group: "MineColonies", file: "styles/caledonia.json", photos: true },
	{ id: "medievalspruce", label: "Medieval Spruce", group: "MineColonies", file: "styles/medievalspruce.json", photos: true },
	{ id: "acacia", label: "Urban Savanna", group: "MineColonies", file: "styles/acacia.json", photos: true },
	{ id: "ancientathens", label: "Ancient Athens", group: "MineColonies", file: "styles/ancientathens.json", photos: true },
	{ id: "birch", label: "Urban Birch", group: "MineColonies", file: "styles/birch.json", photos: true },
	{ id: "cavern", label: "Cavern", group: "MineColonies", file: "styles/cavern.json", photos: true },
	{ id: "colonial", label: "Colonial", group: "MineColonies", file: "styles/colonial.json", photos: true },
	{ id: "darkoak", label: "Dark Oak Treehouse", group: "MineColonies", file: "styles/darkoak.json", photos: true },
	{ id: "fortress", label: "Fortress", group: "MineColonies", file: "styles/fortress.json", photos: true },
	{ id: "incan", label: "Incan", group: "MineColonies", file: "styles/incan.json", photos: true },
	{ id: "jungle", label: "Jungle Treehouse", group: "MineColonies", file: "styles/jungle.json", photos: true },
	{ id: "lostcity", label: "Lost Mesa City", group: "MineColonies", file: "styles/lostcity.json", photos: true },
	{ id: "medievalbirch", label: "Medieval Birch", group: "MineColonies", file: "styles/medievalbirch.json", photos: true },
	{ id: "medievaldarkoak", label: "Medieval Dark Oak", group: "MineColonies", file: "styles/medievaldarkoak.json", photos: true },
	{ id: "medievaloak", label: "Medieval Oak", group: "MineColonies", file: "styles/medievaloak.json", photos: true },
	{ id: "nordic", label: "Nordic Spruce", group: "MineColonies", file: "styles/nordic.json", photos: true },
	{ id: "original", label: "MineColonies Original", group: "MineColonies", file: "styles/original.json", photos: true },
	{ id: "pagoda", label: "Pagoda", group: "MineColonies", file: "styles/pagoda.json", photos: true },
	{ id: "sandstone", label: "Desert Oasis", group: "MineColonies", file: "styles/sandstone.json", photos: true },
	{ id: "shire", label: "Shire", group: "MineColonies", file: "styles/shire.json", photos: true },
	{ id: "spacewars", label: "Space Wars", group: "MineColonies", file: "styles/spacewars.json", photos: true },
	{ id: "truedwarven", label: "Stalactite Caves", group: "MineColonies", file: "styles/truedwarven.json", photos: true },
	{ id: "warped", label: "Warped Netherlands", group: "MineColonies", file: "styles/warped.json", photos: true },
	{ id: "antique", label: "Antique", group: "Stylecolonies", file: "styles/antique.json", photos: true },
	{ id: "crimsonkeep", label: "Crimson Keep", group: "Stylecolonies", file: "styles/crimsonkeep.json", photos: true },
	{ id: "farthestfrontier", label: "Farthest Frontier", group: "Stylecolonies", file: "styles/farthestfrontier.json" },
	{ id: "functionalfantasy", label: "Functional Fantasy", group: "Stylecolonies", file: "styles/functionalfantasy.json", photos: true },
	{ id: "highmagic", label: "High Magic", group: "Stylecolonies", file: "styles/highmagic.json", photos: true },
	{ id: "hive", label: "Hive", group: "Stylecolonies", file: "styles/hive.json", photos: true },
	{ id: "tropical", label: "Tropical", group: "Stylecolonies", file: "styles/tropical.json", photos: true },
	{ id: "aquatica", label: "Aquatica", group: "Stylecolonies", file: "styles/aquatica.json", photos: true },
	{ id: "corrupted", label: "Corrupted", group: "Stylecolonies", file: "styles/corrupted.json" },
	{ id: "fairytale", label: "FairyTale", group: "Stylecolonies", file: "styles/fairytale.json", photos: true },
	{ id: "frontier", label: "Frontier", group: "Stylecolonies", file: "styles/frontier.json", photos: true },
	{ id: "steampunk", label: "Steampunk", group: "Stylecolonies", file: "styles/steampunk.json", photos: true },
	{ id: "underwaterbase", label: "Underwater Base", group: "Stylecolonies", file: "styles/underwaterbase.json", photos: true },
	{ id: "wintervillage", label: "Winter Village", group: "Christmas Colonies", file: "styles/wintervillage.json" },
	{ id: "christmastree", label: "Christmas Tree", group: "Christmas Colonies", file: "styles/christmastree.json" },
	{ id: "littleton", label: "Littleton", group: "Small Colonies", file: "styles/littleton.json", photos: true },
	{ id: "sandyton", label: "Sandyton", group: "Small Colonies", file: "styles/sandyton.json", photos: true },
	{ id: "thaylardecorations", label: "Thaylar's Decorations", group: "Small Colonies", file: "styles/thaylardecorations.json" },
	{ id: "byzantine", label: "Byzantine", group: "Byzantine", file: "styles/byzantine.json", photos: true },
	{ id: "nile", label: "Nile", group: "Byzantine", file: "styles/nile.json", photos: true },
	{ id: "shogun", label: "Shogun", group: "Byzantine", file: "styles/shogun.json", photos: true },
	{ id: "rebelbase", label: "Rebel Base", group: "Byzantine", file: "styles/rebelbase.json" },
	{ id: "qinglingcity", label: "New Qingling City (新青岭城)", group: "Cyan Ancient City", file: "styles/qinglingcity.json" },
	{ id: "qinglingmarket", label: "Qingling Market Town (青岭市井)", group: "Cyan Ancient City", file: "styles/qinglingmarket.json" },
	{ id: "qinglinggardens", label: "Qingling Gardens (青岭园林)", group: "Cyan Ancient City", file: "styles/qinglinggardens.json" },
	{ id: "bitsandbobs", label: "Hog's Bits and Bobs", group: "Other packs", file: "styles/bitsandbobs.json" },
	{ id: "rustic", label: "Rustic", group: "Other packs", file: "styles/rustic.json" },
	{ id: "swordandkingdom", label: "Sword and Kingdom", group: "Other packs", file: "styles/swordandkingdom.json" },
];
