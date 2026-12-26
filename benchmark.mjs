import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";

const require = createRequire(import.meta.url);
const Stats = require("./js/stats-core.js");
const AudioMod = require("./js/ambient-audio.js");

function median(arr) {
	const s = arr.slice().sort((a, b) => a - b);
	const m = Math.floor(s.length / 2);
	return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

// Exact upstream O(M * N) aggregation logic from original index.js lines 955-977
function upstreamAggregate(records, filteredTasks, days, nowMs) {
	const tt = nowMs - days * 24 * 60 * 60 * 1000;
	const rec = records.filter((r) => r.d >= tt && filteredTasks.has(r.n));
	const charts = [];
	let maxvalue = 0;
	let minRoundValue = 0;
	let maxRoundValue = 0;
	let totalValue = 0;
	const hourlyTimes = new Array(4).fill(0);
	const dayTimes = new Array(7).fill(0);
	const monthTimes = new Array(12).fill(0);

	for (const task of filteredTasks) {
		const chart = { t: 0, task, n: 0 };
		rec
			.filter((r) => r.n === task)
			.forEach((r) => {
				chart.t += r.t;
				totalValue += r.t;
				const d = new Date(r.d);
				hourlyTimes[Math.floor(d.getHours() / 6)] += r.t;
				dayTimes[d.getDay()] += r.t;
				monthTimes[d.getMonth()] += r.t;
				chart.n++;
				minRoundValue = minRoundValue === 0 ? r.t : Math.min(minRoundValue, r.t);
				maxRoundValue = Math.max(maxRoundValue, r.t);
			});
		maxvalue = Math.max(maxvalue, chart.t);
		charts.push(chart);
	}
	return { totalValue, roundCount: rec.length, maxvalue, minRoundValue, maxRoundValue, charts };
}

const nowMs = new Date(2026, 11, 27, 12, 0, 0).getTime();
const tasks = Array.from({ length: 60 }, (_, i) => `Task-${i}`);
const taskSet = new Set(tasks);
const records = [];
for (let i = 0; i < 20000; i++) {
	records.push({
		d: nowMs - ((i * 7919) % (365 * 86400000)),
		t: 15 + (i % 45),
		n: tasks[i % tasks.length],
	});
}

// Warmup
upstreamAggregate(records.slice(0, 500), taskSet, 365, nowMs);
Stats.aggregateStatistics(records.slice(0, 500), tasks, taskSet, "365", nowMs);

const beforeTimes = [];
const afterTimes = [];
let beforeCheck = 0;
let afterCheck = 0;

for (let r = 0; r < 5; r++) {
	const t0 = performance.now();
	const up = upstreamAggregate(records, taskSet, 365, nowMs);
	beforeTimes.push(performance.now() - t0);
	beforeCheck = up.totalValue;

	const t1 = performance.now();
	const nw = Stats.aggregateStatistics(records, tasks, taskSet, "365", nowMs);
	afterTimes.push(performance.now() - t1);
	afterCheck = nw.totalMinutes;
}

const bMed = median(beforeTimes);
const aMed = median(afterTimes);

// Benchmark DSP noise buffer generation (3s @ 48kHz = 144,000 samples)
const dspTimes = [];
for (let r = 0; r < 5; r++) {
	const t0 = performance.now();
	AudioMod.generateNoiseSamples("rain", 144000, 48000, 7);
	dspTimes.push(performance.now() - t0);
}

console.log(
	JSON.stringify(
		{
			recordsCount: records.length,
			tasksCount: tasks.length,
			totalsMatch: beforeCheck === afterCheck,
			totalMinutes: afterCheck,
			upstreamAggregateMedianMs: Number(bMed.toFixed(2)),
			optimizedAggregateMedianMs: Number(aMed.toFixed(2)),
			speedup: Number((bMed / aMed).toFixed(2)) + "x",
			rainDsp144kMedianMs: Number(median(dspTimes).toFixed(2)),
		},
		null,
		2
	)
);
