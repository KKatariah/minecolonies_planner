// The on-disk format of rooftop-data/*.json.
//
// A render is a grid of cells ({ name, icon, shape, ... } or null), size_z
// rows of size_x. Written out as-is, every cell repeats all its keys and a
// building takes ~40 KB; with thousands of buildings across the styles that
// adds up. So files store each distinct cell once, in `palette` (index 0 is
// the empty cell), and the grid as rows of palette indexes:
//
//   { size_x, size_z, palette: [null, {...}, ...], rows: [[0, 1, 1, ...], ...] }
//
// expandRooftopData() turns that back into { size_x, size_z, grid }. Cells
// equal in content come back as the same object - nothing mutates them.

export function packRooftopData({ size_x, size_z, grid }) {
	const palette = [null];
	const indexByKey = new Map([["null", 0]]);
	const rows = grid.map((row) =>
		row.map((cell) => {
			const key = JSON.stringify(cell);
			if (!indexByKey.has(key)) {
				indexByKey.set(key, palette.length);
				palette.push(cell);
			}
			return indexByKey.get(key);
		}),
	);
	return { size_x, size_z, palette, rows };
}

// Also accepts the old { grid } form unchanged.
export function expandRooftopData(data) {
	if (!data || data.grid || !Array.isArray(data.rows)) return data;
	const { size_x, size_z, palette, rows } = data;
	return { size_x, size_z, grid: rows.map((row) => row.map((i) => palette[i] ?? null)) };
}
