import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { createServer, resolveSafeStaticPath } from "../bin/tomodoro.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CLI_PATH = path.join(ROOT_DIR, "bin", "tomodoro.mjs");

function httpGetRaw(port, rawPath) {
	return new Promise((resolve, reject) => {
		const req = http.request({ host: "127.0.0.1", port, path: rawPath, method: "GET" }, (res) => {
			const chunks = [];
			res.on("data", (c) => chunks.push(c));
			res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
		});
		req.on("error", reject);
		req.end();
	});
}

test("Static server serves UTF-8 assets and blocks raw/encoded path traversal with 403", async () => {
	assert.equal(resolveSafeStaticPath(ROOT_DIR, "/../package.json"), null);
	assert.equal(resolveSafeStaticPath(ROOT_DIR, "/%2e%2e/package.json"), null);
	assert.ok(resolveSafeStaticPath(ROOT_DIR, "/js/i18n.js"));

	const server = createServer(ROOT_DIR);
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const { port } = server.address();

		const home = await httpGetRaw(port, "/");
		assert.equal(home.status, 200);
		assert.match(home.headers["content-type"], /text\/html; charset=utf-8/i);
		assert.ok(home.body.toString("utf-8").includes("Tomodoro"));

		const mod = await httpGetRaw(port, "/js/i18n.js");
		assert.equal(mod.status, 200);
		assert.ok(mod.body.toString("utf-8").includes("专注中"));

		const trav1 = await httpGetRaw(port, "/../README.md");
		assert.equal(trav1.status, 403);

		const trav2 = await httpGetRaw(port, "/%2e%2e/%2e%2e/secret.txt");
		assert.equal(trav2.status, 403);
	} finally {
		await new Promise((resolve) => server.close(resolve));
	}
});

test("CLI presets, stats (JSON + BOM CSV), and merge subcommands work end-to-end", () => {
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tomodoro-cli-"));
	try {
		const presetsOut = execFileSync(process.execPath, [CLI_PATH, "presets"], { encoding: "utf-8" });
		assert.ok(presetsOut.includes("classic"));
		assert.ok(presetsOut.includes("deep"));

		const b1 = path.join(tmpDir, "b1.json");
		const b2 = path.join(tmpDir, "b2.json");
		const merged = path.join(tmpDir, "merged.json");
		const csvOut = path.join(tmpDir, "out.csv");

		fs.writeFileSync(b1, JSON.stringify([{ d: 1700000000000, t: 25, n: "字幕校对" }]), "utf-8");
		fs.writeFileSync(
			b2,
			JSON.stringify({
				version: 2,
				tasks: ["字幕校对", "日语阅读"],
				records: [
					{ d: 1700000000000, t: 25, n: "字幕校对" },
					{ d: 1700003600000, t: 50, n: "日语阅读" },
				],
			}),
			"utf-8"
		);

		execFileSync(process.execPath, [CLI_PATH, "merge", b1, b2, "-o", merged], { encoding: "utf-8" });
		const mergedObj = JSON.parse(fs.readFileSync(merged, "utf-8"));
		assert.equal(mergedObj.records.length, 2);
		assert.deepEqual(mergedObj.tasks, ["字幕校对", "日语阅读"]);

		const jsonStats = execFileSync(
			process.execPath,
			[CLI_PATH, "stats", merged, "--period", "all", "--format", "json"],
			{ encoding: "utf-8" }
		);
		const parsedStats = JSON.parse(jsonStats);
		assert.equal(parsedStats.summary.totalMinutes, 75);
		assert.equal(parsedStats.summary.roundCount, 2);

		execFileSync(
			process.execPath,
			[CLI_PATH, "stats", merged, "--period", "all", "--format", "csv", "--bom", "-o", csvOut],
			{ encoding: "utf-8" }
		);
		const rawCsv = fs.readFileSync(csvOut);
		assert.equal(rawCsv[0], 0xef);
		assert.equal(rawCsv[1], 0xbb);
		assert.equal(rawCsv[2], 0xbf);
		const textCsv = rawCsv.toString("utf-8");
		assert.ok(textCsv.includes("字幕校对"));
		assert.ok(textCsv.includes("日语阅读"));
	} finally {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	}
});
