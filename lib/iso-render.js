// Draws a building isometrically from iso-data/*.json (made by
// scripts/generate_iso_renders.js): every face of every block's model, as a
// textured parallelogram, back to front, shaded by which way it faces.
//
// Seen from one of four corners (rotation 0-3, each a quarter turn of the
// building), looking down at ELEVATION degrees (a little lower than true
// isometric's 35.26, so walls show more and roofs less): a face is drawn if
// it points towards the viewer and isn't flat against a solid neighbour. Each face is
// its part of its texture put through the canvas transform that maps the
// texture onto it.

// Orthographic camera at a corner (45 degrees round), ELEVATION degrees up.
// Screen x = (x - z) * ACROSS, screen y = (x + z) * DEPTH - y * UP, in block
// units; ACROSS is fixed so widths match true isometric.
const ELEVATION = 28;
const ACROSS = Math.cos(Math.PI / 6);
const DEPTH = ACROSS * Math.sin((ELEVATION * Math.PI) / 180);
const UP = (ACROSS * Math.cos((ELEVATION * Math.PI) / 180)) / Math.SQRT1_2;
// Towards the viewer, from a corner; and from straight above (view "top").
const TOP_VIEW = [0, 1, 0];
const VIEW = [
	Math.cos((ELEVATION * Math.PI) / 180) * Math.SQRT1_2,
	Math.sin((ELEVATION * Math.PI) / 180),
	Math.cos((ELEVATION * Math.PI) / 180) * Math.SQRT1_2,
];

// Shading per face, as a fraction of full brightness.
const SHADE = { top: 1, left: 0.8, right: 0.62 };

const imageCache = new Map(); // src -> Promise<HTMLImageElement|null>

function loadImage(src) {
	if (!imageCache.has(src)) {
		imageCache.set(
			src,
			new Promise((resolve) => {
				const img = new Image();
				img.onload = () => resolve(img);
				img.onerror = () => resolve(null);
				img.src = src;
			}),
		);
	}
	return imageCache.get(src);
}

// A texture darkened to `shade`, keeping its transparency.
const shadedCache = new Map(); // `${src}|${shade}` -> canvas
function shaded(src, img, shade) {
	const key = `${src}|${shade}`;
	if (!shadedCache.has(key)) {
		const c = document.createElement("canvas");
		c.width = img.naturalWidth;
		c.height = img.naturalHeight;
		const g = c.getContext("2d");
		g.drawImage(img, 0, 0);
		// Leaves are drawn solid, like the game's Fast graphics: their gaps
		// filled with a darker shade of the leaf colour. See-through leaves
		// with nothing behind them look washed out.
		if (/leaves/.test(src)) {
			const { data } = g.getImageData(0, 0, c.width, c.height);
			let r = 0, gr = 0, b = 0, n = 0;
			for (let i = 0; i < data.length; i += 4) {
				if (data[i + 3] < 128) continue;
				r += data[i]; gr += data[i + 1]; b += data[i + 2]; n++;
			}
			if (n) {
				g.globalCompositeOperation = "destination-over";
				g.fillStyle = `rgb(${(r / n) * 0.55}, ${(gr / n) * 0.55}, ${(b / n) * 0.55})`;
				g.fillRect(0, 0, c.width, c.height);
				g.globalCompositeOperation = "source-over";
			}
		}
		if (shade < 1) {
			g.globalCompositeOperation = "source-atop";
			g.fillStyle = `rgba(0, 0, 0, ${1 - shade})`;
			g.fillRect(0, 0, c.width, c.height);
		}
		shadedCache.set(key, c);
	}
	return shadedCache.get(key);
}

// Quarter turns of a point (x, z) in a sx-by-sz footprint.
function turn(x, z, sx, sz, rotation) {
	switch (rotation & 3) {
		case 1:
			return [sz - z, x];
		case 2:
			return [sx - x, sz - z];
		case 3:
			return [z, sx - x];
		default:
			return [x, z];
	}
}

// Cull sides 0-5 (down, up, north, south, west, east) as offsets.
const SIDES = [
	[0, -1, 0],
	[0, 1, 0],
	[0, 0, -1],
	[0, 0, 1],
	[-1, 0, 0],
	[1, 0, 0],
];

// A palette entry's quads (corners in 16ths of a block) turned for this view, in its cell: those facing
// the viewer, with their shade and cull offset. Cached per entry.
function turnQuads(entry, rotation, view = VIEW) {
	const out = [];
	for (const q of entry.quads) {
		const pts = [];
		for (let k = 0; k < 3; k++) {
			const [x, y, z] = [q[2 + k * 3] / 16, q[3 + k * 3] / 16, q[4 + k * 3] / 16];
			const [tx, tz] = turn(x, z, 1, 1, rotation);
			pts.push([tx, y, tz]);
		}
		const u = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
		const v = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
		// Normal: v x u.
		const n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
		const length = Math.hypot(n[0], n[1], n[2]);
		if (!length || (n[0] * view[0] + n[1] * view[1] + n[2] * view[2]) / length < 1e-4) continue;
		const [nx, ny, nz] = [n[0] / length, n[1] / length, n[2] / length];
		const shade = ny * ny * (ny > 0 ? SHADE.top : 0.5) + nx * nx * SHADE.right + nz * nz * SHADE.left;
		let cull = null;
		if (q[1] >= 0) {
			const [dx, dy, dz] = SIDES[q[1]];
			const [tx, tz] = turn(dx, dz, 0, 0, rotation);
			cull = [tx, dy, tz];
		}
		const mid = (pts[1][0] + pts[2][0] + pts[1][1] + pts[2][1] + pts[1][2] + pts[2][2]) / 2;
		const midY = (pts[1][1] + pts[2][1]) / 2;
		out.push({ texture: q[0], pts, uv: q.slice(11, 17), shade, cull, mid, midY });
	}
	return out;
}

// -> every face to draw, in world units after rotation, back to front.
function layout(data, rotation, top = false) {
	const { size_x: sx, size_z: sz, palette, blocks } = data;
	const [rsx, rsz] = rotation & 1 ? [sz, sx] : [sx, sz];
	const solid = new Set();
	// Cells of water or lava (palette `liquid`), so a fluid's faces against
	// more of the same fluid aren't drawn.
	const liquid = new Map();
	const cells = [];
	for (let i = 0; i < blocks.length; i += 4) {
		const [x, y, z, p] = [blocks[i], blocks[i + 1], blocks[i + 2], blocks[i + 3]];
		// The cell's min corner after turning (a turned cell's corners swap).
		const corners = [turn(x, z, sx, sz, rotation), turn(x + 1, z + 1, sx, sz, rotation)];
		const cx = Math.min(corners[0][0], corners[1][0]);
		const cz = Math.min(corners[0][1], corners[1][1]);
		cells.push([cx, y, cz, p]);
		if (palette[p].solid) solid.add(`${cx},${y},${cz}`);
		if (palette[p].liquid) liquid.set(`${cx},${y},${cz}`, palette[p].liquid);
	}
	const turned = palette.map((entry) => turnQuads(entry, rotation, top ? TOP_VIEW : VIEW));
	const faces = [];
	for (const [cx, cy, cz, p] of cells) {
		for (const q of turned[p]) {
			if (q.cull) {
				const next = `${cx + q.cull[0]},${cy + q.cull[1]},${cz + q.cull[2]}`;
				if (solid.has(next) || (palette[p].liquid && liquid.get(next) === palette[p].liquid)) continue;
			}
			// Back to front: by cell, then by the face's middle within it.
			// From above, back to front is bottom to top.
			faces.push({ q, at: [cx, cy, cz], order: top ? cy + q.midY : (cx + cy + cz) * 10 + q.mid });
		}
	}
	faces.sort((a, b) => a.order - b.order);
	return { faces, width: rsx, depth: rsz };
}

// Renders `data` into `canvas`, fitting it in maxWidth x maxHeight CSS
// pixels, at most maxScale pixels a block unit. Resolves once drawn.
//
// view "top": straight down instead, north up, a block a square - laid out
// like the planner's grid. Height can't be seen from above, so lower faces
// are drawn darker (the ground darkest, the roof's peak at full light).
export async function renderIso(data, canvas, { rotation = 0, maxWidth = 480, maxHeight = 400, maxScale = Infinity, view = "corner" } = {}) {
	const top = view === "top";
	const { faces, width, depth } = layout(data, rotation, top);
	const height = data.size_y;
	// Screen extent in block units.
	const spanX = top ? width : (width + depth) * ACROSS;
	const spanY = top ? depth : (width + depth) * DEPTH + height * UP;
	const ratio = window.devicePixelRatio || 1;
	const scale = Math.max(1, Math.min(maxWidth / spanX, maxHeight / spanY, maxScale)) * ratio;
	canvas.width = Math.ceil(spanX * scale);
	canvas.height = Math.ceil(spanY * scale);
	canvas.style.width = `${canvas.width / ratio}px`;
	canvas.style.height = `${canvas.height / ratio}px`;

	const images = await Promise.all(data.textures.map((src) => loadImage(src)));

	const g = canvas.getContext("2d");
	g.imageSmoothingEnabled = false;
	g.clearRect(0, 0, canvas.width, canvas.height);
	const originX = top ? 0 : depth * ACROSS * scale;
	const originY = top ? 0 : height * UP * scale;
	const sxOf = top ? (x) => x * scale : (x, y, z) => originX + (x - z) * ACROSS * scale;
	const syOf = top ? (x, y, z) => z * scale : (x, y, z) => originY + ((x + z) * DEPTH - y * UP) * scale;
	// From above: the lowest face drawn at 55% light, the highest at full.
	let low = Infinity;
	let high = -Infinity;
	if (top) {
		for (const { q, at } of faces) {
			low = Math.min(low, at[1] + q.midY);
			high = Math.max(high, at[1] + q.midY);
		}
	}
	const depthLight = (y) => (top && high > low ? 0.55 + (0.45 * (y - low)) / (high - low) : 1);

	for (const { q, at } of faces) {
		const img = images[q.texture];
		if (!img) continue;
		const src = data.textures[q.texture];
		const tex = shaded(src, img, Math.round(q.shade * depthLight(at[1] + q.midY) * 50) / 50);
		const k = tex.width / 16;
		const [u0, v0, u1, v1, u2, v2] = q.uv.map((v) => v * k);
		const s = q.pts.map(([x, y, z]) => [sxOf(at[0] + x, at[1] + y, at[2] + z), syOf(at[0] + x, at[1] + y, at[2] + z)]);
		// The affine map taking texture (u, v) to the screen, from the three
		// corners.
		const [du1, dv1, du2, dv2] = [u1 - u0, v1 - v0, u2 - u0, v2 - v0];
		const det = du1 * dv2 - du2 * dv1;
		if (Math.abs(det) < 1e-9) continue;
		const [ex1, ey1, ex2, ey2] = [s[1][0] - s[0][0], s[1][1] - s[0][1], s[2][0] - s[0][0], s[2][1] - s[0][1]];
		const a = (ex1 * dv2 - ex2 * dv1) / det;
		const b = (ey1 * dv2 - ey2 * dv1) / det;
		const c = (ex2 * du1 - ex1 * du2) / det;
		const d = (ey2 * du1 - ey1 * du2) / det;
		g.setTransform(a, b, c, d, s[0][0] - a * u0 - c * v0, s[0][1] - b * u0 - d * v0);
		const [umin, umax] = [Math.min(u0, u1, u2, u1 + u2 - u0), Math.max(u0, u1, u2, u1 + u2 - u0)];
		const [vmin, vmax] = [Math.min(v0, v1, v2, v1 + v2 - v0), Math.max(v0, v1, v2, v1 + v2 - v0)];
		const [w, h] = [Math.max(umax - umin, 0.01), Math.max(vmax - vmin, 0.01)];
		// A hair of overlap hides the seams between neighbouring faces.
		const pad = 0.12 * k;
		g.drawImage(tex, umin, vmin, w, h, umin - pad, vmin - pad, w + pad * 2, h + pad * 2);
	}
	g.setTransform(1, 0, 0, 1, 0, 0);
}
