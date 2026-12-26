#!/usr/bin/env node
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const Core = require(path.join(ROOT_DIR, "js", "timer-core.js"));
const Stats = require(path.join(ROOT_DIR, "js", "stats-core.js"));
const I18n = require(path.join(ROOT_DIR, "js", "i18n.js"));

const MIME_TYPES = {
	".html": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "application/javascript; charset=utf-8",
	".mjs": "application/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".svg": "image/svg+xml; charset=utf-8",
	".ico": "image/x-icon",
	".txt": "text/plain; charset=utf-8",
};

function openBrowser(url) {
	if (process.platform === "win32") {
		spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
	} else if (process.platform === "darwin") {
		spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
	} else {
		spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
	}
}

export function resolveSafeStaticPath(rootDir, rawUrlPath) {
	const rawPath = (rawUrlPath || "/").split("?")[0].split("#")[0];
	const rawSegments = rawPath.split(/[\\/]+/);
	if (rawSegments.some((seg) => seg === "..")) {
		return null;
	}
	let decoded;
	try {
		decoded = decodeURIComponent(rawPath);
	} catch (_) {
		return null;
	}
	if (decoded.includes("\0")) return null;
	const decodedSegments = decoded.split(/[\\/]+/);
	if (decodedSegments.some((seg) => seg === "..")) {
		return null;
	}

	const rel = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
	const candidate = path.resolve(rootDir, rel);
	const relative = path.relative(rootDir, candidate);
	if (relative.startsWith("..") || path.isAbsolute(relative)) {
		return null;
	}
	return candidate;
}

export function createServer(rootDir = ROOT_DIR) {
	return http.createServer((req, res) => {
		const target = resolveSafeStaticPath(rootDir, req.url);
		if (!target) {
			res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
			res.end("Forbidden");
			return;
		}
		fs.stat(target, (err, stat) => {
			if (err) {
				res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
				res.end("Not Found");
				return;
			}
			const filePath = stat.isDirectory() ? path.join(target, "index.html") : target;
			fs.readFile(filePath, (readErr, buf) => {
				if (readErr) {
					res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
					res.end("Not Found");
					return;
				}
				const ext = path.extname(filePath).toLowerCase();
				res.writeHead(200, {
					"Content-Type": MIME_TYPES[ext] || "application/octet-stream",
					"Cache-Control": "no-store",
				});
				res.end(buf);
			});
		});
	});
}

function readJsonFile(filePath) {
	let text = fs.readFileSync(filePath, "utf-8");
	if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
	return JSON.parse(text);
}

function parseFlags(args) {
	const flags = {};
	const positional = [];
	for (let i = 0; i < args.length; i++) {
		const a = args[i];
		if (a === "--open" || a === "--bom" || a === "-h" || a === "--help") {
			flags[a.replace(/^-+/, "")] = true;
		} else if (a.startsWith("--") && i + 1 < args.length) {
			flags[a.slice(2)] = args[++i];
		} else if ((a === "-o" || a === "-p") && i + 1 < args.length) {
			flags[a === "-o" ? "out" : "port"] = args[++i];
		} else {
			positional.push(a);
		}
	}
	return { flags, positional };
}

function printHelp() {
	console.log(`Tomodoro CLI (zero-dependency local Pomodoro studio)

Usage:
  tomodoro serve [--port 8080] [--host 127.0.0.1] [--open]
  tomodoro stats <backup.json> [--period all|0|1|7|30|365] [--task <name>] [--format table|json|csv] [--bom] [-o <out>]
  tomodoro merge <file1.json> <file2.json> ... -o <merged.json>
  tomodoro presets
`);
}

export async function runCli(argv = process.argv.slice(2)) {
	const cmd = argv[0];
	if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") {
		printHelp();
		return 0;
	}

	const { flags, positional } = parseFlags(argv.slice(1));

	if (cmd === "presets") {
		const lines = Object.values(Core.PRESETS).map(
			(p) =>
				`${p.id.padEnd(8)} | Focus: ${String(p.focus / 60).padStart(2)}m | Short: ${String(p.short / 60).padStart(2)}m | Long: ${String(p.long / 60).padStart(2)}m | Rounds: ${p.longGap}`
		);
		console.log("Pomodoro Presets:\n" + lines.join("\n"));
		return 0;
	}

	if (cmd === "serve") {
		const port = Number(flags.port || 8080);
		const host = flags.host || "127.0.0.1";
		const server = createServer(ROOT_DIR);
		await new Promise((resolve, reject) => {
			server.on("error", reject);
			server.listen(port, host, resolve);
		});
		const addr = server.address();
		const url = `http://${host}:${addr.port}/`;
		console.log(`Tomodoro Studio running at ${url}`);
		if (flags.open) openBrowser(url);
		return server;
	}

	if (cmd === "stats") {
		const input = positional[0];
		if (!input) {
			console.error("Error: missing <backup.json> path");
			return 1;
		}
		const raw = readJsonFile(path.resolve(input));
		const norm = Stats.normalizeBackupPayload(raw);
		const taskFilter = flags.task ? [flags.task] : norm.tasks;
		const agg = Stats.aggregateStatistics(
			norm.records,
			norm.tasks,
			new Set(taskFilter),
			flags.period || "all",
			Date.now()
		);
		const today = Core.calculateTodayAndStreak(norm.records, Date.now());
		const format = (flags.format || "table").toLowerCase();

		let outputText = "";
		if (format === "json") {
			outputText = JSON.stringify(
				{
					summary: {
						totalMinutes: agg.totalMinutes,
						roundCount: agg.roundCount,
						avgMinutes: Number(agg.avgMinutes.toFixed(2)),
						shortestMinutes: agg.shortestMinutes,
						longestMinutes: agg.longestMinutes,
						todayMinutes: today.todayMinutes,
						todayRounds: today.todayRounds,
						streakDays: today.streak,
					},
					tasks: agg.taskCharts,
				},
				null,
				2
			);
		} else if (format === "csv") {
			outputText = Stats.exportRecordsCsv(agg.filteredRecords, { bom: Boolean(flags.bom) });
		} else {
			const lines = [
				`Total Focus: ${I18n.formatDurationMinutes(agg.totalMinutes, "en")} (${agg.roundCount} rounds, avg ${I18n.formatDurationMinutes(agg.avgMinutes, "en")})`,
				`Today: ${today.todayMinutes} min (${today.todayRounds} rounds) | Streak: ${today.streak} day(s)`,
				"",
				"By Task:",
				...agg.taskCharts.map(
					(c) => `  - ${c.task}: ${c.t} min (${c.n} rounds)`
				),
			];
			outputText = lines.join("\n");
		}

		if (flags.out) {
			fs.writeFileSync(path.resolve(flags.out), outputText, "utf-8");
			console.log(`Wrote ${format.toUpperCase()} stats to ${path.resolve(flags.out)}`);
		} else {
			process.stdout.write(outputText + (outputText.endsWith("\n") ? "" : "\n"));
		}
		return 0;
	}

	if (cmd === "merge") {
		if (positional.length < 2 || !flags.out) {
			console.error("Usage: tomodoro merge <file1.json> <file2.json> ... -o <merged.json>");
			return 1;
		}
		let mergedTasks = [];
		let mergedRecords = [];
		let lastConfig = null;
		let lastSettings = null;
		for (const file of positional) {
			const norm = Stats.normalizeBackupPayload(readJsonFile(path.resolve(file)), mergedTasks);
			mergedTasks = norm.tasks;
			mergedRecords = Stats.mergeBackupRecords(mergedRecords, norm.records);
			if (norm.config) lastConfig = norm.config;
			if (norm.settings) lastSettings = norm.settings;
		}
		const payload = {
			version: 2,
			exportedAt: new Date().toISOString(),
			config: lastConfig || Core.DEFAULT_CONFIG,
			tasks: mergedTasks,
			settings: lastSettings || {},
			records: mergedRecords,
		};
		fs.writeFileSync(path.resolve(flags.out), JSON.stringify(payload, null, 2), "utf-8");
		console.log(`Merged ${positional.length} backups -> ${mergedRecords.length} records (${mergedTasks.length} tasks)`);
		return 0;
	}

	console.error(`Unknown command: ${cmd}`);
	printHelp();
	return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
	runCli().then((res) => {
		if (typeof res === "number" && res !== 0) process.exit(res);
	});
}
