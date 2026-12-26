(function (root, factory) {
	if (typeof module === "object" && module.exports) {
		module.exports = factory();
	} else {
		root.TomodoroStats = factory();
	}
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
	"use strict";

	const TASK_PALETTE = [
		"#7aa2f7",
		"#f7768e",
		"#9ece6a",
		"#e0af68",
		"#bb9af7",
		"#7dcfff",
		"#ff9e64",
		"#2ac3de",
		"#c0caf5",
		"#73daca",
	];

	function getTaskColor(index) {
		return TASK_PALETTE[Math.abs(index) % TASK_PALETTE.length];
	}

	function hmstr(minutes) {
		const safe = Math.max(0, Math.round(Number(minutes) || 0));
		const h = Math.floor(safe / 60);
		const m = safe - h * 60;
		return h.toString().padStart(2, "0") + ":" + m.toString().padStart(2, "0");
	}

	function getPeriodRange(period, nowMs) {
		const now = Number.isFinite(nowMs) ? nowMs : Date.now();
		if (period === "all" || period === undefined || period === null) {
			return { startMs: -Infinity, endMs: Infinity };
		}
		const days = Number(period);
		if (!Number.isFinite(days)) {
			return { startMs: -Infinity, endMs: Infinity };
		}
		if (days === 0) {
			const start = new Date(now);
			start.setHours(0, 0, 0, 0);
			const startMs = start.getTime();
			return { startMs, endMs: startMs + 86400000 };
		}
		return { startMs: now - days * 86400000, endMs: Infinity };
	}

	function aggregateStatistics(records, tasks, filteredTaskSet, period, nowMs) {
		const allowedSet =
			filteredTaskSet instanceof Set
				? filteredTaskSet
				: new Set(Array.isArray(filteredTaskSet) ? filteredTaskSet : tasks || []);
		const { startMs, endMs } = getPeriodRange(period, nowMs);

		const taskStatsMap = new Map();
		const orderedTasks = Array.isArray(tasks) ? tasks : [];
		for (let i = 0; i < orderedTasks.length; i++) {
			const taskName = orderedTasks[i];
			if (allowedSet.has(taskName)) {
				taskStatsMap.set(taskName, { task: taskName, t: 0, n: 0, color: getTaskColor(i) });
			}
		}
		for (const taskName of allowedSet) {
			if (!taskStatsMap.has(taskName)) {
				taskStatsMap.set(taskName, {
					task: taskName,
					t: 0,
					n: 0,
					color: getTaskColor(taskStatsMap.size),
				});
			}
		}

		const hourlyTotals = [0, 0, 0, 0];
		const dailyTotals = [0, 0, 0, 0, 0, 0, 0];
		const monthlyTotals = new Array(12).fill(0);

		let totalMinutes = 0;
		let shortestMinutes = 0;
		let longestMinutes = 0;
		const filteredRecords = [];

		if (Array.isArray(records)) {
			for (let i = 0; i < records.length; i++) {
				const r = records[i];
				if (!r || typeof r.d !== "number" || typeof r.t !== "number" || typeof r.n !== "string") {
					continue;
				}
				if (r.d < startMs || r.d >= endMs || !allowedSet.has(r.n)) {
					continue;
				}

				filteredRecords.push(r);
				const dur = r.t;
				totalMinutes += dur;
				if (shortestMinutes === 0 || dur < shortestMinutes) {
					shortestMinutes = dur;
				}
				if (dur > longestMinutes) {
					longestMinutes = dur;
				}

				let entry = taskStatsMap.get(r.n);
				if (!entry) {
					entry = { task: r.n, t: 0, n: 0, color: getTaskColor(taskStatsMap.size) };
					taskStatsMap.set(r.n, entry);
				}
				entry.t += dur;
				entry.n += 1;

				const dt = new Date(r.d);
				hourlyTotals[Math.floor(dt.getHours() / 6)] += dur;
				dailyTotals[dt.getDay()] += dur;
				monthlyTotals[dt.getMonth()] += dur;
			}
		}

		const taskCharts = Array.from(taskStatsMap.values()).sort((a, b) => b.t - a.t);
		const maxTaskMinutes = taskCharts.length > 0 ? Math.max(1, taskCharts[0].t) : 1;

		let topHourIdx = 0;
		let topHourVal = -1;
		for (let i = 0; i < hourlyTotals.length; i++) {
			if (hourlyTotals[i] > topHourVal) {
				topHourVal = hourlyTotals[i];
				topHourIdx = i;
			}
		}

		let topDayIdx = 0;
		let topDayVal = -1;
		for (let i = 0; i < dailyTotals.length; i++) {
			if (dailyTotals[i] > topDayVal) {
				topDayVal = dailyTotals[i];
				topDayIdx = i;
			}
		}

		let topMonthIdx = 0;
		let topMonthVal = -1;
		for (let i = 0; i < monthlyTotals.length; i++) {
			if (monthlyTotals[i] > topMonthVal) {
				topMonthVal = monthlyTotals[i];
				topMonthIdx = i;
			}
		}

		const roundCount = filteredRecords.length;
		const avgMinutes = roundCount > 0 ? totalMinutes / roundCount : 0;

		return {
			totalMinutes,
			roundCount,
			avgMinutes,
			shortestMinutes,
			longestMinutes,
			maxTaskMinutes,
			taskCharts,
			hourlyTotals,
			dailyTotals,
			monthlyTotals,
			topHourIdx,
			topDayIdx,
			topMonthIdx,
			filteredRecords: filteredRecords.sort((a, b) => b.d - a.d),
		};
	}

	function buildPieSlicePath(startAngle, endAngle, isFullCircle, cx = 60, cy = 60, r = 50) {
		if (isFullCircle) {
			return `M${cx},${cy - r} A${r} ${r} 0 1 1 ${cx} ${cy + r} A${r} ${r} 0 1 1 ${cx} ${cy - r} z`;
		}
		const x1 = cx + Math.sin(startAngle) * r;
		const y1 = cy - Math.cos(startAngle) * r;
		const x2 = cx + Math.sin(endAngle) * r;
		const y2 = cy - Math.cos(endAngle) * r;
		const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
		return `M${cx},${cy} L${x1.toFixed(3)},${y1.toFixed(3)} A${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(3)} ${y2.toFixed(3)} L${cx},${cy} z`;
	}

	function escapeCsvCell(val) {
		const str = String(val === undefined || val === null ? "" : val);
		if (/[",\r\n]/.test(str)) {
			return `"${str.replace(/"/g, '""')}"`;
		}
		return str;
	}

	function exportRecordsCsv(records, options = {}) {
		const bom = options.bom !== false;
		const lines = ["timestamp_ms,iso_time,local_date,local_time,task,duration_minutes"];
		const sorted = Array.isArray(records) ? records.slice().sort((a, b) => a.d - b.d) : [];

		for (let i = 0; i < sorted.length; i++) {
			const r = sorted[i];
			if (!r || typeof r.d !== "number" || typeof r.t !== "number") continue;
			const dt = new Date(r.d);
			const localDate =
				dt.getFullYear() +
				"-" +
				String(dt.getMonth() + 1).padStart(2, "0") +
				"-" +
				String(dt.getDate()).padStart(2, "0");
			const localTime =
				String(dt.getHours()).padStart(2, "0") +
				":" +
				String(dt.getMinutes()).padStart(2, "0") +
				":" +
				String(dt.getSeconds()).padStart(2, "0");
			lines.push(
				[
					r.d,
					dt.toISOString(),
					localDate,
					localTime,
					escapeCsvCell(r.n || ""),
					Math.round(r.t),
				].join(",")
			);
		}
		const csv = lines.join("\r\n") + "\r\n";
		return bom ? "\uFEFF" + csv : csv;
	}

	function sanitizeTaskName(name) {
		if (typeof name !== "string") return "";
		return name.trim().slice(0, 40);
	}

	function normalizeBackupPayload(raw, existingTasks = []) {
		let rawRecords = [];
		let incomingTasks = [];
		let config = null;
		let settings = null;

		if (Array.isArray(raw)) {
			rawRecords = raw;
		} else if (raw && typeof raw === "object" && Array.isArray(raw.records)) {
			rawRecords = raw.records;
			if (Array.isArray(raw.tasks)) incomingTasks = raw.tasks;
			if (raw.config && typeof raw.config === "object") config = raw.config;
			if (raw.settings && typeof raw.settings === "object") settings = raw.settings;
		} else {
			throw new Error("Invalid Tomodoro backup payload");
		}

		const taskSet = new Set();
		const orderedTasks = [];
		const addTask = (name) => {
			const clean = sanitizeTaskName(name);
			if (clean && !taskSet.has(clean)) {
				taskSet.add(clean);
				orderedTasks.push(clean);
			}
			return clean;
		};

		if (Array.isArray(existingTasks)) {
			existingTasks.forEach(addTask);
		}
		incomingTasks.forEach(addTask);

		const recordMap = new Map();
		for (let i = 0; i < rawRecords.length; i++) {
			const item = rawRecords[i];
			if (!item || typeof item !== "object") continue;
			const d = Number(item.d);
			const t = Number(item.t);
			const rawName = sanitizeTaskName(item.n);
			if (!Number.isFinite(d) || !Number.isFinite(t) || t <= 0 || !rawName) continue;
			const n = addTask(rawName);
			recordMap.set(d, { t: Math.round(t), d: Math.round(d), n });
		}

		return {
			records: Array.from(recordMap.values()).sort((a, b) => a.d - b.d),
			tasks: orderedTasks,
			config,
			settings,
		};
	}

	function mergeBackupRecords(existingRecords, incomingRecords) {
		const byTimestamp = new Map();
		const pushAll = (list) => {
			if (!Array.isArray(list)) return;
			for (let i = 0; i < list.length; i++) {
				const r = list[i];
				if (!r || !Number.isFinite(r.d) || !Number.isFinite(r.t) || r.t <= 0) continue;
				const n = sanitizeTaskName(r.n);
				if (!n) continue;
				byTimestamp.set(Math.round(r.d), {
					t: Math.round(r.t),
					d: Math.round(r.d),
					n,
				});
			}
		};
		pushAll(existingRecords);
		pushAll(incomingRecords);
		return Array.from(byTimestamp.values()).sort((a, b) => a.d - b.d);
	}

	return {
		TASK_PALETTE,
		getTaskColor,
		hmstr,
		getPeriodRange,
		aggregateStatistics,
		buildPieSlicePath,
		exportRecordsCsv,
		sanitizeTaskName,
		normalizeBackupPayload,
		mergeBackupRecords,
	};
});
