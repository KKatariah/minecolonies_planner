// The right pane's Building Preview (the isometric render's front and back,
// or the style's photos for a building with no render, and the top-down
// render) and
// the cost panel (materials per level). It follows the selected building on
// the grid, or else the shape armed in the tray.

import { escapeHtml } from "../lib/dom.js";
import { renderGrid } from "../lib/rooftop-render.js";
import { activeStyleFile, getFrontImageCandidates, getShapeLevels, getStyleShapes } from "./catalog.js";
import { STYLE_FILES } from "./config.js";
import { settings } from "./display-settings.js";
import { on } from "./events.js";
import { getIsoRender } from "./iso-renders.js";
import {
	costBodyEl,
	costCard,
	costLevelsEl,
	previewCanvas,
	previewEmpty,
	previewImage,
	previewName,
	previewViewToggle,
} from "./layout.js";
import { formatMaterialName, getMaterialBaseId, getMaterialShapeClass } from "./materials.js";
import { fetchRooftopData, getRooftopDataPath, hasTopDown } from "./rooftop.js";
import { selectedPrimary } from "./selection.js";
import { getSelectedShape } from "./tray.js";

let materialIcons = {}; // block id -> icon path
// "photo-front" | "photo-back" (the style's photos), "front" | "back" (the
// isometric renders), or "top".
let viewMode = "front";
let selectedCostLevel = 1;
// Bumped per preview; async loads for an older preview are dropped.
let previewRequestId = 0;
// This preview's photos, once found: { front, back } image URLs.
let photos = {};

// A selected building wins over the tray. It's resolved against the style it
// was placed from, which may not be the one the tray shows.
export function getPreviewedShape() {
	const entry = selectedPrimary;
	if (entry) {
		const found = getStyleShapes(entry.styleFile).find((s) => s.id === entry.id);
		if (found) return { ...found, styleFile: entry.styleFile };
		const { id, label, w, h, category, emoji, styleFile } = entry;
		return { id, label, w, h, category, emoji, styleFile };
	}
	return getSelectedShape();
}

function setViewButtons(mode) {
	for (const button of previewViewToggle.querySelectorAll("[data-preview-view]")) {
		button.classList.toggle("is-active", button.dataset.previewView === mode);
	}
}

function viewButton(mode) {
	return previewViewToggle.querySelector(`[data-preview-view="${mode}"]`);
}

// The first of `urls` that loads, or null.
function firstLoading(urls) {
	return new Promise((resolve) => {
		const tryAt = (i) => {
			if (i >= urls.length) return resolve(null);
			const img = new Image();
			img.onload = () => resolve(urls[i]);
			img.onerror = () => tryAt(i + 1);
			img.src = urls[i];
		};
		tryAt(0);
	});
}

// Shows/hides the view buttons for what this building has: its render's
// Front and Back, or for a building with no render its photos', and
// Top-down. With a single view there's no toggle.
function updateViewButtons({ hasIso, hasRooftopData }) {
	viewButton("photo-front").hidden = hasIso || !photos.front;
	viewButton("photo-back").hidden = hasIso || !photos.back;
	viewButton("front").hidden = !hasIso;
	viewButton("back").hidden = !hasIso;
	viewButton("top").hidden = !hasRooftopData;
	const shown = [...previewViewToggle.querySelectorAll("[data-preview-view]")].filter((button) => !button.hidden);
	previewViewToggle.hidden = shown.length < 2;
}

// Picks the views this building has and opens the best: the render's Front,
// else (no render) the front photo, else the top-down render.
async function updatePreviewSidebar() {
	const shape = getPreviewedShape();
	const requestId = ++previewRequestId;
	previewCanvas.hidden = true;
	previewImage.style.display = "none";
	photos = {};

	if (!shape) {
		previewName.textContent = "Select a building";
		previewImage.removeAttribute("src");
		previewViewToggle.hidden = true;
		previewEmpty.textContent = "Select a building from the tray to see its front view.";
		previewEmpty.style.display = "flex";
		return;
	}

	// The building's name, and under it the style it's from.
	const styleFile = shape.styleFile || activeStyleFile;
	const style = document.createElement("span");
	style.className = "preview-card__style";
	style.dataset.previewStyle = "";
	style.textContent = STYLE_FILES.find((entry) => entry.file === styleFile)?.label || "";
	previewName.replaceChildren(shape.label || "Selected Building", style);
	previewEmpty.style.display = "flex";
	previewEmpty.textContent = "Loading preview...";
	const views = { hasIso: Boolean(getIsoRender(shape)), hasRooftopData: hasTopDown(shape) };
	updateViewButtons(views);
	// The render shows the blueprint as it is now; the style's photos are
	// only for buildings without one.
	if (views.hasIso) {
		showPreviewView("front");
		return;
	}

	const front = await firstLoading(getFrontImageCandidates(shape));
	if (requestId !== previewRequestId) return;
	const back = front && (await firstLoading([front.replace(/_front\.jpg$/, "_back.jpg")]));
	if (requestId !== previewRequestId) return;
	photos = { front, back };
	updateViewButtons(views);
	if (front) showPreviewView("photo-front");
	else if (views.hasRooftopData) showPreviewView("top");
	else previewEmpty.textContent = "No preview image found. Expected: images/<building>_front.jpg";
}

async function showPreviewView(mode) {
	viewMode = mode;
	setViewButtons(mode);
	// Top-down: the 3D render from above, as a picture like Front and Back,
	// where there is one; else drawn from the top-down data below.
	const topPicture = mode === "top" && getIsoRender(getPreviewedShape(), "top");
	if (topPicture || mode === "front" || mode === "back" || mode === "photo-front" || mode === "photo-back") {
		const render = Boolean(topPicture) || mode === "front" || mode === "back";
		const src = topPicture || (render ? getIsoRender(getPreviewedShape(), mode) : mode === "photo-back" ? photos.back : photos.front);
		if (!src) return;
		// Renders are pixel art, scaled up sharp to fill the box.
		previewImage.classList.toggle("is-render", render);
		previewCanvas.hidden = true;
			previewImage.onload = () => {
			if (viewMode !== mode) return;
			previewEmpty.style.display = "none";
			previewImage.style.display = "block";
		};
		previewImage.src = src;
		if (previewImage.complete && previewImage.naturalWidth) previewImage.onload();
		return;
	}
	previewImage.style.display = "none";
	const shape = getPreviewedShape();
	const dataPath = getRooftopDataPath(shape);
	if (!dataPath) return;
	const requestId = previewRequestId;
	const stillCurrent = () => requestId === previewRequestId && viewMode === "top";
	try {
		const gridData = await fetchRooftopData(dataPath);
		if (!stillCurrent()) return;
		await renderGrid(gridData, previewCanvas, { showDoors: settings.doorLabels.get() });
		if (!stillCurrent()) return;
		previewCanvas.hidden = false;
		previewEmpty.style.display = "none";
	} catch {
		// Leave whatever was showing.
	}
}

// ---------- cost panel ----------

function renderMaterialsList(materials) {
	const entries = Object.entries(materials || {}).sort((a, b) => b[1] - a[1]);
	if (!entries.length) return `<div class="cost-card__empty">Nothing needed.</div>`;
	const items = entries.map(([id, count]) => {
		const iconPath = materialIcons[getMaterialBaseId(id)];
		const icon = iconPath
			? `<img class="cost-card__material-icon ${getMaterialShapeClass(id)}" src="${escapeHtml(iconPath)}" alt="" loading="lazy" />`
			: `<span class="cost-card__material-icon cost-card__material-icon--placeholder" aria-hidden="true"></span>`;
		return `
			<li class="cost-card__material">
				<span class="cost-card__material-label">
					${icon}
					<span class="cost-card__material-name">${escapeHtml(formatMaterialName(id))}</span>
				</span>
				<span class="cost-card__material-count">${count.toLocaleString()}</span>
			</li>
		`;
	});
	return `<ul class="cost-card__materials">${items.join("")}</ul>`;
}

// Level buttons, then what the chosen level costs: the build for Level 1,
// else the upgrade from the level before. Hidden for shapes without level
// data (and while a style's levels are first fetched).
let costRequestId = 0;
async function updateCostPanel() {
	const requestId = ++costRequestId;
	const shape = getPreviewedShape();
	// The icon list is only for this panel, so it loads alongside the first
	// costs shown.
	const [levels] = shape ? await Promise.all([getShapeLevels(shape), loadMaterialIcons()]) : [null];
	if (requestId !== costRequestId) return; // the selection moved on meanwhile
	if (!Array.isArray(levels) || !levels.length) {
		costCard.hidden = true;
		costLevelsEl.replaceChildren();
		costBodyEl.replaceChildren();
		return;
	}
	costCard.hidden = false;
	selectedCostLevel = Math.max(1, Math.min(levels.length, selectedCostLevel));

	costLevelsEl.replaceChildren(
		...levels.map((levelData) => {
			const button = document.createElement("button");
			button.type = "button";
			button.className = "cost-card__level-button";
			button.textContent = `Lvl ${levelData.level}`;
			button.classList.toggle("is-active", levelData.level === selectedCostLevel);
			button.addEventListener("click", () => {
				selectedCostLevel = levelData.level;
				updateCostPanel();
			});
			return button;
		}),
	);

	// Level 1's cost is the whole build.
	const current = levels.find((l) => l.level === selectedCostLevel);
	const title = selectedCostLevel === 1 ? "Cost to build Level 1" : `Upgrade cost from Level ${selectedCostLevel - 1} to ${selectedCostLevel}`;
	costBodyEl.innerHTML = `
		<div class="cost-card__section">
			<h4 class="cost-card__section-title">${title}</h4>
			${renderMaterialsList(current?.upgradeCost || (selectedCostLevel === 1 ? current?.materials : null))}
		</div>
	`;
}

// Fetches the block id -> icon list once. Without it every material gets the
// placeholder swatch; a failed fetch is tried again next time.
let materialIconsRequest = null;
function loadMaterialIcons() {
	materialIconsRequest ??= fetch("images/material-icons.json")
		.then((response) => {
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return response.json();
		})
		.then((icons) => {
			materialIcons = icons;
		})
		.catch(() => {
			materialIconsRequest = null;
		});
	return materialIconsRequest;
}

export function initPreview() {
	previewViewToggle.addEventListener("click", (event) => {
		const button = event.target.closest("[data-preview-view]");
		if (button) showPreviewView(button.dataset.previewView);
	});
	on("selection-changed", ({ buildingSelected, shapeSelected } = {}) => {
		if (buildingSelected || shapeSelected) selectedCostLevel = 1;
		updatePreviewSidebar();
		// Not the last building's costs while this one's load.
		costCard.hidden = true;
		updateCostPanel();
	});
	on("display-changed", (setting) => {
		if (setting === "doorLabels" && viewMode === "top") showPreviewView("top");
	});
	updatePreviewSidebar();
}
