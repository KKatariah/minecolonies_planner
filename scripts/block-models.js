// A block's real model, as the game builds it: blockstate -> the models
// that apply to these properties (variants or multipart) -> their elements,
// each a box (maybe tilted) with a texture per face. Baked into flat quads
// in the block's 0-1 cell, turned by the blockstate's x/y rotation.
//
// Domum Ornamentum blocks are "materially textured": their models are drawn
// with placeholder textures (block/oak_planks, block/clay, ...), and a
// placed block's textureData says which block's texture replaces each one -
// on a face pointing up or down that block's top, else its side (as DO's
// MateriallyTexturedBakedModel does, per face direction).
//
// A quad is three corners - top-left, top-right, bottom-left of its texture
// as the game draws it - and the texture coordinates (0-16) at each:
//   { texture: "<namespace>:block/<path>", tint, points: [p0, p1, p2],
//     uv: [[u, v] x3] }
// Its normal is (p2 - p0) x (p1 - p0), pointing out of the face.

const fs = require("fs");
const path = require("path");
const { assetsRoot, resolveBlockTexture, loadModel, resolveRef, readJson, splitId, tintFor } = require("./block-textures.js");

// The models a blockstate applies for these properties: [{ model, x, y }].
function stateModels(blockId, props = {}) {
	const [ns, name] = splitId(blockId);
	const state = readJson(path.join(assetsRoot(), ns, "blockstates", `${name}.json`));
	if (!state) return [];
	const value = (k) => String(props[k] ?? "");
	const pick = (apply) => (Array.isArray(apply) ? apply[0] : apply);
	if (state.variants) {
		const keys = Object.keys(state.variants);
		const match = keys.find((key) =>
			key === "" || key === "normal"
				? true
				: key.split(",").every((pair) => {
						const [k, v] = pair.split("=");
						return value(k) === v;
					}),
		);
		return match === undefined ? [pick(state.variants[keys[0]])] : [pick(state.variants[match])];
	}
	if (state.multipart) {
		const holds = (when) => {
			if (!when) return true;
			if (when.OR) return when.OR.some(holds);
			if (when.AND) return when.AND.every(holds);
			return Object.entries(when).every(([k, v]) => String(v).split("|").includes(value(k)));
		};
		return state.multipart.filter((part) => holds(part.when)).map((part) => pick(part.apply));
	}
	return [];
}

// ---------- geometry ----------

// Corners of each face in the element's box: top-left, top-right,
// bottom-left of the texture, as the game maps it (default UVs below).
const FACE_CORNERS = {
	down: ([x0, y0, z0], [x1, , z1]) => [[x0, y0, z1], [x1, y0, z1], [x0, y0, z0]],
	up: ([x0, , z0], [x1, y1, z1]) => [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1]],
	north: ([x0, y0, z0], [x1, y1]) => [[x1, y1, z0], [x0, y1, z0], [x1, y0, z0]],
	south: ([x0, y0], [x1, y1, z1]) => [[x0, y1, z1], [x1, y1, z1], [x0, y0, z1]],
	west: ([x0, y0, z0], [, y1, z1]) => [[x0, y1, z0], [x0, y1, z1], [x0, y0, z0]],
	east: ([, y0, z0], [x1, y1, z1]) => [[x1, y1, z1], [x1, y1, z0], [x1, y0, z1]],
};

// The texture area a face shows when its model doesn't say.
function defaultUv(dir, [x0, y0, z0], [x1, y1, z1]) {
	switch (dir) {
		case "down":
			return [x0, 16 - z1, x1, 16 - z0];
		case "up":
			return [x0, z0, x1, z1];
		case "north":
			return [16 - x1, 16 - y1, 16 - x0, 16 - y0];
		case "south":
			return [x0, 16 - y1, x1, 16 - y0];
		case "west":
			return [z0, 16 - y1, z1, 16 - y0];
		default:
			return [16 - z1, 16 - y1, 16 - z0, 16 - y0];
	}
}

// Rotates p by `angle` degrees about `axis` through `origin` (right-handed,
// as the game's element rotation), optionally rescaled so a 22.5/45 degree
// element still spans the block.
function rotateElementPoint(p, { axis, angle, origin = [8, 8, 8], rescale }) {
	if (!angle) return p;
	const r = (angle * Math.PI) / 180;
	const [c, s] = [Math.cos(r), Math.sin(r)];
	let [x, y, z] = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
	const k = rescale ? 1 / Math.cos(r) : 1;
	if (axis === "x") [y, z] = [(y * c - z * s) * k, (y * s + z * c) * k];
	else if (axis === "y") [x, z] = [(x * c + z * s) * k, (-x * s + z * c) * k];
	else [x, y] = [(x * c - y * s) * k, (x * s + y * c) * k];
	return [x + origin[0], y + origin[1], z + origin[2]];
}

// The blockstate's whole-model turn: x first, then y, both clockwise
// looking down the axis (up -> north for x=90, east -> south for y=90).
function rotateState(p, x, y) {
	let [px, py, pz] = p;
	for (let i = 0; i < ((x / 90) & 3); i++) [py, pz] = [pz, 16 - py];
	for (let i = 0; i < ((y / 90) & 3); i++) [px, pz] = [16 - pz, px];
	return [px, py, pz];
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalOf = ([p0, p1, p2]) => cross(sub(p2, p0), sub(p1, p0));

// ---------- textures ----------

const withNamespace = (id) => (id.includes(":") ? id : `minecraft:${id}`);

// The texture a Domum Ornamentum material shows on a face pointing `up`
// (or down) or sideways.
const materialCache = new Map();
function materialTexture(blockId, upward) {
	const key = `${blockId}|${upward}`;
	if (!materialCache.has(key)) {
		const found = resolveBlockTexture(blockId, { face: upward ? "top" : "side" });
		// "top" may give an item icon for props; the side is a block texture.
		const texture = found && found.textureId.includes(":item/") ? resolveBlockTexture(blockId, { face: "side" }) : found;
		materialCache.set(key, texture ? withNamespace(texture.textureId) : null);
	}
	return materialCache.get(key);
}

// A model's elements with the textures they resolve against; a composite
// model's come from each of its parts.
function modelElements(model) {
	if (!model.children) return (model.elements || []).map((element) => ({ textures: model.textures, element }));
	const out = [];
	for (const child of Object.values(model.children || {})) {
		const base = child.parent ? loadModel(child.parent) : null;
		const textures = { ...model.textures, ...(base?.textures || {}), ...(child.textures || {}) };
		for (const element of child.elements || base?.elements || []) out.push({ textures, element });
	}
	return out;
}

const textureExists = (id) => {
	const [ns, p] = splitId(id);
	return fs.existsSync(path.join(assetsRoot(), ns, "textures", `${p}.png`));
};

// One model's quads, turned x then y degrees (a blockstate's rotation).
// With textureData, Domum Ornamentum's placeholder textures are swapped;
// blockId says whose tint a tinted face takes.
function bakeModel(modelId, rx = 0, ry = 0, { textureData = null, blockId = "" } = {}) {
	const quads = [];
	const model = loadModel(modelId);
	if (!model) return quads;
	for (const { textures, element } of modelElements(model)) {
		const { from, to } = element;
		for (const [dir, face] of Object.entries(element.faces || {})) {
			if (!FACE_CORNERS[dir]) continue;
			let texture = resolveRef(textures, face.texture);
			if (!texture || texture.startsWith("#")) continue;
			texture = withNamespace(texture);
			const corners = FACE_CORNERS[dir](from, to).map((p) =>
				rotateState(element.rotation ? rotateElementPoint(p, element.rotation) : p, rx, ry),
			);
			const normal = normalOf(corners);
			if (normal.every((v) => Math.abs(v) < 1e-9)) continue;
			if (textureData && textureData[texture]) {
				const length = Math.hypot(...normal);
				const replaced = materialTexture(textureData[texture], Math.abs(normal[1]) / length > 0.7);
				if (replaced) texture = replaced;
			}
			if (!textureExists(texture)) continue;
			// Texture corners top-left, top-right, bottom-right, bottom-left;
			// a face's rotation turns the texture clockwise on it.
			const [u0, v0, u1, v1] = face.uv || defaultUv(dir, from, to);
			const texCorners = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
			const k = ((face.rotation || 0) / 90) & 3;
			const uvAt = (i) => texCorners[(i - k + 4) & 3];
			quads.push({
				texture,
				tint: face.tintindex !== undefined ? tintFor(blockId, texture) : null,
				points: corners.map((p) => p.map((v) => v / 16)),
				uv: [uvAt(0), uvAt(1), uvAt(3)],
			});
		}
	}
	return quads;
}

// -> quads (see top). Blocks the game draws in code (chests, beds, signs,
// water...) come from drawn-models.js; [] when there's nothing to draw.
function bakeBlock(blockId, props = {}, textureData = null) {
	const quads = [];
	for (const applied of stateModels(blockId, props)) {
		if (!applied?.model) continue;
		quads.push(...bakeModel(applied.model, applied.x || 0, applied.y || 0, { textureData, blockId }));
	}
	// Some blocks' models are only part of them (a bell's frame, not the
	// bell): the code-drawn rest is added.
	return [...quads, ...require("./drawn-models.js").drawnQuads(blockId, props, quads.length > 0)];
}

// Does the model fill its whole cell, every side covered edge to edge by
// untilted faces? (It hides its neighbours' faces against it.)
function coversCell(quads) {
	const sides = new Map(); // "axis,side" -> 16x16 coverage
	for (const { points } of quads) {
		const [p0, p1, p2] = points;
		const p3 = [p1[0] + p2[0] - p0[0], p1[1] + p2[1] - p0[1], p1[2] + p2[2] - p0[2]];
		const all = [p0, p1, p2, p3];
		for (let axis = 0; axis < 3; axis++) {
			for (const side of [0, 1]) {
				if (!all.every((p) => Math.abs(p[axis] - side) < 1e-6)) continue;
				const [a, b] = [0, 1, 2].filter((i) => i !== axis);
				const key = `${axis},${side}`;
				if (!sides.has(key)) sides.set(key, new Uint8Array(256));
				const grid = sides.get(key);
				const lo = (i) => Math.round(Math.min(...all.map((p) => p[i])) * 16);
				const hi = (i) => Math.round(Math.max(...all.map((p) => p[i])) * 16);
				for (let i = lo(a); i < hi(a); i++) for (let j = lo(b); j < hi(b); j++) grid[i * 16 + j] = 1;
			}
		}
	}
	if (sides.size < 6) return false;
	return [...sides.values()].every((grid) => grid.every(Boolean));
}

// Quads for plain boxes ([x0, y0, z0, x1, y1, z1] in 0-1), with `top` on
// faces pointing up or down and `side` on the rest: the stand-in for
// blocks with no model.
function boxQuads(boxes, top, side) {
	const quads = [];
	for (const box of boxes) {
		const from = box.slice(0, 3).map((v) => v * 16);
		const to = box.slice(3).map((v) => v * 16);
		for (const dir of Object.keys(FACE_CORNERS)) {
			const corners = FACE_CORNERS[dir](from, to);
			if (normalOf(corners).every((v) => Math.abs(v) < 1e-9)) continue;
			const [u0, v0, u1, v1] = defaultUv(dir, from, to);
			quads.push({
				texture: dir === "up" || dir === "down" ? top : side,
				tint: null,
				points: corners.map((p) => p.map((v) => v / 16)),
				uv: [[u0, v0], [u1, v0], [u0, v1]],
			});
		}
	}
	return quads;
}

module.exports = { bakeBlock, bakeModel, boxQuads, coversCell, normalOf, FACE_CORNERS, rotateState, rotateElementPoint, textureExists };
