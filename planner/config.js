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
// photos: has front-view photos under images/<id>/, for the few buildings
// with no 3D render (today one: Medieval Spruce's full University). The
// rest - every other building - are previewed by their render; the style
// explorer photos the renders replaced were removed from the repo (see its
// history before they were deleted, or scripts/import_style_photos.js).
// Generated from scripts/style-packs.js - keep the two in step.
export const STYLE_FILES = [
	{ id: "caledonia", label: "Caledonia", group: "MineColonies", file: "styles/caledonia.json" },
	{ id: "medievalspruce", label: "Medieval Spruce", group: "MineColonies", file: "styles/medievalspruce.json", photos: true },
	{ id: "acacia", label: "Urban Savanna", group: "MineColonies", file: "styles/acacia.json" },
	{ id: "ancientathens", label: "Ancient Athens", group: "MineColonies", file: "styles/ancientathens.json" },
	{ id: "birch", label: "Urban Birch", group: "MineColonies", file: "styles/birch.json" },
	{ id: "cavern", label: "Cavern", group: "MineColonies", file: "styles/cavern.json" },
	{ id: "colonial", label: "Colonial", group: "MineColonies", file: "styles/colonial.json" },
	{ id: "darkoak", label: "Dark Oak Treehouse", group: "MineColonies", file: "styles/darkoak.json" },
	{ id: "fortress", label: "Fortress", group: "MineColonies", file: "styles/fortress.json" },
	{ id: "incan", label: "Incan", group: "MineColonies", file: "styles/incan.json" },
	{ id: "jungle", label: "Jungle Treehouse", group: "MineColonies", file: "styles/jungle.json" },
	{ id: "lostcity", label: "Lost Mesa City", group: "MineColonies", file: "styles/lostcity.json" },
	{ id: "medievalbirch", label: "Medieval Birch", group: "MineColonies", file: "styles/medievalbirch.json" },
	{ id: "medievaldarkoak", label: "Medieval Dark Oak", group: "MineColonies", file: "styles/medievaldarkoak.json" },
	{ id: "medievaloak", label: "Medieval Oak", group: "MineColonies", file: "styles/medievaloak.json" },
	{ id: "nordic", label: "Nordic Spruce", group: "MineColonies", file: "styles/nordic.json" },
	{ id: "original", label: "MineColonies Original", group: "MineColonies", file: "styles/original.json" },
	{ id: "pagoda", label: "Pagoda", group: "MineColonies", file: "styles/pagoda.json" },
	{ id: "sandstone", label: "Desert Oasis", group: "MineColonies", file: "styles/sandstone.json" },
	{ id: "shire", label: "Shire", group: "MineColonies", file: "styles/shire.json" },
	{ id: "spacewars", label: "Space Wars", group: "MineColonies", file: "styles/spacewars.json" },
	{ id: "truedwarven", label: "Stalactite Caves", group: "MineColonies", file: "styles/truedwarven.json" },
	{ id: "warped", label: "Warped Netherlands", group: "MineColonies", file: "styles/warped.json" },
	{ id: "antique", label: "Antique", group: "Stylecolonies", file: "styles/antique.json" },
	{ id: "crimsonkeep", label: "Crimson Keep", group: "Stylecolonies", file: "styles/crimsonkeep.json" },
	{ id: "farthestfrontier", label: "Farthest Frontier", group: "Stylecolonies", file: "styles/farthestfrontier.json" },
	{ id: "functionalfantasy", label: "Functional Fantasy", group: "Stylecolonies", file: "styles/functionalfantasy.json" },
	{ id: "highmagic", label: "High Magic", group: "Stylecolonies", file: "styles/highmagic.json" },
	{ id: "hive", label: "Hive", group: "Stylecolonies", file: "styles/hive.json" },
	{ id: "tropical", label: "Tropical", group: "Stylecolonies", file: "styles/tropical.json" },
	{ id: "aquatica", label: "Aquatica", group: "Stylecolonies", file: "styles/aquatica.json" },
	{ id: "corrupted", label: "Corrupted", group: "Stylecolonies", file: "styles/corrupted.json" },
	{ id: "fairytale", label: "FairyTale", group: "Stylecolonies", file: "styles/fairytale.json" },
	{ id: "frontier", label: "Frontier", group: "Stylecolonies", file: "styles/frontier.json" },
	{ id: "steampunk", label: "Steampunk", group: "Stylecolonies", file: "styles/steampunk.json" },
	{ id: "underwaterbase", label: "Underwater Base", group: "Stylecolonies", file: "styles/underwaterbase.json" },
	{ id: "wintervillage", label: "Winter Village", group: "Christmas Colonies", file: "styles/wintervillage.json" },
	{ id: "christmastree", label: "Christmas Tree", group: "Christmas Colonies", file: "styles/christmastree.json" },
	{ id: "littleton", label: "Littleton", group: "Small Colonies", file: "styles/littleton.json" },
	{ id: "sandyton", label: "Sandyton", group: "Small Colonies", file: "styles/sandyton.json" },
	{ id: "thaylardecorations", label: "Thaylar's Decorations", group: "Small Colonies", file: "styles/thaylardecorations.json" },
	{ id: "byzantine", label: "Byzantine", group: "Byzantine", file: "styles/byzantine.json" },
	{ id: "nile", label: "Nile", group: "Byzantine", file: "styles/nile.json" },
	{ id: "shogun", label: "Shogun", group: "Byzantine", file: "styles/shogun.json" },
	{ id: "rebelbase", label: "Rebel Base", group: "Byzantine", file: "styles/rebelbase.json" },
	{ id: "qinglingcity", label: "New Qingling City (新青岭城)", group: "Cyan Ancient City", file: "styles/qinglingcity.json" },
	{ id: "qinglingmarket", label: "Qingling Market Town (青岭市井)", group: "Cyan Ancient City", file: "styles/qinglingmarket.json" },
	{ id: "qinglinggardens", label: "Qingling Gardens (青岭园林)", group: "Cyan Ancient City", file: "styles/qinglinggardens.json" },
	{ id: "bitsandbobs", label: "Hog's Bits and Bobs", group: "Other packs", file: "styles/bitsandbobs.json" },
	{ id: "rustic", label: "Rustic", group: "Other packs", file: "styles/rustic.json" },
	{ id: "swordandkingdom", label: "Sword and Kingdom", group: "Other packs", file: "styles/swordandkingdom.json" },
];
