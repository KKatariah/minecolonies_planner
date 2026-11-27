// Top-down render data (rooftop-data/*.json, made by
// scripts/generate_rooftop_renders.js). Only part of the catalog has renders,
// so every lookup can come back empty.

import { expandRooftopData } from "../lib/rooftop-data.js";
import { renderGrid } from "../lib/rooftop-render.js";
import { activeStyleFile } from "./catalog.js";
import { rotateFootprintPoint } from "./cell-geometry.js";
import { cellSize } from "./config.js";
import { emit } from "./events.js";
import { getIsoRender, isoRendersLoaded } from "./iso-renders.js";

// "<styleFile>::<shapeId>" -> data file path.
export let rooftopManifest = {};

export async function loadRooftopManifest() {
	try {
		const response = await fetch("rooftop-data/manifest.json");
		rooftopManifest = response.ok ? await response.json() : {};
	} catch {
		// No manifest (e.g. the generator hasn't been run) just means no renders.
	}
	// The top-down pictures come from the 3D renders' list too: announced
	// once both are in.
	await isoRendersLoaded;
	emit("rooftop-manifest-loaded");
}

// The data file for a shape, or null if it has no render. A shape without
// its own styleFile is a tray shape from the active style.
export function getRooftopDataPath(shape) {
	if (!shape) return null;
	const styleFile = shape.styleFile || activeStyleFile;
	return rooftopManifest[`${styleFile}::${shape.id}`] || null;
}

const rooftopDataCache = new Map(); // dataPath -> Promise<gridData>

// De-duplicated fetch of one render's data. A failed request isn't cached,
// so a brief network error doesn't leave that building flat until reload.
export function fetchRooftopData(dataPath) {
	if (!rooftopDataCache.has(dataPath)) {
		const request = fetch(dataPath)
			.then((response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status} for ${dataPath}`);
				return response.json();
			})
			.then(expandRooftopData)
			.catch((error) => {
				rooftopDataCache.delete(dataPath);
				throw error;
			});
		rooftopDataCache.set(dataPath, request);
	}
	return rooftopDataCache.get(dataPath);
}

// Each blueprint is drawn once, unrotated, at grid scale; every placed copy
// blits (and if needed rotates) this shared image. Doors aren't drawn into
// it - at 5px a block they'd vanish when zoomed out - buildings.js marks
// them on top instead.
const renderedImageCache = new Map(); // dataPath -> Promise<HTMLCanvasElement>

export function getRenderedRooftopImage(gridData, dataPath) {
	if (!renderedImageCache.has(dataPath)) {
		const offscreen = document.createElement("canvas");
		renderedImageCache.set(
			dataPath,
			renderGrid(gridData, offscreen, { cellSize, showDoors: false, showCompass: false }).then(() => offscreen),
		);
	}
	return renderedImageCache.get(dataPath);
}

// The grid draws 3D top-down pictures at this many pixels a block (they're
// made at 16; half keeps big plans light on memory).
const TOP_PIXELS = 8;
const topImageCache = new Map(); // picture url -> Promise<HTMLCanvasElement|null>

function loadTopPicture(url) {
	if (!topImageCache.has(url)) {
		const request = new Promise((resolve) => {
			const img = new Image();
			img.onload = () => {
				const canvas = document.createElement("canvas");
				canvas.width = Math.round((img.naturalWidth / 16) * TOP_PIXELS);
				canvas.height = Math.round((img.naturalHeight / 16) * TOP_PIXELS);
				const ctx = canvas.getContext("2d");
				ctx.imageSmoothingQuality = "high";
				ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
				resolve(Object.assign(canvas, { size_x: Math.round(img.naturalWidth / 16), size_z: Math.round(img.naturalHeight / 16) }));
			};
			img.onerror = () => {
				topImageCache.delete(url);
				resolve(null);
			};
			img.src = url;
		});
		topImageCache.set(url, request);
	}
	return topImageCache.get(url);
}

// A building's top-down picture, unrotated: the 3D render from above
// (iso-renders/) when it has one, else the flat one drawn from its top-down
// data. -> canvas with size_x/size_z (its footprint in blocks), or null.
export async function getTopDownImage(shape, gridData, dataPath) {
	const url = getIsoRender(shape, "top");
	const picture = url && (await loadTopPicture(url));
	if (picture) return picture;
	if (!gridData) return null;
	const canvas = await getRenderedRooftopImage(gridData, dataPath);
	return Object.assign(canvas, { size_x: gridData.size_x, size_z: gridData.size_z });
}

// Whether a shape has any top-down picture (3D render or top-down data).
export function hasTopDown(shape) {
	return Boolean(getIsoRender(shape, "top") || getRooftopDataPath(shape));
}

// A render's exterior doors, as the planner marks them: the middle of each
// door cell in blocks, turned `rotation` quarter turns clockwise with the
// building, and whether the doorway runs across (horizontal) or down.
export function getExteriorDoors(gridData, rotation) {
	const doors = [];
	gridData.grid.forEach((row, z) =>
		row.forEach((cell, x) => {
			if (!cell?.hasDoor || !cell.doorIsExterior) return;
			const point = rotateFootprintPoint({ x: x + 0.5, y: z + 0.5 }, gridData.size_x, gridData.size_z, rotation);
			const horizontal = (cell.doorOrientation === "horizontal") === (rotation % 2 === 0);
			doors.push({ ...point, horizontal });
		}),
	);
	return doors;
}
