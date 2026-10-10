// "Show guard coverage": each Guard Tower's and Barracks' patrol circle on
// the map, and a gold outline on every building no guard's patrol reaches.
// Guards only patrol buildings within 50 + 30 × level blocks of their own
// (see computeGuardCoverage in plan-check-rules.js) - that's for defence;
// happiness only counts guards.

import { placedSquares } from "./buildings.js";
import { cellSize } from "./config.js";
import { settings } from "./display-settings.js";
import { on } from "./events.js";
import { grid } from "./layout.js";
import { computeGuardCoverage } from "./plan-check-rules.js";

// Created before any building, so buildings (same z-index, later in the
// grid) draw over the circles.
const layer = document.createElement("div");
layer.className = "guard-coverage";
layer.hidden = true;
grid.prepend(layer);

function clearUnguardedMarks() {
	for (const building of placedSquares) building.el.classList.remove("is-unguarded");
}

export function renderGuardCoverage() {
	clearUnguardedMarks();
	if (!settings.guardCoverage.get()) {
		layer.hidden = true;
		layer.replaceChildren();
		return;
	}
	const { range, posts, uncovered } = computeGuardCoverage(placedSquares, settings.patrolLevel.get());
	layer.replaceChildren(
		...posts.map(({ center }) => {
			const circle = document.createElement("div");
			circle.className = "guard-coverage__circle";
			Object.assign(circle.style, {
				left: `${(center.x - range) * cellSize}px`,
				top: `${(center.y - range) * cellSize}px`,
				width: `${range * 2 * cellSize}px`,
				height: `${range * 2 * cellSize}px`,
			});
			return circle;
		}),
	);
	for (const building of uncovered) building.el.classList.add("is-unguarded");
	layer.hidden = false;
}

export function initGuardCoverage() {
	on("plan-changed", renderGuardCoverage);
	on("display-changed", (setting) => {
		if (setting === "guardCoverage" || setting === "patrolLevel") renderGuardCoverage();
	});
	renderGuardCoverage();
}
