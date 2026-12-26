(function (root, factory) {
	if (typeof module === "object" && module.exports) {
		module.exports = factory();
	} else {
		root.TomodoroCore = factory();
	}
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
	"use strict";

	const PRESETS = {
		classic: { id: "classic", focus: 1500, short: 300, long: 900, longGap: 4 },
		deep: { id: "deep", focus: 3000, short: 600, long: 1200, longGap: 3 },
		sprint: { id: "sprint", focus: 900, short: 180, long: 600, longGap: 4 },
		study: { id: "study", focus: 2700, short: 600, long: 1500, longGap: 4 },
	};

	const DEFAULT_CONFIG = {
		focus: 1500,
		short: 300,
		long: 900,
		longGap: 4,
		dailyGoalMin: 120,
	};

	function clampInt(val, min, max, fallback) {
		const n = Number(val);
		if (!Number.isFinite(n)) return fallback;
		const rounded = Math.round(n);
		if (rounded < min) return min;
		if (rounded > max) return max;
		return rounded;
	}

	function clampConfig(raw) {
		const src = raw && typeof raw === "object" ? raw : {};
		return {
			focus: clampInt(src.focus, 60, 10800, DEFAULT_CONFIG.focus),
			short: clampInt(src.short, 60, 10800, DEFAULT_CONFIG.short),
			long: clampInt(src.long, 60, 10800, DEFAULT_CONFIG.long),
			longGap: clampInt(src.longGap, 1, 18, DEFAULT_CONFIG.longGap),
			dailyGoalMin: clampInt(src.dailyGoalMin, 10, 720, DEFAULT_CONFIG.dailyGoalMin),
		};
	}

	function detectPresetId(config) {
		const cfg = clampConfig(config);
		for (const key of Object.keys(PRESETS)) {
			const p = PRESETS[key];
			if (
				cfg.focus === p.focus &&
				cfg.short === p.short &&
				cfg.long === p.long &&
				cfg.longGap === p.longGap
			) {
				return key;
			}
		}
		return "custom";
	}

	function formatClock(totalSeconds) {
		const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
		const h = Math.floor(safe / 3600);
		const m = Math.floor((safe % 3600) / 60);
		const s = safe % 60;
		if (h > 0) {
			return (
				h.toString() +
				":" +
				m.toString().padStart(2, "0") +
				":" +
				s.toString().padStart(2, "0")
			);
		}
		return m.toString().padStart(2, "0") + ":" + s.toString().padStart(2, "0");
	}

	function computeElapsedSeconds(startedAtMs, baseElapsedSec, nowMs, maxDurationSec) {
		const base = Math.max(0, Number(baseElapsedSec) || 0);
		const delta = Math.max(0, (nowMs - startedAtMs) / 1000);
		const raw = Math.floor(base + delta);
		if (Number.isFinite(maxDurationSec) && maxDurationSec > 0) {
			return Math.min(raw, maxDurationSec);
		}
		return raw;
	}

	function advanceRoundState(roundInfo, config, autoStartFocus, autoStartBreak) {
		const cfg = clampConfig(config);
		const current = roundInfo && roundInfo.current ? roundInfo.current : "focus";
		const wasRunning = Boolean(roundInfo && roundInfo.running);
		const elapsedSec = Math.max(0, Math.floor(Number(roundInfo && roundInfo.t) || 0));
		let focusNum = clampInt(roundInfo && roundInfo.focusNum, 0, cfg.longGap, 1);

		let nextCurrent;
		let completedFocusSeconds = 0;

		if (current === "focus") {
			completedFocusSeconds = elapsedSec;
			if (focusNum >= cfg.longGap) {
				nextCurrent = "long";
				focusNum = 0;
			} else {
				nextCurrent = "short";
			}
		} else {
			nextCurrent = "focus";
			focusNum += 1;
		}

		let nextRunning = false;
		if (wasRunning) {
			nextRunning = nextCurrent === "focus" ? Boolean(autoStartFocus) : Boolean(autoStartBreak);
		}

		return {
			nextState: {
				t: 0,
				focusNum,
				current: nextCurrent,
				running: nextRunning,
			},
			finishedKind: current,
			completedFocusSeconds,
			shouldAutoStart: nextRunning,
		};
	}

	function toLocalDateKey(timestampMs) {
		const d = new Date(timestampMs);
		const y = d.getFullYear();
		const m = String(d.getMonth() + 1).padStart(2, "0");
		const day = String(d.getDate()).padStart(2, "0");
		return `${y}-${m}-${day}`;
	}

	function calculateTodayAndStreak(records, nowMs) {
		const now = Number.isFinite(nowMs) ? nowMs : Date.now();
		const todayStart = new Date(now);
		todayStart.setHours(0, 0, 0, 0);
		const todayStartMs = todayStart.getTime();
		const tomorrowStartMs = todayStartMs + 86400000;

		let todayMinutes = 0;
		let todayRounds = 0;
		const activeDayKeys = new Set();

		if (Array.isArray(records)) {
			for (let i = 0; i < records.length; i++) {
				const r = records[i];
				if (!r || typeof r.d !== "number" || typeof r.t !== "number" || r.t <= 0) continue;
				activeDayKeys.add(toLocalDateKey(r.d));
				if (r.d >= todayStartMs && r.d < tomorrowStartMs) {
					todayMinutes += r.t;
					todayRounds += 1;
				}
			}
		}

		let streak = 0;
		const cursor = new Date(todayStartMs);
		const todayKey = toLocalDateKey(todayStartMs);
		if (!activeDayKeys.has(todayKey)) {
			// Streak still holds if user focused yesterday and hasn't finished today's first round yet.
			cursor.setDate(cursor.getDate() - 1);
		}
		while (activeDayKeys.has(toLocalDateKey(cursor.getTime()))) {
			streak += 1;
			cursor.setDate(cursor.getDate() - 1);
		}

		return {
			todayMinutes,
			todayRounds,
			streak,
		};
	}

	return {
		PRESETS,
		DEFAULT_CONFIG,
		clampConfig,
		detectPresetId,
		formatClock,
		computeElapsedSeconds,
		advanceRoundState,
		toLocalDateKey,
		calculateTodayAndStreak,
	};
});
