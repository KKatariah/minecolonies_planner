// Blocks and entities the game draws in code rather than from a block
// model - chests, beds, signs, banners, skulls, decorated pots, the bell in
// a bell's frame, water and lava, MineColonies' scarecrow, item frames and
// paintings - rebuilt as boxes from their entity textures, in the same quad
// form as block-models.js (see there).
//
// Boxes are given in pixels (16 to a block), each face with the area of the
// texture it shows, [u0, v0, u1, v1] in the texture's own pixels, as the
// face is seen from outside: (u0, v0) its top-left corner, as FACE_CORNERS
// orders them. A face whose texture runs another way gives its three corners'
// texture points instead: { uv: [topLeft, topRight, bottomLeft] }. The
// areas follow each model's box unwrap in the game's renderer.

const fs = require("fs");
const path = require("path");
const { FACE_CORNERS, rotateState, rotateElementPoint, textureExists } = require("./block-models.js");
const { assetsRoot, readPng, resolveBlockTexture } = require("./block-textures.js");

// A box's quads. texture: its id; width: the texture's width in pixels.
function box(texture, width, from, to, faces, { tint = null, forceTint = false } = {}) {
	const quads = [];
	const k = 16 / width;
	for (const [dir, area] of Object.entries(faces)) {
		if (!area) continue;
		const corners = FACE_CORNERS[dir](from, to);
		let uv;
		if (area.uv) uv = area.uv.map(([u, v]) => [u * k, v * k]);
		else {
			const [u0, v0, u1, v1] = area;
			uv = [[u0 * k, v0 * k], [u1 * k, v0 * k], [u0 * k, v1 * k]];
		}
		quads.push({ texture, tint, forceTint, points: corners, uv });
	}
	return quads;
}

// The same area on every side face.
const sides = (area) => ({ north: area, south: area, west: area, east: area });

const turnState = (quads, x, y) => quads.map((q) => ({ ...q, points: q.points.map((p) => rotateState(p, x, y)) }));
// Turned `degrees` about the block's vertical middle line (positive turns
// south toward east).
const turnY = (quads, degrees) =>
	quads.map((q) => ({ ...q, points: q.points.map((p) => rotateElementPoint(p, { axis: "y", angle: degrees, origin: [8, 8, 8] })) }));
// Pixels -> block units.
const inBlockUnits = (quads) => quads.map((q) => ({ ...q, points: q.points.map((p) => p.map((v) => v / 16)) }));

// Models built facing south (their front at +z), turned to `facing`.
const FROM_SOUTH = { south: 0, west: 90, north: 180, east: 270 };
const facingSouth = (quads, facing) => turnState(quads, 0, FROM_SOUTH[facing] ?? 0);
// Standing signs, banners and skulls: `rotation` 0-15, sixteenths of a turn
// from facing south toward west.
const rotated = (quads, rotation) => turnY(quads, -(Number(rotation) || 0) * 22.5);

// ---------- chests ----------

// ChestRenderer: base, lid and latch, for a chest facing south. A double
// chest's halves are a pixel wider, toward the other half (a "left" half's
// partner is to its west when facing south). The chest texture is drawn
// upside down: its v runs up the sides.
const CHEST_TEXTURE = { "minecraft:chest": "normal", "minecraft:trapped_chest": "trapped", "minecraft:ender_chest": "ender" };
const CHEST_BOXES = {
	single: [[0, 19, [1, 0, 1], [14, 10, 14]], [0, 0, [1, 9, 1], [14, 5, 14]], [0, 0, [7, 7, 15], [2, 4, 1]]],
	left: [[0, 19, [0, 0, 1], [15, 10, 14]], [0, 0, [0, 9, 1], [15, 5, 14]], [0, 0, [0, 7, 15], [1, 4, 1]]],
	right: [[0, 19, [1, 0, 1], [15, 10, 14]], [0, 0, [1, 9, 1], [15, 5, 14]], [0, 0, [15, 7, 15], [1, 4, 1]]],
};

function chest(blockId, props) {
	const kind = CHEST_TEXTURE[blockId];
	const half = kind !== "ender" && (props.type === "left" || props.type === "right") ? props.type : "single";
	const texture = `minecraft:entity/chest/${kind}${half === "single" ? "" : `_${half}`}`;
	const quads = [];
	for (const [u, v, [x0, y0, z0], [w, h, d]] of CHEST_BOXES[half]) {
		const [x1, y1, z1] = [x0 + w, y0 + h, z0 + d];
		// The game's box unwrap: per face its corners top-left, top-right,
		// bottom-left of the texture area, and that area in texture pixels.
		const faces = [
			[[[x0, y0, z1], [x1, y0, z1], [x0, y0, z0]], [u + d, v, u + d + w, v + d]], // down
			[[[x0, y1, z0], [x1, y1, z0], [x0, y1, z1]], [u + d + w, v + d, u + d + w + w, v]], // up
			[[[x0, y0, z1], [x0, y0, z0], [x0, y1, z1]], [u, v + d, u + d, v + d + h]], // west
			[[[x0, y0, z0], [x1, y0, z0], [x0, y1, z0]], [u + d, v + d, u + d + w, v + d + h]], // north
			[[[x1, y0, z0], [x1, y0, z1], [x1, y1, z0]], [u + d + w, v + d, u + d + w + d, v + d + h]], // east
			[[[x1, y0, z1], [x0, y0, z1], [x1, y1, z1]], [u + d + w + d, v + d, u + d + w + d + w, v + d + h]], // south
		];
		for (const [points, [ua, va, ub, vb]] of faces) {
			quads.push({ texture, tint: null, points, uv: [[ua / 4, va / 4], [ub / 4, va / 4], [ua / 4, vb / 4]] });
		}
	}
	return facingSouth(quads, props.facing);
}

// ---------- beds ----------

// BedRenderer's two halves, built with the head toward north. The mattress
// top is the 16x16 area; its sides are 6-pixel strips beside it, running
// head to foot; the pillow end is the strip above it.
function bed(blockId, props) {
	const color = blockId.match(/^minecraft:(\w+)_bed$/)[1];
	const texture = `minecraft:entity/bed/${color}`;
	const head = props.part !== "foot";
	const v = head ? 6 : 28;
	const legSides = sides([53, 3, 56, 6]);
	const quads = [
		...box(texture, 64, [0, 3, 0], [16, 9, 16], {
			up: [6, v, 22, v + 16],
			west: { uv: [[6, v], [6, v + 16], [0, v]] },
			east: { uv: [[22, v + 16], [22, v], [28, v + 16]] },
			...(head ? { north: { uv: [[22, 6], [6, 6], [22, 0]] } } : { south: [22, 22, 38, 28] }),
		}),
		...box(texture, 64, [0, 0, head ? 0 : 13], [3, 3, head ? 3 : 16], legSides),
		...box(texture, 64, [13, 0, head ? 0 : 13], [16, 3, head ? 3 : 16], legSides),
	];
	return turnState(quads, 0, { north: 0, east: 90, south: 180, west: 270 }[props.facing] ?? 0);
}

// ---------- decorated pots ----------

function decoratedPot(props) {
	const base = "minecraft:entity/decorated_pot/decorated_pot_base";
	const quads = [
		...box("minecraft:entity/decorated_pot/decorated_pot_side", 16, [1, 0, 1], [15, 16, 15], sides([1, 0, 15, 16])),
		...box(base, 32, [1, 0, 1], [15, 16, 15], { up: [0, 13, 14, 27] }),
		...box(base, 32, [5, 16, 5], [11, 17, 11], sides([8, 8, 14, 9])),
		...box(base, 32, [4, 17, 4], [12, 20, 12], { ...sides([8, 8, 16, 11]), up: [8, 0, 16, 8] }),
	];
	return facingSouth(quads, props.facing);
}

// ---------- bells ----------

// The bell itself (the block model is only its frame or bracket): body and
// lip, hung in the middle of the block.
function bell(props) {
	const texture = "minecraft:entity/bell/bell_body";
	const quads = [
		...box(texture, 32, [5, 6, 5], [11, 13, 11], {
			up: [6, 0, 12, 6],
			west: [0, 6, 6, 13],
			north: [6, 6, 12, 13],
			east: [12, 6, 18, 13],
			south: [18, 6, 24, 13],
		}),
		...box(texture, 32, [4, 4, 4], [12, 6, 12], {
			up: [8, 13, 16, 21],
			west: [0, 21, 8, 23],
			north: [8, 21, 16, 23],
			east: [16, 21, 24, 23],
			south: [24, 21, 32, 23],
		}),
	];
	return facingSouth(quads, props.facing);
}

// ---------- signs ----------

// SignRenderer draws its 24x12 board two-thirds size: 16 x 8 pixels. The
// text isn't drawn.
const SIGN_BOARD = { south: [2, 2, 26, 14], north: [28, 2, 52, 14], up: [2, 0, 26, 2], west: [0, 2, 2, 14], east: [26, 2, 28, 14] };

function sign(wood, props, wall) {
	const texture = `minecraft:entity/signs/${wood}`;
	if (!textureExists(texture)) return [];
	if (wall) return facingSouth(box(texture, 64, [0, 4.67, 0], [16, 12.67, 1.33], SIGN_BOARD), props.facing);
	return rotated(
		[...box(texture, 64, [0, 9.33, 7.33], [16, 17.33, 8.67], SIGN_BOARD), ...box(texture, 64, [7.33, 0, 7.33], [8.67, 9.33, 8.67], sides([0, 16, 2, 30]))],
		props.rotation,
	);
}

// Hanging signs: a 14x10 board on two chains, under a bracket plank when
// on a wall.
function hangingSign(wood, props, wall) {
	const texture = `minecraft:entity/signs/hanging/${wood}`;
	if (!textureExists(texture)) return [];
	const board = box(texture, 64, [1, 0, 7], [15, 10, 9], {
		south: [2, 14, 16, 24],
		north: [18, 14, 32, 24],
		up: [2, 12, 16, 14],
		west: [0, 14, 2, 24],
		east: [16, 14, 18, 24],
	});
	const top = wall ? 14 : 16;
	const chains = [3, 12].flatMap((x) => box(texture, 64, [x, 10, 7.5], [x + 1, top, 8.5], sides([0, 6, 2, 12])));
	if (!wall) return rotated([...board, ...chains], props.rotation);
	const plank = box(texture, 64, [0, 14, 6], [16, 16, 10], { up: [4, 0, 20, 4], south: [4, 4, 20, 6], north: [24, 4, 40, 6], west: [0, 4, 4, 6], east: [20, 4, 24, 6] });
	return facingSouth([...board, ...chains, ...plank], props.facing);
}

// ---------- banners ----------

// BannerRenderer, two-thirds size: a 20x40 flag under a crossbar, on a pole
// when standing. The flag's base color is the dye's; patterns aren't drawn.
const DYE = {
	white: 0xf9fffe, orange: 0xf9801d, magenta: 0xc74ebd, light_blue: 0x3ab3da, yellow: 0xfed83d, lime: 0x80c71f,
	pink: 0xf38baa, gray: 0x474f52, light_gray: 0x9d9d97, cyan: 0x169c9c, purple: 0x8932b8, blue: 0x3c44aa,
	brown: 0x835432, green: 0x5e7c16, red: 0xb02e26, black: 0x1d1d21,
};
const FLAG = { south: [1, 1, 21, 41], north: [22, 1, 42, 41], west: [0, 1, 1, 41], east: [21, 1, 22, 41], up: [1, 0, 21, 1] };
const CROSSBAR = { south: [2, 44, 22, 46], north: [24, 44, 44, 46], up: [2, 42, 22, 44], west: [0, 44, 2, 46], east: [22, 44, 24, 46] };

function banner(color, props, wall) {
	const texture = "minecraft:entity/banner_base";
	const hex = DYE[color] ?? DYE.white;
	const tint = { tint: [hex >> 16, (hex >> 8) & 255, hex & 255], forceTint: true };
	if (wall) {
		return facingSouth(
			[...box(texture, 64, [1.33, 14.67, 0], [14.67, 16, 1.33], CROSSBAR), ...box(texture, 64, [1.33, -12, 1.33], [14.67, 14.67, 2], FLAG, tint)],
			props.facing,
		);
	}
	return rotated(
		[
			...box(texture, 64, [7.33, 0, 7.33], [8.67, 28, 8.67], { ...sides([44, 2, 46, 44]), up: [46, 0, 48, 2] }),
			...box(texture, 64, [1.33, 26.67, 7.33], [14.67, 28, 8.67], CROSSBAR),
			...box(texture, 64, [1.33, 0.67, 8.67], [14.67, 26.67, 9.33], FLAG, tint),
		],
		props.rotation,
	);
}

// ---------- skulls and heads ----------

const HEAD_TEXTURE = {
	skeleton: "minecraft:entity/skeleton/skeleton",
	wither_skeleton: "minecraft:entity/skeleton/wither_skeleton",
	zombie: "minecraft:entity/zombie/zombie",
	creeper: "minecraft:entity/creeper/creeper",
	player: "minecraft:entity/player/wide/steve",
};
// An 8x8x8 head, face to the south.
const HEAD = { up: [8, 0, 16, 8], south: [8, 8, 16, 16], north: [24, 8, 32, 16], west: [0, 8, 8, 16], east: [16, 8, 24, 16] };

function head(kind, props, wall) {
	const texture = HEAD_TEXTURE[kind];
	if (!texture || !textureExists(texture)) return [];
	if (wall) return facingSouth(box(texture, 64, [4, 4, 0], [12, 12, 8], HEAD), props.facing);
	return rotated(box(texture, 64, [4, 0, 4], [12, 8, 12], HEAD), props.rotation);
}

// ---------- fluids ----------

// Water and lava: a still surface two pixels below the top (lower for
// flowing water; at the top when `covered` by more of it), and its sides. Water takes the plains' blue.
function fluid(kind, props) {
	const level = Number(props.level) || 0;
	const height = props.covered ? 16 : level === 0 || level >= 8 ? 14 : (14 * (8 - level)) / 8;
	const texture = `minecraft:block/${kind}_still`;
	// (A tint of its own, so its texture file is named for the color.)
	const options = kind === "water" ? { tint: [0x3f, 0x76, 0xe4], forceTint: true } : {};
	return box(texture, 16, [0, 0, 0], [16, height, 16], { up: [0, 0, 16, 16], ...sides([0, 16 - height, 16, 16]) }, options);
}

// ---------- MineColonies' scarecrow ----------

// The field hut block is a scarecrow the mod draws in code: a post, a
// stuffed body with its arms out, and a straw head - two blocks tall.
function scarecrow(props) {
	const texture = "minecolonies:block/blockscarecrownormal";
	if (!textureExists(texture)) return [];
	const arm = { up: [44, 16, 48, 20], north: [40, 20, 48, 24], south: [40, 20, 48, 24], west: [40, 20, 44, 24], east: [40, 20, 44, 24] };
	const quads = [
		...box(texture, 128, [7, 0, 7], [9, 14, 9], sides([0, 34, 2, 48])),
		...box(texture, 128, [4, 12, 6], [12, 24, 10], { up: [20, 16, 28, 20], south: [20, 20, 28, 32], north: [32, 20, 40, 32], west: [16, 20, 20, 32], east: [28, 20, 32, 32] }),
		...box(texture, 128, [-4, 20, 6], [4, 24, 10], arm),
		...box(texture, 128, [12, 20, 6], [20, 24, 10], arm),
		...box(texture, 128, [4, 24, 4], [12, 32, 12], HEAD),
	];
	return facingSouth(quads, props.facing);
}

// ---------- blocks ----------

// -> quads for the code-drawn parts of `blockId` (block units), or [].
// hasModel: the block's model drew something already (a bell's frame).
function drawnQuads(blockId, props = {}, hasModel = false) {
	let quads = [];
	let m;
	if (CHEST_TEXTURE[blockId]) quads = chest(blockId, props);
	else if (hasModel && blockId === "minecraft:bell") quads = bell(props);
	else if (hasModel) return [];
	else if (/^minecraft:\w+_bed$/.test(blockId)) quads = bed(blockId, props);
	else if (blockId === "minecraft:decorated_pot") quads = decoratedPot(props);
	else if ((m = blockId.match(/^minecraft:(\w+?)_(wall_)?hanging_sign$/))) quads = hangingSign(m[1], props, !!m[2]);
	else if ((m = blockId.match(/^minecraft:(\w+?)_(wall_)?sign$/))) quads = sign(m[1], props, !!m[2]);
	else if ((m = blockId.match(/^minecraft:(\w+?)_(wall_)?banner$/))) quads = banner(m[1], props, !!m[2]);
	else if ((m = blockId.match(/^minecraft:(\w+?)_(wall_)?(skull|head)$/))) quads = head(m[1], props, !!m[2]);
	else if (blockId === "minecraft:water" || blockId === "minecraft:bubble_column") quads = fluid("water", props);
	else if (blockId === "minecraft:lava") quads = fluid("lava", props);
	else if (blockId === "minecolonies:blockhutfield") quads = scarecrow(props);
	return inBlockUnits(quads.filter((q) => textureExists(q.texture)));
}

// ---------- entities ----------

const DIRECTIONS_3D = ["down", "up", "north", "south", "west", "east"];
const DIRECTIONS_2D = ["south", "west", "north", "east"];

// An item's flat picture: its icon, or a block's side.
function itemTexture(itemId) {
	const [ns, name] = itemId.split(":");
	const icon = `${ns}:item/${name}`;
	if (textureExists(icon)) return icon;
	const side = resolveBlockTexture(itemId, { face: "side" });
	return side ? (side.textureId.includes(":") ? side.textureId : `minecraft:${side.textureId}`) : null;
}

function pngSize(textureId) {
	const [ns, p] = textureId.split(":");
	const file = path.join(assetsRoot(), ns, "textures", `${p}.png`);
	if (!fs.existsSync(file)) return null;
	const image = readPng(fs.readFileSync(file));
	return image && { width: image.width, height: image.height };
}

// A blueprint entity's quads, each with the cell it's drawn in:
// -> [{ cell: [x, y, z], quads }] (quads in block units, in that cell), or
// [] for entities that aren't drawn (armor stands, mobs, items).
function entityQuads(entity) {
	const id = entity.id;
	if (id === "minecraft:item_frame" || id === "minecraft:glow_item_frame") return itemFrame(entity);
	if (id === "minecraft:painting") return painting(entity);
	return [];
}

// The frame's model faces north; the item lies flat in front of its back.
function itemFrame(entity) {
	const { bakeModel } = require("./block-models.js");
	const cell = [entity.TileX, entity.TileY, entity.TileZ];
	if (cell.some((v) => typeof v !== "number")) return [];
	const facing = DIRECTIONS_3D[entity.Facing] || "south";
	const [x, y] = { north: [0, 0], east: [0, 90], south: [0, 180], west: [0, 270], down: [90, 0], up: [270, 0] }[facing];
	const glow = entity.id === "minecraft:glow_item_frame" ? "glow_" : "";
	const quads = bakeModel(`minecraft:block/${glow}item_frame`, x, y);
	const itemId = entity.Item?.id;
	const texture = itemId && itemTexture(itemId);
	if (texture) quads.push(...inBlockUnits(turnState(box(texture, 16, [4, 4, 15], [12, 12, 15], { north: [0, 0, 16, 16] }), x, y)));
	return [{ cell, quads }];
}

// A painting's picture, cut into one quad per block it covers.
function painting(entity) {
	const variant = String(entity.variant || entity.Motive || "minecraft:kebab");
	const [ns, name] = variant.includes(":") ? variant.split(":") : ["minecraft", variant];
	const texture = `${ns}:painting/${name}`;
	const size = pngSize(texture);
	const pos = entity.Pos;
	if (!size || !Array.isArray(pos)) return [];
	const w = Math.round(size.width / 16);
	const h = Math.round(size.height / 16);
	const facing = DIRECTIONS_2D[entity.facing ?? entity.Facing] || "south";
	// Out of the wall, and to the viewer's right, per facing.
	const [normal, right] = {
		south: [[0, 0, 1], [1, 0, 0]],
		north: [[0, 0, -1], [-1, 0, 0]],
		east: [[1, 0, 0], [0, 0, -1]],
		west: [[-1, 0, 0], [0, 0, 1]],
	}[facing];
	const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
	// The entity sits half its thickness out from the wall; the picture is
	// its front.
	const front = add(pos, normal, 1 / 32);
	const out = [];
	for (let i = 0; i < w; i++) {
		for (let j = 0; j < h; j++) {
			const tl = add(add(add(front, right, i - w / 2), [0, 1, 0], h / 2 - j), [0, 0, 0]);
			const tr = add(tl, right);
			const bl = add(tl, [0, -1, 0]);
			const middle = add(add(tl, right, 0.5), [0, -1, 0], 0.5);
			const cell = add(middle, normal, -0.01).map(Math.floor);
			const local = (p) => p.map((v, k) => v - cell[k]);
			const k = 16 / w;
			out.push({
				cell,
				quads: [{ texture, tint: null, points: [local(tl), local(tr), local(bl)], uv: [[i * k, j * k], [(i + 1) * k, j * k], [i * k, (j + 1) * k]] }],
			});
		}
	}
	return out;
}

module.exports = { drawnQuads, entityQuads };
