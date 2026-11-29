// Assembles the published site: copies just the files the pages use into
// an output folder, for the deploy job in .github/workflows/test.yml.
//
//   node scripts/build_site.js [--bundle] _site
//
// --bundle also replaces each page's entry script with one minified file of
// it and everything it imports (esbuild, a dev dependency): one request
// instead of ~50, about a third the size. Locally the pages still run
// straight from source; only the deployed copy is bundled. The unbundled
// modules stay published too (the terrain worker loads its own).
//
// The repo root is the site (no build step), but it also holds tests,
// scripts and tooling that needn't be public, and GitHub Pages caps a site
// at 1 GB - renders are most of it. Anything new the pages load must be
// covered by PUBLISHED below; tests/unit/data-integrity.test.js checks
// every page's imports, stylesheet urls and render files are.

const fs = require("fs");
const path = require("path");

const REPO_ROOT = path.join(__dirname, "..");

// Folders published whole (minus PUBLISHED_SKIP) and loose files, relative
// to the repo root. Every *.html at the root is published too.
const PUBLISHED = [
	"planner/",
	"lib/",
	"pages/",
	"styles/",
	"images/",
	"iso-renders/",
	"rooftop-data/",
	"sample-data/",
	"styles.css",
	"LICENSE",
];
// Inside those: Node's module-type markers (only the tests need them) and
// dotfiles. Fonts are only the woff2s (fonts/originals/ holds the sources).
const PUBLISHED_SKIP = (rel) => path.basename(rel) === "package.json" || path.basename(rel).startsWith(".");
const FONT = /^fonts\/[^/]+\.woff2$/;

function walk(rel, out) {
	const full = path.join(REPO_ROOT, rel);
	if (!fs.existsSync(full)) return;
	if (fs.statSync(full).isFile()) {
		if (!PUBLISHED_SKIP(rel)) out.push(rel);
		return;
	}
	for (const entry of fs.readdirSync(full)) walk(path.posix.join(rel, entry), out);
}

// -> repo-relative paths of every published file, sorted.
function siteFiles() {
	const out = [];
	for (const entry of fs.readdirSync(REPO_ROOT)) if (entry.endsWith(".html")) out.push(entry);
	for (const entry of fs.readdirSync(path.join(REPO_ROOT, "fonts"))) if (FONT.test(`fonts/${entry}`)) out.push(`fonts/${entry}`);
	for (const rel of PUBLISHED) walk(rel.replace(/\/$/, ""), out);
	return out.sort();
}

function buildSite(outDir) {
	fs.rmSync(outDir, { recursive: true, force: true });
	let bytes = 0;
	const files = siteFiles();
	for (const rel of files) {
		const to = path.join(outDir, rel);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.copyFileSync(path.join(REPO_ROOT, rel), to);
		bytes += fs.statSync(to).size;
	}
	return { files: files.length, bytes };
}

// Each root page's entry module (its one <script type="module" src>).
function pageEntries() {
	return fs
		.readdirSync(REPO_ROOT)
		.filter((f) => f.endsWith(".html"))
		.map((page) => /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(fs.readFileSync(path.join(REPO_ROOT, page), "utf8"))?.[1])
		.filter(Boolean);
}

// Overwrites each page's entry script in outDir with a minified bundle of
// it, with a source map beside it. -> { [entry]: bytes }
async function bundlePages(outDir) {
	const esbuild = require("esbuild");
	const sizes = {};
	for (const entry of [...new Set(pageEntries())]) {
		const outfile = path.join(outDir, entry);
		await esbuild.build({
			entryPoints: [path.join(REPO_ROOT, entry)],
			outfile,
			bundle: true,
			format: "esm",
			minify: true,
			sourcemap: "linked",
			target: "es2022",
			logLevel: "warning",
			allowOverwrite: true,
		});
		sizes[entry] = fs.statSync(outfile).size;
	}
	return sizes;
}

if (require.main === module) {
	const args = process.argv.slice(2);
	const outDir = args.find((arg) => !arg.startsWith("--"));
	if (!outDir) {
		console.error("Usage: node scripts/build_site.js [--bundle] <output folder>");
		process.exit(1);
	}
	(async () => {
		const { files, bytes } = buildSite(path.resolve(outDir));
		console.log(`${files} files, ${(bytes / 1024 / 1024).toFixed(1)} MB -> ${outDir}`);
		if (args.includes("--bundle")) {
			for (const [entry, size] of Object.entries(await bundlePages(path.resolve(outDir)))) {
				console.log(`bundled ${entry}: ${(size / 1024).toFixed(0)} KB`);
			}
		}
	})().catch((error) => {
		console.error(error);
		process.exit(1);
	});
}

module.exports = { siteFiles, buildSite, bundlePages };
