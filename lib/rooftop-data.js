// The on-disk format of rooftop-data/*.json.
//
// A render is a grid of cells ({ name, icon, shape, ... } or null), size_z
// rows of size_x. Written out as-is, every cell repeats all its keys and a
// building takes ~40 KB; with thousands of buildings across the styles that
// adds up. So files store each distinct cell once, in `palette` (index 0 is
// the empty cell), and the grid as rows of palette indexes:
//
//   { v: 2, size_x, size_z, palette: [null, {...}, ...], rows: [[0, 1, 1, ...], ...] }
//
// Version 2 also writes each palette cell lean: the fields that are usually
// null (OPTIONAL_FIELDS) only when set, and icons as just their file name
// under images/materials/ ("minecraft_block_stone" for
// "images/materials/minecraft_block_stone.png"). Most of a file is its
// palette, so that roughly halves it.
//
// expandRooftopData() turns any version back into { size_x, size_z, grid },
// with every cell exactly as it was packed (nulls and full icon paths
// restored). Cells equal in content come back as the same object - nothing
// mutates them.

const ICON_DIR = "images/materials/";
const ICON_EXT = ".png";
// Cell fields stored only when not null; expanded back to null.
const OPTIONAL_FIELDS = ["icon", "shape", "facingDarken", "fenceConnections", "wallConnections", "topper"];
// Fields holding an icon path, on the cell and on its topper.
const ICON_FIELDS = ["icon", "underlayIcon"];

const shortIcon = (icon) =>
	typeof icon === "string" && icon.startsWith(ICON_DIR) && icon.endsWith(ICON_EXT) && !icon.slice(ICON_DIR.length, -ICON_EXT.length).includes("/")
		? icon.slice(ICON_DIR.length, -ICON_EXT.length)
		: icon;
const fullIcon = (icon) => (typeof icon === "string" && !icon.includes("/") ? ICON_DIR + icon + ICON_EXT : icon);

function shortenIcons(object) {
	const out = { ...object };
	for (const field of ICON_FIELDS) if (field in out) out[field] = shortIcon(out[field]);
	return out;
}

function expandIcons(object) {
	const out = { ...object };
	for (const field of ICON_FIELDS) if (field in out) out[field] = fullIcon(out[field]);
	return out;
}

function leanCell(cell) {
	if (!cell) return cell;
	const out = shortenIcons(cell);
	for (const field of OPTIONAL_FIELDS) if (out[field] === null) delete out[field];
	if (out.topper) out.topper = shortenIcons(out.topper);
	return out;
}

function fullCell(cell) {
	if (!cell) return null;
	const out = expandIcons(cell);
	for (const field of OPTIONAL_FIELDS) out[field] ??= null;
	if (out.topper) out.topper = expandIcons(out.topper);
	return out;
}

export function packRooftopData({ size_x, size_z, grid }) {
	const palette = [null];
	const indexByKey = new Map([["null", 0]]);
	const rows = grid.map((row) =>
		row.map((cell) => {
			const key = JSON.stringify(cell);
			if (!indexByKey.has(key)) {
				indexByKey.set(key, palette.length);
				palette.push(leanCell(cell));
			}
			return indexByKey.get(key);
		}),
	);
	return { v: 2, size_x, size_z, palette, rows };
}

// A render's exterior doors, unrotated, as the catalog stores them (the
// `doors` field on a shape in styles/*.json, so placing a building doesn't
// need its whole render data): { size_x, size_z, cells: [{ x, z,
// horizontal }] } - each door cell, and whether its doorway runs across -
// or null when it has none. Takes expanded data ({ size_x, size_z, grid }).
export function exteriorDoors({ size_x, size_z, grid }) {
	const cells = [];
	grid.forEach((row, z) =>
		row.forEach((cell, x) => {
			if (cell?.hasDoor && cell.doorIsExterior) cells.push({ x, z, horizontal: cell.doorOrientation === "horizontal" });
		}),
	);
	return cells.length ? { size_x, size_z, cells } : null;
}

// Also accepts version 1 (palette cells written in full) and the old
// { grid } form unchanged.
export function expandRooftopData(data) {
	if (!data || data.grid || !Array.isArray(data.rows)) return data;
	const { size_x, size_z, rows } = data;
	const palette = data.v === 2 ? data.palette.map(fullCell) : data.palette;
	return { size_x, size_z, grid: rows.map((row) => row.map((i) => palette[i] ?? null)) };
}
