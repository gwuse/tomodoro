import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const I18n = require(path.join(ROOT_DIR, "js", "i18n.js"));
const Core = require(path.join(ROOT_DIR, "js", "timer-core.js"));
const Stats = require(path.join(ROOT_DIR, "js", "stats-core.js"));
const Themes = require(path.join(ROOT_DIR, "js", "themes.js"));
const AudioMod = require(path.join(ROOT_DIR, "js", "ambient-audio.js"));

test("All JS/MJS files pass node --check syntax verification and index.html has zero external CDN links", () => {
	const filesToCheck = [
		"index.js",
		"worker.js",
		"sw.js",
		"benchmark.mjs",
		"bin/tomodoro.mjs",
		"js/i18n.js",
		"js/timer-core.js",
		"js/stats-core.js",
		"js/themes.js",
		"js/ambient-audio.js",
		"tests/core-and-audio.test.mjs",
		"tests/server-and-cli.test.mjs",
	];
	for (const rel of filesToCheck) {
		execFileSync(process.execPath, ["--check", path.join(ROOT_DIR, rel)], { stdio: "pipe" });
	}

	const html = fs.readFileSync(path.join(ROOT_DIR, "index.html"), "utf-8");
	assert.equal(/<(?:script|link|img)[^>]+(?:src|href)=["']https?:\/\//i.test(html), false);
	assert.equal(html.includes("cdn.ko-fi.com"), false);
	assert.equal(html.includes("<round-entry-duration>"), false);
});

test("All JS modules load cleanly inside browser-like vm context without Node require", () => {
	const sandbox = {
		console,
		Math,
		Date,
		Set,
		Map,
		Array,
		Object,
		Number,
		String,
		Boolean,
		Float32Array,
		Promise,
		Intl,
		setTimeout,
		clearTimeout,
	};
	sandbox.globalThis = sandbox;
	sandbox.self = sandbox;
	vm.createContext(sandbox);

	for (const rel of [
		"js/i18n.js",
		"js/timer-core.js",
		"js/stats-core.js",
		"js/themes.js",
		"js/ambient-audio.js",
	]) {
		const code = fs.readFileSync(path.join(ROOT_DIR, rel), "utf-8");
		vm.runInContext(code, sandbox, { filename: rel });
	}

	assert.ok(sandbox.TomodoroI18n);
	assert.ok(sandbox.TomodoroCore);
	assert.ok(sandbox.TomodoroStats);
	assert.ok(sandbox.TomodoroThemes);
	assert.ok(sandbox.TomodoroAudio);
	assert.equal(sandbox.TomodoroCore.formatClock(3661), "1:01:01");
});

test("TimerCore: drift-free elapsed time, >60m formatting, presets, round transitions, and streak", () => {
	assert.equal(Core.formatClock(0), "00:00");
	assert.equal(Core.formatClock(1500), "25:00");
	assert.equal(Core.formatClock(5405), "1:30:05");
	assert.equal(Core.computeElapsedSeconds(1000, 10, 16900, 1500), 25);
	assert.equal(Core.computeElapsedSeconds(1000, 10, 99999999, 1500), 1500);

	assert.equal(Core.detectPresetId(Core.PRESETS.deep), "deep");
	assert.equal(Core.detectPresetId({ focus: 1200, short: 300, long: 900, longGap: 4 }), "custom");

	const r1 = Core.advanceRoundState(
		{ t: 1500, focusNum: 1, current: "focus", running: true },
		Core.PRESETS.classic,
		true,
		false
	);
	assert.equal(r1.nextState.current, "short");
	assert.equal(r1.nextState.running, false);
	assert.equal(r1.completedFocusSeconds, 1500);

	const rLong = Core.advanceRoundState(
		{ t: 1500, focusNum: 4, current: "focus", running: true },
		Core.PRESETS.classic,
		true,
		true
	);
	assert.equal(rLong.nextState.current, "long");
	assert.equal(rLong.nextState.focusNum, 0);
	assert.equal(rLong.nextState.running, true);

	const rBack = Core.advanceRoundState(
		{ t: 900, focusNum: 0, current: "long", running: true },
		Core.PRESETS.classic,
		true,
		true
	);
	assert.equal(rBack.nextState.current, "focus");
	assert.equal(rBack.nextState.focusNum, 1);

	const now = new Date(2026, 11, 27, 10, 0, 0).getTime();
	const dayMs = 86400000;
	const streakInfo = Core.calculateTodayAndStreak(
		[
			{ d: now - 3600000, t: 25, n: "代码" },
			{ d: now - dayMs, t: 50, n: "代码" },
			{ d: now - 2 * dayMs, t: 25, n: "阅读" },
			{ d: now - 4 * dayMs, t: 25, n: "阅读" },
		],
		now
	);
	assert.equal(streakInfo.todayMinutes, 25);
	assert.equal(streakInfo.todayRounds, 1);
	assert.equal(streakInfo.streak, 3);
});

test("StatsCore: single-pass aggregation, zero-division guard, pie geometry, CSV BOM, and backup merge", () => {
	const now = new Date(2026, 11, 27, 14, 30, 0).getTime();
	const records = [
		{ d: now - 1000, t: 25, n: "日本語 & <DOM>" },
		{ d: now - 2000, t: 50, n: "视频剪辑" },
		{ d: now - 10 * 86400000, t: 30, n: "视频剪辑" },
	];
	const tasks = ["日本語 & <DOM>", "视频剪辑"];

	const emptyAgg = Stats.aggregateStatistics([], tasks, new Set(tasks), "7", now);
	assert.equal(emptyAgg.totalMinutes, 0);
	assert.equal(emptyAgg.maxTaskMinutes, 1);

	const agg = Stats.aggregateStatistics(records, tasks, new Set(tasks), "7", now);
	assert.equal(agg.totalMinutes, 75);
	assert.equal(agg.roundCount, 2);
	assert.equal(agg.shortestMinutes, 25);
	assert.equal(agg.longestMinutes, 50);
	assert.equal(agg.taskCharts[0].task, "视频剪辑");
	assert.equal(agg.taskCharts[0].t, 50);
	assert.notEqual(agg.taskCharts[0].color, agg.taskCharts[1].color);

	const fullCircle = Stats.buildPieSlicePath(0, Math.PI * 2, true);
	assert.ok(fullCircle.includes("A50 50"));
	const slicePath = Stats.buildPieSlicePath(0, Math.PI, false);
	assert.equal(slicePath.includes("NaN"), false);

	const csv = Stats.exportRecordsCsv(records, { bom: true });
	assert.ok(csv.startsWith("\uFEFFtimestamp_ms,"));
	assert.ok(csv.includes("日本語 & <DOM>"));
	assert.ok(csv.includes("\r\n"));

	// Legacy array backup + v2 backup merge without ConstraintError duplicates
	const normLegacy = Stats.normalizeBackupPayload(
		[{ d: 1000, t: 25, n: "  旧任务  " }, { d: 1000, t: 25, n: "旧任务" }, { d: 2000, t: -5, n: "bad" }],
		["默认任务"]
	);
	assert.equal(normLegacy.records.length, 1);
	assert.deepEqual(normLegacy.tasks, ["默认任务", "旧任务"]);

	const merged = Stats.mergeBackupRecords(
		[{ d: 1000, t: 25, n: "A" }],
		[{ d: 1000, t: 25, n: "A" }, { d: 2000, t: 30, n: "B" }]
	);
	assert.equal(merged.length, 2);
});

test("Themes & I18n: safe fallback on invalid theme/accent, custom hex, Canvas PiP draw, and zh/en formatting", () => {
	const fallback = Themes.resolveTheme("corrupt-theme", "unknown-accent", "#123456");
	assert.equal(fallback.theme, "dark");
	assert.equal(fallback.accent, "lavender");
	assert.equal(fallback.palette["--coloraccent"], "#123456");

	const warm = Themes.resolveTheme("warm", "amber");
	assert.equal(warm.props["color-scheme"], "light");

	const calls = [];
	const mockCtx = {
		fillStyle: "",
		strokeStyle: "",
		lineWidth: 0,
		lineCap: "",
		font: "",
		textAlign: "",
		textBaseline: "",
		fillRect: (...a) => calls.push(["fillRect", ...a]),
		beginPath: () => {},
		arc: (...a) => calls.push(["arc", ...a]),
		stroke: () => calls.push(["stroke"]),
		fillText: (...a) => calls.push(["fillText", ...a]),
	};
	Themes.drawPipCanvas(mockCtx, {
		theme: "forest",
		current: "focus",
		elapsed: 300,
		maxDuration: 1500,
		timeText: "20:00",
		statusText: "专注中",
		taskName: "歌词校对",
		running: false,
		pausedText: "已暂停",
	});
	assert.ok(calls.some((c) => c[0] === "fillText" && c[1] === "20:00"));
	assert.ok(calls.some((c) => c[0] === "fillText" && c[1] === "歌词校对"));
	assert.ok(calls.some((c) => c[0] === "fillText" && c[1] === "已暂停"));

	assert.equal(I18n.detectInitialLang(null, "zh-CN"), "zh-CN");
	assert.equal(I18n.detectInitialLang("en", "zh-CN"), "en");
	assert.equal(I18n.formatDurationMinutes(75, "zh-CN"), "1 小时 15 分钟");
	assert.equal(I18n.formatDurationMinutes(61, "en"), "1 Hour & 1 Minute");
});

test("AmbientAudio: DSP noise generators stay bounded [-1,1], chime sequences valid, and fadeIn/fadeOut/volume=0 bugs fixed", () => {
	for (const type of ["noise", "pink", "brown", "rain"]) {
		const samples = AudioMod.generateNoiseSamples(type, 8192, 48000, 42);
		assert.equal(samples.length, 8192);
		let nonZero = false;
		for (let i = 0; i < samples.length; i++) {
			assert.ok(Number.isFinite(samples[i]) && samples[i] >= -1 && samples[i] <= 1);
			if (Math.abs(samples[i]) > 1e-4) nonZero = true;
		}
		assert.equal(nonZero, true, `${type} produced all-zero buffer`);
	}

	assert.equal(AudioMod.getChimeSequence("none").length, 0);
	assert.ok(AudioMod.getChimeSequence("chord").length >= 3);

	// Mock Web Audio API to test fadeIn/fadeOut race fix and volume=0 persistence
	class FakeAudioParam {
		constructor(v = 1) {
			this.value = v;
			this.events = [];
		}
		setValueAtTime(v, t) {
			this.value = v;
			this.events.push(["set", v, t]);
		}
		linearRampToValueAtTime(v, t) {
			this.value = v;
			this.events.push(["ramp", v, t]);
		}
		exponentialRampToValueAtTime(v, t) {
			this.value = v;
			this.events.push(["exp", v, t]);
		}
		cancelScheduledValues(t) {
			this.events.push(["cancel", t]);
		}
	}
	class FakeAudioContext {
		constructor() {
			this.sampleRate = 8000;
			this.currentTime = 1.0;
			this.state = "suspended";
			this.destination = {};
			this.resumed = false;
		}
		resume() {
			this.resumed = true;
			this.state = "running";
			return Promise.resolve();
		}
		createBuffer(ch, len) {
			const data = new Float32Array(len);
			return { getChannelData: () => data };
		}
		createBufferSource() {
			return {
				buffer: null,
				loop: false,
				started: false,
				stopped: false,
				connect() {},
				disconnect() {},
				start() { this.started = true; },
				stop() { this.stopped = true; },
			};
		}
		createGain() {
			return { gain: new FakeAudioParam(1), connect() {}, disconnect() {} };
		}
		createOscillator() {
			return {
				type: "sine",
				frequency: new FakeAudioParam(440),
				connect() {},
				start() {},
				stop() {},
			};
		}
	}

	const ctrl = new AudioMod.AmbientAudioController(FakeAudioContext);
	ctrl.setVolume(0);
	assert.equal(ctrl.volume, 0);
	ctrl.setVolume(50);
	ctrl.setNoiseType("rain", true);
	assert.equal(ctrl.running, true);
	assert.equal(ctrl.ctx.resumed, true);
	ctrl.fadeOut();
	assert.equal(ctrl.fadingOut, true);
	// Quick resume mid-fadeOut must reset fadingOut = false!
	ctrl.fadeIn();
	assert.equal(ctrl.fadingOut, false);
	assert.equal(ctrl.running, true);
	ctrl.toggleMute();
	assert.equal(ctrl.effectiveGain(), 0);
	ctrl.playChime("bell");
	ctrl.stopImmediate();
	assert.equal(ctrl.running, false);
});

test("worker.js uses wall-clock anchor and stops cleanly on completion", () => {
	let fakeNow = 100000;
	let tickFn = null;
	let cleared = false;
	const posted = [];
	const sandbox = {
		Date: { now: () => fakeNow },
		Math,
		Number,
		setInterval: (fn) => {
			tickFn = fn;
			return 1;
		},
		clearInterval: () => {
			cleared = true;
		},
		postMessage: (msg) => posted.push(msg),
		onmessage: null,
	};
	vm.createContext(sandbox);
	vm.runInContext(fs.readFileSync(path.join(ROOT_DIR, "worker.js"), "utf-8"), sandbox, {
		filename: "worker.js",
	});

	sandbox.onmessage({ data: { type: "start", t: 0, maxDuration: 10 } });
	assert.ok(typeof tickFn === "function");
	// Simulate 4.2s browser tab throttling jump -> worker catches up accurately to t=4
	fakeNow += 4200;
	tickFn();
	assert.equal(posted[0].t, 4);
	assert.equal(posted[0].running, true);
	// Simulate completion at 10.5s
	fakeNow += 6300;
	tickFn();
	assert.equal(posted[1].t, 10);
	assert.equal(posted[1].running, false);
	assert.equal(cleared, true);
});
