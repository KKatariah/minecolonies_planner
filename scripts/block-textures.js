// Reading block textures out of extracted game resources (see
// extract_jars.py): blockstate -> model (following parents) -> the texture
// on a given face, copied into images/materials/ as a first-frame, tinted
// PNG. Used by resolve_material_icons.js (top faces) and
// generate_iso_renders.js (side faces).

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const REPO_ROOT = path.join(__dirname, "..");

// MINECOLONIES_ASSETS: the folder extract_jars.py wrote textures to.
function assetsRoot() {
	const root = process.env.MINECOLONIES_ASSETS;
	if (!root || !fs.existsSync(root)) {
		console.error(
			"Set MINECOLONIES_ASSETS to a folder of extracted textures, made with\n" +
				"  python3 scripts/extract_jars.py assets <out-dir> <mods>/*.jar <minecraft client>.jar",
		);
		process.exit(1);
	}
	return root;
}

// ---------- PNG ----------
// Just enough of PNG to cut a frame and tint: non-interlaced, any color
// type, decoded to 8-bit RGBA.

function readPng(buf) {
	if (buf.readUInt32BE(0) !== 0x89504e47) return null;
	let pos = 8;
	let header = null;
	let palette = null;
	let alpha = null;
	const data = [];
	while (pos < buf.length) {
		const length = buf.readUInt32BE(pos);
		const type = buf.toString("latin1", pos + 4, pos + 8);
		const body = buf.subarray(pos + 8, pos + 8 + length);
		if (type === "IHDR") {
			header = {
				width: body.readUInt32BE(0),
				height: body.readUInt32BE(4),
				depth: body[8],
				colorType: body[9],
				interlace: body[12],
			};
		} else if (type === "PLTE") palette = body;
		else if (type === "tRNS") alpha = body;
		else if (type === "IDAT") data.push(body);
		pos += 12 + length;
	}
	if (!header || header.interlace) return null;
	const { width, height, depth, colorType } = header;
	const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
	const bitsPerPixel = channels * depth;
	const stride = Math.ceil((width * bitsPerPixel) / 8);
	const bpp = Math.max(1, bitsPerPixel >> 3);
	const raw = zlib.inflateSync(Buffer.concat(data));
	const rows = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
		const out = rows.subarray(y * stride, (y + 1) * stride);
		const prev = y ? rows.subarray((y - 1) * stride, y * stride) : null;
		for (let x = 0; x < stride; x++) {
			const a = x >= bpp ? out[x - bpp] : 0;
			const b = prev ? prev[x] : 0;
			const c = prev && x >= bpp ? prev[x - bpp] : 0;
			let v = line[x];
			if (filter === 1) v += a;
			else if (filter === 2) v += b;
			else if (filter === 3) v += (a + b) >> 1;
			else if (filter === 4) {
				const p = a + b - c;
				const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
				v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
			}
			out[x] = v & 0xff;
		}
	}
	const rgba = Buffer.alloc(width * height * 4);
	const sample = (row, i) => {
		// The i-th sample of a row, scaled to 8 bits.
		if (depth === 8) return row[i];
		if (depth === 16) return row[i * 2];
		const perByte = 8 / depth;
		const shift = 8 - depth * ((i % perByte) + 1);
		return (row[Math.floor(i / perByte)] >> shift) & ((1 << depth) - 1);
	};
	for (let y = 0; y < height; y++) {
		const row = rows.subarray(y * stride, (y + 1) * stride);
		for (let x = 0; x < width; x++) {
			const o = (y * width + x) * 4;
			const s = (k) => sample(row, x * channels + k);
			const scale = (v) => (depth < 8 ? Math.round((v * 255) / ((1 << depth) - 1)) : v);
			if (colorType === 3) {
				const i = s(0);
				rgba[o] = palette[i * 3];
				rgba[o + 1] = palette[i * 3 + 1];
				rgba[o + 2] = palette[i * 3 + 2];
				rgba[o + 3] = alpha && i < alpha.length ? alpha[i] : 255;
			} else if (colorType === 0 || colorType === 4) {
				const g = scale(s(0));
				rgba[o] = rgba[o + 1] = rgba[o + 2] = g;
				rgba[o + 3] = colorType === 4 ? s(1) : 255;
			} else {
				rgba[o] = s(0);
				rgba[o + 1] = s(1);
				rgba[o + 2] = s(2);
				rgba[o + 3] = colorType === 6 ? s(3) : 255;
			}
		}
	}
	return { width, height, rgba };
}

function chunk(type, body) {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(body.length, 0);
	head.write(type, 4, "latin1");
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), body])), 0);
	return Buffer.concat([head, body, crc]);
}

function writePng({ width, height, rgba }) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8; // bit depth
	header[9] = 6; // RGBA
	const raw = Buffer.alloc((width * 4 + 1) * height);
	for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", header),
		chunk("IDAT", zlib.deflateSync(raw)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

// ---------- resource lookup ----------

const splitId = (id, defaultNs = "minecraft") => {
	const [ns, p] = id.includes(":") ? id.split(":") : [defaultNs, id];
	return [ns, p];
};

function readJson(file) {
	try {
		return JSON.parse(fs.readFileSync(file, "utf8"));
	} catch {
		return null;
	}
}

// A model with its parents' textures and elements merged in (child wins).
function loadModel(id, depth = 0) {
	if (depth > 20) return null;
	const [ns, p] = splitId(id);
	if (p.startsWith("builtin/")) return { textures: {}, elements: null, parents: [p] };
	const json = readJson(path.join(assetsRoot(), ns, "models", `${p}.json`));
	if (!json) return null;
	const parent = json.parent ? loadModel(json.parent, depth + 1) : null;
	return {
		textures: { ...(parent?.textures || {}), ...(json.textures || {}) },
		elements: json.elements || parent?.elements || null,
		// Parts of a composite model (NeoForge's "composite" loader), each a model.
		children: json.children || parent?.children || null,
		parents: [p, ...(parent?.parents || [])],
	};
}

function blockModelId(ns, name) {
	const state = readJson(path.join(assetsRoot(), ns, "blockstates", `${name}.json`));
	if (!state) return null;
	const pick = (apply) => (Array.isArray(apply) ? apply[0] : apply)?.model;
	if (state.variants) {
		const keys = Object.keys(state.variants);
		// The plainest variant: no properties, else the first listed.
		const key = keys.find((k) => k === "") ?? keys[0];
		return pick(state.variants[key]);
	}
	if (state.multipart) {
		const base = state.multipart.find((part) => !part.when) || state.multipart[0];
		return pick(base?.apply);
	}
	return null;
}

// Which texture shows from above, best first.
const TOP_KEYS = ["top", "up", "end", "all", "texture", "cross", "plant", "pattern", "wool", "side", "front", "particle"];

function resolveRef(textures, value, depth = 0) {
	if (!value || depth > 10) return null;
	return value.startsWith("#") ? resolveRef(textures, textures[value.slice(1)], depth + 1) : value;
}

// Is texture key `key` drawn on a tinted face? (leaves, grass tops, vines.)
function isTinted(model, key) {
	for (const element of model.elements || []) {
		for (const face of Object.values(element.faces || {})) {
			if (face.tintindex === undefined) continue;
			if (resolveRef(model.textures, face.texture) === resolveRef(model.textures, `#${key}`)) return true;
		}
	}
	return false;
}

// Plains-biome colors, what the existing icons were tinted with.
const FIXED_TINTS = {
	"minecraft:spruce_leaves": [0x61, 0x99, 0x61],
	"minecraft:birch_leaves": [0x80, 0xa7, 0x55],
	"minecraft:mangrove_leaves": [0x92, 0xc6, 0x48],
	"minecraft:lily_pad": [0x20, 0x80, 0x30],
};
const FOLIAGE = [0x77, 0xab, 0x2f];
const GRASS = [0x91, 0xbd, 0x59];

function tintFor(blockId, textureId) {
	if (FIXED_TINTS[blockId]) return FIXED_TINTS[blockId];
	return /leaves|vine/.test(textureId) ? FOLIAGE : GRASS;
}

// Which texture shows on a block's sides, best first.
const SIDE_KEYS = ["side", "all", "texture", "front", "north", "south", "east", "west", "wool", "pattern", "cross", "plant", "end", "top", "particle"];

// -> { textureId, tint } or null. face: "top" (the view from above, for the
// top-down renders and cost list) or "side" (isometric views). For the top,
// doors, lanterns and other props use their item icon, which reads better
// from above; sides always use the block's own model.
function resolveBlockTexture(blockId, { face = "top" } = {}) {
	const [ns, name] = splitId(blockId);
	const modelId = blockModelId(ns, name);
	const model = modelId ? loadModel(modelId) : null;
	const itemPng = path.join(assetsRoot(), ns, "textures/item", `${name}.png`);
	if (model) {
		const fullBlock = model.parents.some((p) => /(^|\/)(cube|cube_all|cube_column|cube_bottom_top|leaves|stairs|slab|orientable)/.test(p));
		if (face === "top" && !fullBlock && fs.existsSync(itemPng)) return { textureId: `${ns}:item/${name}`, tint: null };
		for (const key of face === "top" ? TOP_KEYS : SIDE_KEYS) {
			const textureId = resolveRef(model.textures, `#${key}`);
			if (!textureId) continue;
			return { textureId, tint: isTinted(model, key) ? tintFor(blockId, textureId) : null };
		}
		const any = Object.keys(model.textures).map((k) => resolveRef(model.textures, `#${k}`)).find(Boolean);
		if (any) return { textureId: any, tint: null };
	}
	if (fs.existsSync(path.join(assetsRoot(), ns, "textures/block", `${name}.png`))) return { textureId: `${ns}:block/${name}`, tint: null };
	if (fs.existsSync(itemPng)) return { textureId: `${ns}:item/${name}`, tint: null };
	return null;
}

// Mean saturation of the visible pixels under 0.1.
function isGrey(rgba) {
	let total = 0;
	let count = 0;
	for (let i = 0; i < rgba.length; i += 4) {
		if (rgba[i + 3] < 128) continue;
		const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
		const min = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
		total += max ? (max - min) / max : 0;
		count++;
	}
	return count > 0 && total / count < 0.1;
}

// Copies one texture into images/materials, first frame only, tinted.
// -> the repo-relative path, or null if the PNG is missing or unreadable.
// tint: [r, g, b] to multiply in - only if the texture is grey (made to be
// tinted), unless forceTint (a banner's dye). Entity textures can be wider
// than tall (64x32 signs) and are kept whole; texture coordinates are 16ths
// of the width.
function exportTexture({ textureId, tint, forceTint = false }) {
	const [ns, p] = splitId(textureId);
	const source = path.join(assetsRoot(), ns, "textures", `${p}.png`);
	if (!fs.existsSync(source)) return null;
	const image = readPng(fs.readFileSync(source));
	if (!image) return null;
	// Animated textures are a vertical strip of square frames: the first.
	const width = image.width;
	const height = Math.min(image.height, image.width);
	const frame = { width, height, rgba: Buffer.from(image.rgba.subarray(0, width * height * 4)) };
	// Whether a block is tinted is up to game code, not its model - cherry
	// leaves share the tinted leaves model but aren't. Textures made to be
	// tinted are grey, so only grey ones are.
	const tinted = tint && (forceTint || isGrey(frame.rgba));
	if (tinted) {
		for (let i = 0; i < frame.rgba.length; i += 4) {
			for (let c = 0; c < 3; c++) frame.rgba[i + c] = Math.round((frame.rgba[i + c] * tint[c]) / 255);
		}
	}
	const suffix = !tinted ? "" : forceTint ? `_${tint.map((c) => c.toString(16).padStart(2, "0")).join("")}` : "_tinted";
	const rel = `images/materials/${ns}_${p.replace(/\//g, "_")}${suffix}.png`;
	const target = path.join(REPO_ROOT, rel);
	if (!fs.existsSync(target)) fs.writeFileSync(target, writePng(frame));
	return rel;
}

module.exports = { assetsRoot, resolveBlockTexture, exportTexture, readPng, writePng, loadModel, resolveRef, readJson, splitId, tintFor };
