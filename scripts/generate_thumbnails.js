// Tray thumbnails: a small copy of each building's front render,
// iso-renders/<style>/<shape id>_thumb.webp, fitted to THUMB_SIZE pixels (the
// tray slot's picture at 2x). The full renders are up to 640px and ~30KB,
// far more than an 80px slot needs; these are a few KB.
//
// generate_iso_renders.js runs this for the styles it renders. To (re)make
// them on their own - every style, or just the ones named:
//
//   node scripts/generate_thumbnails.js [style ids...]
//
// A thumbnail newer than its front render is kept; thumbnails whose front
// render is gone are deleted. Scaled and encoded in headless Chromium (the
// same browser the renders come from), so it needs no image library.

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.join(__dirname, "..");
const RENDER_DIR = path.join(REPO_ROOT, "iso-renders");
const THUMB_SIZE = 160;
const QUALITY = 0.8;
const BATCH = 40;

// -> [{ front, thumb }] still to make in one style's folder (and deletes
// thumbnails with no front render).
function pendingIn(styleDir) {
	const files = new Set(fs.readdirSync(styleDir));
	const pending = [];
	for (const file of files) {
		if (file.endsWith("_thumb.webp") && !files.has(file.replace(/_thumb\.webp$/, "_front.webp"))) {
			fs.rmSync(path.join(styleDir, file));
		}
		if (!file.endsWith("_front.webp")) continue;
		const front = path.join(styleDir, file);
		const thumb = front.replace(/_front\.webp$/, "_thumb.webp");
		if (fs.existsSync(thumb) && fs.statSync(thumb).mtimeMs >= fs.statSync(front).mtimeMs) continue;
		pending.push({ front, thumb });
	}
	return pending;
}

async function generateThumbnails(styleIds = []) {
	const only = new Set(styleIds);
	const styles = fs
		.readdirSync(RENDER_DIR, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && (!only.size || only.has(entry.name)))
		.map((entry) => entry.name);
	const jobs = styles.flatMap((style) => pendingIn(path.join(RENDER_DIR, style)));
	if (!jobs.length) return { written: 0, bytes: 0 };

	const { chromium } = require("playwright");
	const browser = await chromium.launch();
	const page = await browser.newPage();
	let bytes = 0;
	try {
		for (let i = 0; i < jobs.length; i += BATCH) {
			const batch = jobs.slice(i, i + BATCH);
			const out = await page.evaluate(
				async ({ images, size, quality }) => {
					const results = [];
					for (const base64 of images) {
						const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
						const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
						// Fit inside size x size, never enlarged.
						const scale = Math.min(1, size / bitmap.width, size / bitmap.height);
						const canvas = document.createElement("canvas");
						canvas.width = Math.max(1, Math.round(bitmap.width * scale));
						canvas.height = Math.max(1, Math.round(bitmap.height * scale));
						const ctx = canvas.getContext("2d");
						ctx.imageSmoothingQuality = "high";
						ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
						results.push(canvas.toDataURL("image/webp", quality).split(",")[1]);
					}
					return results;
				},
				{ images: batch.map((job) => fs.readFileSync(job.front).toString("base64")), size: THUMB_SIZE, quality: QUALITY },
			);
			batch.forEach((job, j) => {
				const webp = Buffer.from(out[j], "base64");
				fs.writeFileSync(job.thumb, webp);
				bytes += webp.length;
			});
			if (jobs.length > BATCH) process.stdout.write(`\r  thumbnails ${Math.min(i + BATCH, jobs.length)}/${jobs.length}`);
		}
		if (jobs.length > BATCH) process.stdout.write("\n");
	} finally {
		await browser.close();
	}
	return { written: jobs.length, bytes };
}

if (require.main === module) {
	generateThumbnails(process.argv.slice(2))
		.then(({ written, bytes }) => console.log(`${written} thumbnails, ${(bytes / 1024 / 1024).toFixed(1)} MB`))
		.catch((error) => {
			console.error(error);
			process.exit(1);
		});
}

module.exports = { generateThumbnails, THUMB_SIZE };
