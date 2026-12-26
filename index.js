(function () {
	"use strict";

	const I18n = globalThis.TomodoroI18n;
	const Core = globalThis.TomodoroCore;
	const Stats = globalThis.TomodoroStats;
	const Themes = globalThis.TomodoroThemes;
	const AudioMod = globalThis.TomodoroAudio;

	if ("serviceWorker" in navigator && (location.protocol === "https:" || location.protocol === "http:")) {
		navigator.serviceWorker.register("./sw.js").catch(() => {});
	}

	// Timer Worker with automatic wall-clock fallback for file:// opens
	function createTimerRunner(onTick) {
		let worker = null;
		let fallbackId = null;
		let fallbackStart = 0;
		let fallbackMax = 0;
		let fallbackLast = -1;

		try {
			worker = new Worker("./worker.js");
			worker.addEventListener("message", (e) => {
				onTick(e.data);
			});
			worker.addEventListener("error", () => {
				try { worker.terminate(); } catch (_) {}
				worker = null;
			});
		} catch (_) {
			worker = null;
		}

		return {
			start(baseT, maxDuration) {
				if (worker) {
					worker.postMessage({ type: "start", t: baseT, maxDuration });
					return;
				}
				if (fallbackId !== null) clearInterval(fallbackId);
				fallbackMax = Math.max(1, Math.floor(maxDuration));
				fallbackStart = Date.now() - Math.max(0, Math.floor(baseT)) * 1000;
				fallbackLast = Math.floor(baseT);
				fallbackId = setInterval(() => {
					const elapsed = Math.floor((Date.now() - fallbackStart) / 1000);
					if (elapsed >= fallbackMax) {
						clearInterval(fallbackId);
						fallbackId = null;
						onTick({ t: fallbackMax, running: false });
						return;
					}
					if (elapsed > fallbackLast) {
						fallbackLast = elapsed;
						onTick({ t: elapsed, running: true });
					}
				}, 250);
			},
			stop() {
				if (worker) {
					worker.postMessage({ type: "stop" });
				}
				if (fallbackId !== null) {
					clearInterval(fallbackId);
					fallbackId = null;
				}
			},
		};
	}

	const root = document.documentElement;
	const mainel = document.getElementById("main");
	const statisticsDiv = document.getElementById("statistics");
	const menu = document.getElementById("menu");
	const manageTasks = document.getElementById("managetasks");

	const timediv = document.getElementById("time");
	const timerEl = document.getElementById("timer");
	const roundnoDiv = document.getElementById("roundno");
	const pauseplaybtn = document.getElementById("pauseplay");
	const progress = document.getElementById("progress");
	const nextbtn = document.getElementById("next");
	const menubtn = document.getElementById("menubtn");
	const taskSelect = document.getElementById("task-select");
	const goalPill = document.getElementById("goal-pill");
	const sessionNoteInput = document.getElementById("session-note");
	const langBtn = document.getElementById("lang-btn");
	const langSelect = document.getElementById("lang-select");
	const zenBtn = document.getElementById("zen-btn");
	const toastEl = document.getElementById("toast");

	const volumeContainer = document.getElementById("slider-container");
	const volumeSlider = document.getElementById("volume-slider");
	const volumeValue = document.getElementById("volume-value");
	const volumeButton = document.getElementById("volume-button");

	const timerInputs = {
		focus: document.getElementById("focus-input"),
		short: document.getElementById("short-input"),
		long: document.getElementById("long-input"),
		rounds: document.getElementById("rounds-input"),
		goal: document.getElementById("goal-input"),
	};

	const colorsDiv = document.getElementById("colors");
	const customAccentPicker = document.getElementById("custom-accent-picker");
	const resetCustomAccentBtn = document.getElementById("reset-custom-accent");

	let lang = I18n.detectInitialLang(localStorage.getItem("pomo-lang"), navigator.language);
	let viewState = "timer";
	let pipActive = false;
	let toastTimer = null;

	function tr(key, vars) {
		return I18n.t(lang, key, vars);
	}

	function showToast(msg) {
		if (!toastEl) return;
		toastEl.textContent = msg;
		toastEl.classList.add("show");
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			toastEl.classList.remove("show");
		}, 2600);
	}

	// Config & State
	let config = Object.assign({}, Core.DEFAULT_CONFIG);
	if (localStorage.getItem("pomo-config")) {
		try {
			config = Core.clampConfig(JSON.parse(localStorage.getItem("pomo-config")));
		} catch (_) {
			config = Object.assign({}, Core.DEFAULT_CONFIG);
		}
	}

	let roundInfo = {
		t: 0,
		focusNum: 1,
		current: "focus",
		running: false,
	};

	let tasks = [tr("defaultTask")];
	let selectedTask = tasks[0];
	let filteredTasks = new Set();
	let allRecordsCache = [];
	let db = null;

	// Audio setup
	const audioCtrl = new AudioMod.AmbientAudioController();
	const storedAudioType = localStorage.getItem("pomo-audio-type") || "disabled";
	audioCtrl.noiseType = AudioMod.NOISE_TYPES.includes(storedAudioType) ? storedAudioType : "disabled";
	const storedChimeType = localStorage.getItem("pomo-chime-type") || "bell";
	audioCtrl.chimeType = AudioMod.CHIME_TYPES.includes(storedChimeType) ? storedChimeType : "bell";
	const rawVol = localStorage.getItem("pomo-audio-volume");
	if (rawVol !== null) {
		const parsedVol = parseFloat(rawVol);
		if (Number.isFinite(parsedVol)) {
			audioCtrl.setVolume(parsedVol);
		}
	}
	audioCtrl.muted = localStorage.getItem("pomo-audio-muted") === "true";

	const audioSelect = document.getElementById("audio-select");
	const chimeSelect = document.getElementById("chime-select");
	audioSelect.value = audioCtrl.noiseType;
	chimeSelect.value = audioCtrl.chimeType;

	function updateVolumeUi() {
		if (audioCtrl.noiseType !== "disabled") {
			volumeContainer.classList.remove("disabled");
		} else {
			volumeContainer.classList.add("disabled");
		}
		if (audioCtrl.muted || audioCtrl.volume === 0) {
			volumeContainer.classList.add("muted");
		} else {
			volumeContainer.classList.remove("muted");
		}
		volumeValue.textContent = Math.round(audioCtrl.volume);
		volumeSlider.value = audioCtrl.volume;
	}
	updateVolumeUi();

	audioSelect.addEventListener("change", () => {
		const shouldPlay = roundInfo.running && roundInfo.current === "focus";
		audioCtrl.setNoiseType(audioSelect.value, shouldPlay);
		localStorage.setItem("pomo-audio-type", audioCtrl.noiseType);
		updateVolumeUi();
	});

	chimeSelect.addEventListener("change", () => {
		audioCtrl.chimeType = AudioMod.CHIME_TYPES.includes(chimeSelect.value) ? chimeSelect.value : "bell";
		localStorage.setItem("pomo-chime-type", audioCtrl.chimeType);
	});

	document.getElementById("preview-chime-btn").addEventListener("click", () => {
		audioCtrl.playChime(audioCtrl.chimeType === "none" ? "bell" : audioCtrl.chimeType);
	});

	volumeSlider.addEventListener("input", () => {
		audioCtrl.muted = false;
		audioCtrl.setVolume(parseFloat(volumeSlider.value));
		localStorage.setItem("pomo-audio-volume", String(audioCtrl.volume));
		localStorage.setItem("pomo-audio-muted", "false");
		updateVolumeUi();
	});

	volumeButton.addEventListener("click", () => {
		audioCtrl.toggleMute();
		localStorage.setItem("pomo-audio-muted", String(audioCtrl.muted));
		updateVolumeUi();
	});

	// Session note persistence
	if (localStorage.getItem("pomo-session-note")) {
		sessionNoteInput.value = localStorage.getItem("pomo-session-note");
	}
	sessionNoteInput.addEventListener("input", () => {
		localStorage.setItem("pomo-session-note", sessionNoteInput.value);
	});

	// Notifications
	let notificationEnabled = true;
	let notificationSilent = false;
	let notification = null;
	const notifSelect = document.getElementById("notif-select");

	function setNotif(pomoNotif) {
		if (pomoNotif === "disabled") {
			notificationEnabled = false;
		} else if (pomoNotif === "silent") {
			notificationEnabled = true;
			notificationSilent = true;
		} else {
			notificationEnabled = true;
			notificationSilent = false;
		}
		notifSelect.value = pomoNotif;
	}
	if (localStorage.getItem("pomo-notif")) {
		setNotif(localStorage.getItem("pomo-notif"));
	}
	notifSelect.addEventListener("change", function () {
		setNotif(this.value);
		localStorage.setItem("pomo-notif", this.value);
	});

	function notify(title, message) {
		if (!notificationEnabled || !("Notification" in window)) return;
		if (Notification.permission === "granted") {
			try {
				if (notification) notification.close();
				notification = new Notification(title, {
					body: message,
					icon: "./icons/icon192.png",
					silent: notificationSilent,
				});
			} catch (_) {}
		} else if (Notification.permission !== "denied") {
			Notification.requestPermission().then((permission) => {
				if (permission === "granted") {
					try {
						notification = new Notification(title, {
							body: message,
							icon: "./icons/icon192.png",
							silent: notificationSilent,
						});
					} catch (_) {}
				}
			}).catch(() => {});
		}
	}

	// Autostart
	let autoStartFocusRounds = true;
	let autoStartBreakRounds = true;
	const autoStartFocusSelect = document.getElementById("auto-start-focus");
	const autoStartBreakSelect = document.getElementById("auto-start-break");

	if (localStorage.getItem("pomo-auto-start-focus")) {
		autoStartFocusRounds = localStorage.getItem("pomo-auto-start-focus") === "true";
	}
	if (localStorage.getItem("pomo-auto-start-break")) {
		autoStartBreakRounds = localStorage.getItem("pomo-auto-start-break") === "true";
	}
	autoStartFocusSelect.value = autoStartFocusRounds ? "true" : "false";
	autoStartBreakSelect.value = autoStartBreakRounds ? "true" : "false";

	autoStartFocusSelect.addEventListener("change", function () {
		autoStartFocusRounds = this.value === "true";
		localStorage.setItem("pomo-auto-start-focus", this.value);
	});
	autoStartBreakSelect.addEventListener("change", function () {
		autoStartBreakRounds = this.value === "true";
		localStorage.setItem("pomo-auto-start-break", this.value);
	});

	// Timer Core
	const timerRunner = createTimerRunner((data) => {
		roundInfo.t = data.t;
		setTime();
		if (!data.running) {
			nextRound();
		}
	});

	function getStatusLabel(kind) {
		if (kind === "short") return tr("statusShort");
		if (kind === "long") return tr("statusLong");
		return tr("statusFocus");
	}

	function getRoundName(kind) {
		if (kind === "short") return tr("nameShort");
		if (kind === "long") return tr("nameLong");
		return tr("nameFocus");
	}

	function syncPresetPills() {
		const activeId = Core.detectPresetId(config);
		document.querySelectorAll(".preset-pill").forEach((btn) => {
			btn.classList.toggle("active", btn.dataset.preset === activeId);
		});
	}

	function updateGoalPill() {
		const summary = Core.calculateTodayAndStreak(allRecordsCache, Date.now());
		goalPill.textContent = tr("todayGoalPill", {
			minutes: summary.todayMinutes,
			goal: config.dailyGoalMin,
			rounds: summary.todayRounds,
			streak: summary.streak,
		});
	}

	function setTime() {
		const maxSec = config[roundInfo.current] || config.focus;
		const seconds = maxSec - roundInfo.t;
		if (seconds < 0) {
			nextRound();
			return;
		}
		const timestr = Core.formatClock(seconds);
		timediv.textContent = timestr;
		document.title = `${timestr} ${getRoundName(roundInfo.current)} - Tomodoro`;
		progress.style.strokeDashoffset = (roundInfo.t / maxSec) * 100;
		if (pipActive) loop();
	}

	function nextRound() {
		const result = Core.advanceRoundState(roundInfo, config, autoStartFocusRounds, autoStartBreakRounds);
		if (result.finishedKind === "focus") {
			audioCtrl.fadeOut();
			if (result.completedFocusSeconds > 0) {
				focusEnd(result.completedFocusSeconds);
			}
		}

		const wasRunning = roundInfo.running;
		roundInfo = result.nextState;
		roundnoDiv.textContent = roundInfo.focusNum + "/" + config.longGap;
		timerEl.className = "t-" + roundInfo.current;
		setTime();

		if (wasRunning && !roundInfo.running) {
			timerRunner.stop();
			pauseplaybtn.title = tr("startTimer");
			pauseplaybtn.className = "paused";
		} else if (roundInfo.running) {
			if (roundInfo.current === "focus" && audioCtrl.noiseType !== "disabled") {
				audioCtrl.fadeIn();
			}
			timerRunner.start(0, config[roundInfo.current]);
		}

		if (wasRunning) {
			audioCtrl.playChime();
			const finishedLabel = getRoundName(result.finishedKind);
			const nextMinutes = Math.round(config[roundInfo.current] / 60);
			const body =
				roundInfo.current === "focus"
					? tr("notifyBeginFocus", { minutes: nextMinutes })
					: tr("notifyBeginBreak", { minutes: nextMinutes, kind: getRoundName(roundInfo.current) });
			notify(tr("notifyComplete", { kind: finishedLabel }), body);
		}
	}

	function pauseplay() {
		if (roundInfo.running) {
			if (roundInfo.current === "focus") {
				audioCtrl.fadeOut();
			}
			timerRunner.stop();
			roundInfo.running = false;
			pauseplaybtn.title = tr("startTimer");
			pauseplaybtn.className = "paused";
		} else {
			if (roundInfo.current === "focus" && audioCtrl.noiseType !== "disabled") {
				audioCtrl.fadeIn();
			}
			timerRunner.start(roundInfo.t, config[roundInfo.current]);
			roundInfo.running = true;
			pauseplaybtn.title = tr("pauseTimer");
			pauseplaybtn.className = "playing";
		}
		if (pipActive) loop();
	}

	pauseplaybtn.addEventListener("click", pauseplay);
	nextbtn.addEventListener("click", nextRound);
	document.getElementById("resetround").addEventListener("click", () => {
		if (roundInfo.running) pauseplay();
		roundInfo.t = 0;
		setTime();
	});

	// Preset buttons
	document.querySelectorAll(".preset-pill").forEach((btn) => {
		btn.addEventListener("click", () => {
			applyPreset(btn.dataset.preset);
		});
	});

	function applyPreset(presetId) {
		const p = Core.PRESETS[presetId];
		if (!p) return;
		if (roundInfo.running) pauseplay();
		config = Core.clampConfig(Object.assign({}, config, {
			focus: p.focus,
			short: p.short,
			long: p.long,
			longGap: p.longGap,
		}));
		roundInfo.t = 0;
		roundInfo.current = "focus";
		roundInfo.focusNum = 1;
		timerEl.className = "t-focus";
		roundnoDiv.textContent = roundInfo.focusNum + "/" + config.longGap;
		syncTimerInputs();
		saveConfig();
		showToast(tr("preset" + presetId.charAt(0).toUpperCase() + presetId.slice(1)));
	}

	// Zen Mode
	zenBtn.addEventListener("click", () => {
		document.body.classList.toggle("zen-mode");
	});

	// Keyboard Shortcuts
	document.addEventListener("keydown", (event) => {
		if (event.isComposing || event.keyCode === 229) return;
		const tag = document.activeElement && document.activeElement.tagName;
		const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

		if (event.key === "Escape") {
			if (document.body.classList.contains("zen-mode")) {
				document.body.classList.remove("zen-mode");
				return;
			}
			if (viewState === "menu") menubtn.click();
			else if (viewState === "statistics") document.getElementById("closestats").click();
			else if (viewState === "tasks") document.getElementById("closetasks").click();
			return;
		}

		if (isTyping || viewState !== "timer") return;

		if (event.code === "Space") {
			event.preventDefault();
			pauseplay();
		} else if (event.key === "n" || event.key === "N") {
			nextRound();
		} else if (event.key === "r" || event.key === "R") {
			document.getElementById("resetround").click();
		} else if (event.key === "m" || event.key === "M") {
			volumeButton.click();
		} else if (event.key === "p" || event.key === "P") {
			document.getElementById("popupbtn").click();
		} else if (event.key === "f" || event.key === "F") {
			document.body.classList.toggle("zen-mode");
		} else if (event.key === "1") applyPreset("classic");
		else if (event.key === "2") applyPreset("deep");
		else if (event.key === "3") applyPreset("sprint");
		else if (event.key === "4") applyPreset("study");
	});

	// View switching
	const animations = {
		out: [
			{ opacity: "1", transform: "translateY(0)" },
			{ opacity: "0", transform: "translateY(40px)" },
		],
		in: [
			{ opacity: "0", transform: "translateY(40px)" },
			{ opacity: "1", transform: "translateY(0)" },
		],
		animoptions: { duration: 180, fill: "forwards" },
	};
	let lastanim = null;

	function animatePanel(panel, show, onDone) {
		if (lastanim) lastanim.cancel();
		if (typeof panel.animate !== "function") {
			panel.style.display = show ? "flex" : "none";
			mainel.style.display = show ? "none" : "flex";
			if (onDone) onDone();
			return;
		}
		if (show) {
			panel.style.display = "flex";
			panel.scroll({ top: 0 });
			lastanim = panel.animate(animations.in, animations.animoptions);
			lastanim.onfinish = () => {
				mainel.style.display = "none";
				if (onDone) onDone();
			};
		} else {
			mainel.style.display = "flex";
			lastanim = panel.animate(animations.out, animations.animoptions);
			lastanim.onfinish = () => {
				panel.style.display = "none";
				if (onDone) onDone();
			};
		}
	}

	menubtn.addEventListener("click", () => {
		if (viewState === "menu") {
			menubtn.title = tr("openSettings");
			menubtn.classList.remove("cross");
			viewState = "timer";
			animatePanel(menu, false);
		} else if (viewState === "timer") {
			menubtn.classList.add("cross");
			menubtn.title = tr("closeSettings");
			viewState = "menu";
			animatePanel(menu, true);
		}
	});

	document.getElementById("managetaskbtn").addEventListener("click", () => {
		if (viewState !== "timer") return;
		viewState = "tasks";
		refreshTaskListBadges();
		animatePanel(manageTasks, true);
	});
	document.getElementById("closetasks").addEventListener("click", () => {
		if (viewState !== "tasks") return;
		viewState = "timer";
		animatePanel(manageTasks, false);
	});

	document.getElementById("statbtn").addEventListener("click", () => {
		if (viewState !== "timer") return;
		viewState = "statistics";
		animatePanel(statisticsDiv, true, () => loadStatistics());
	});
	document.getElementById("closestats").addEventListener("click", () => {
		if (viewState !== "statistics") return;
		viewState = "timer";
		animatePanel(statisticsDiv, false);
	});

	// IndexedDB & Tasks & Statistics
	const taskContainer = document.getElementById("task-container");
	const filterContainer = document.getElementById("filters");
	const statTimeSelect = document.getElementById("stat-time-select");
	const allCheckbox = document.getElementById("all");
	const pieCardContainer = document.getElementById("pie-card-container");
	const timeSpentChart = document.getElementById("timespent");
	const noTaskTitle = document.getElementById("no-task-title");

	const hourlyNames = ["0-6", "6-12", "12-18", "18-24"];
	const hourlyBars = hourlyNames.map((d) => document.getElementById("hourly-" + d));
	const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
	const dayBars = dayNames.map((d) => document.getElementById("day-" + d));
	const monthNames = [
		"january", "february", "march", "april", "may", "june",
		"july", "august", "september", "october", "november", "december",
	];
	const monthBars = monthNames.map((d) => document.getElementById("month-" + d));

	const pieSVG = document.querySelector("#pie svg");
	const statSummaryEl = document.getElementById("stat-summary");
	const remarkHourly = document.getElementById("remark-hourly");
	const remarkMonthly = document.getElementById("remark-monthly");
	const remarkDaily = document.getElementById("remark-daily");
	const roundEntries = document.getElementById("round-entries");

	let taskBars = {};
	let pieCards = {};
	let taskRows = {};

	function saveTasks() {
		localStorage.setItem("pomo-tasks", JSON.stringify(tasks));
	}

	function openDatabase() {
		return new Promise((resolve) => {
			if (!("indexedDB" in window)) {
				resolve(null);
				return;
			}
			const req = indexedDB.open("pomo-db", 1);
			req.onupgradeneeded = (ev) => {
				const database = ev.target.result;
				if (!database.objectStoreNames.contains("records")) {
					const store = database.createObjectStore("records", { keyPath: "d" });
					store.createIndex("task", "n", { unique: false });
				}
			};
			req.onsuccess = (ev) => resolve(ev.target.result);
			req.onerror = () => resolve(null);
		});
	}

	function fetchAllRecordsFromDb() {
		if (!db) return Promise.resolve(allRecordsCache.slice());
		return new Promise((resolve) => {
			const tx = db.transaction("records", "readonly").objectStore("records").getAll();
			tx.onsuccess = () => {
				allRecordsCache = Array.isArray(tx.result) ? tx.result : [];
				resolve(allRecordsCache);
			};
			tx.onerror = () => resolve(allRecordsCache.slice());
		});
	}

	function saveRecord(record) {
		allRecordsCache.push(record);
		updateGoalPill();
		if (!db) return;
		try {
			db.transaction("records", "readwrite").objectStore("records").put(record);
		} catch (_) {}
	}

	function deleteRecordsForTask(taskName) {
		allRecordsCache = allRecordsCache.filter((r) => r.n !== taskName);
		updateGoalPill();
		if (!db) return;
		const req = db
			.transaction("records", "readwrite")
			.objectStore("records")
			.index("task")
			.openCursor(IDBKeyRange.only(taskName));
		req.onsuccess = (ev) => {
			const cursor = ev.target.result;
			if (cursor) {
				cursor.delete();
				cursor.continue();
			}
		};
	}

	function renameRecordsForTask(oldName, newName) {
		allRecordsCache.forEach((r) => {
			if (r.n === oldName) r.n = newName;
		});
		if (!db) return;
		const req = db
			.transaction("records", "readwrite")
			.objectStore("records")
			.index("task")
			.openCursor(IDBKeyRange.only(oldName));
		req.onsuccess = (ev) => {
			const cursor = ev.target.result;
			if (cursor) {
				const val = cursor.value;
				val.n = newName;
				cursor.update(val);
				cursor.continue();
			}
		};
	}

	function deleteRecordByTimestamp(d) {
		allRecordsCache = allRecordsCache.filter((r) => r.d !== d);
		updateGoalPill();
		if (!db) return;
		db.transaction("records", "readwrite").objectStore("records").delete(d);
	}

	function focusEnd(elapsedSeconds) {
		const minutes = Math.round(elapsedSeconds / 60);
		if (minutes <= 0) return;
		const taskName = tasks.includes(selectedTask) ? selectedTask : (tasks[0] || tr("defaultTask"));
		if (!tasks.includes(taskName)) {
			tasks.push(taskName);
			createTaskEl(taskName);
			saveTasks();
			noTaskManager();
		}
		// Prevent duplicate ms key collision
		let ts = Date.now();
		while (allRecordsCache.some((r) => r.d === ts)) {
			ts += 1;
		}
		saveRecord({ t: minutes, d: ts, n: taskName });
	}

	function noTaskManager() {
		if (tasks.length === 0) {
			taskSelect.style.display = "none";
			noTaskTitle.style.display = "block";
		} else {
			taskSelect.style.display = "initial";
			noTaskTitle.style.display = "none";
		}
	}

	function refreshTaskListBadges() {
		const totals = new Map();
		for (let i = 0; i < allRecordsCache.length; i++) {
			const r = allRecordsCache[i];
			totals.set(r.n, (totals.get(r.n) || 0) + (r.t || 0));
		}
		for (const name of Object.keys(taskRows)) {
			const row = taskRows[name];
			row.classList.toggle("active-task", name === selectedTask);
			const badge = row.querySelector(".task-badge");
			if (badge) {
				badge.textContent = tr("taskTotalLabel", {
					duration: I18n.formatDurationMinutes(totals.get(name) || 0, lang),
				});
			}
		}
	}

	function pieCardGenerator(task, color) {
		const el = document.createElement("div");
		el.className = "pie-card";
		el.style.borderLeftColor = color;
		const pieName = document.createElement("div");
		pieName.className = "pie-card-name";
		pieName.textContent = task;
		el.appendChild(pieName);
		const timeHolder = document.createElement("div");
		const text = document.createElement("span");
		text.textContent = tr("timeSpentLabel");
		const timeSpan = document.createElement("span");
		timeSpan.className = "pie-card-time";
		const ee = document.createElement("div");
		ee.className = "pie-card-time-div";
		const totaltime = document.createElement("span");
		totaltime.className = "pie-card-time-text";
		ee.append(document.createTextNode("("), totaltime, document.createTextNode(")"));
		const roundno = document.createElement("div");
		roundno.className = "pie-card-rounds";
		const roundLabel = document.createElement("span");
		roundLabel.className = "pie-card-rounds-label";
		roundLabel.textContent = tr("roundsCountLabel");
		const roundnospan = document.createElement("span");
		roundnospan.className = "pie-card-rounds-span";
		roundno.append(roundLabel, roundnospan);
		timeHolder.append(text, timeSpan, ee, roundno);
		el.appendChild(timeHolder);
		return el;
	}

	function barGenerator(task, color) {
		const taskBarContainer = document.createElement("div");
		taskBarContainer.className = "task-bar-container";
		const legend = document.createElement("div");
		legend.className = "legend";
		legend.textContent = task;
		const barContainer = document.createElement("div");
		barContainer.className = "bar-container";
		const bar = document.createElement("div");
		bar.className = "bar";
		bar.style.backgroundColor = color;
		barContainer.appendChild(bar);
		const tooltip = document.createElement("div");
		tooltip.className = "tooltip";
		tooltip.textContent = task;
		const valueEl = document.createElement("div");
		valueEl.className = "stat-value";
		bar.append(tooltip, valueEl);
		taskBarContainer.append(legend, barContainer);
		taskBarContainer.dataset.task = task;
		return taskBarContainer;
	}

	function rebuildAllTaskDom() {
		taskSelect.innerHTML = "";
		taskContainer.innerHTML = "";
		timeSpentChart.innerHTML = "";
		pieCardContainer.innerHTML = "";
		// Keep "all" chip as first child
		while (filterContainer.children.length > 1) {
			filterContainer.removeChild(filterContainer.lastChild);
		}
		taskBars = {};
		pieCards = {};
		taskRows = {};
		filteredTasks = new Set(tasks);
		allCheckbox.checked = true;
		tasks.forEach((task) => createTaskEl(task));
		if (tasks.includes(selectedTask)) {
			taskSelect.value = selectedTask;
		} else if (tasks.length > 0) {
			selectedTask = tasks[0];
			taskSelect.value = selectedTask;
		}
		noTaskManager();
		refreshTaskListBadges();
	}

	function createTaskEl(task) {
		const idx = Math.max(0, tasks.indexOf(task));
		const color = Stats.getTaskColor(idx);
		filteredTasks.add(task);

		const op = document.createElement("option");
		op.value = task;
		op.textContent = task;
		taskSelect.appendChild(op);

		const tel = document.createElement("div");
		tel.className = "task";
		if (task === selectedTask) tel.classList.add("active-task");

		const tname = document.createElement("div");
		tname.className = "task-name";
		tname.textContent = task;

		const badge = document.createElement("span");
		badge.className = "task-badge";

		const useBtn = document.createElement("button");
		useBtn.type = "button";
		useBtn.className = "task-action-btn";
		useBtn.textContent = tr("btnUseTask");
		useBtn.addEventListener("click", () => {
			selectedTask = task;
			taskSelect.value = task;
			localStorage.setItem("pomo-selected-task", selectedTask);
			refreshTaskListBadges();
			showToast(task);
		});

		const renameBtn = document.createElement("button");
		renameBtn.type = "button";
		renameBtn.className = "task-action-btn";
		renameBtn.textContent = tr("btnRename");
		renameBtn.addEventListener("click", () => {
			const nextRaw = prompt(tr("renamePrompt"), task);
			if (nextRaw === null) return;
			const nextName = Stats.sanitizeTaskName(nextRaw);
			if (!nextName) {
				alert(tr("emptyTaskAlert"));
				return;
			}
			if (nextName !== task && tasks.includes(nextName)) {
				alert(tr("dupTaskAlert"));
				return;
			}
			if (nextName === task) return;
			const pos = tasks.indexOf(task);
			if (pos >= 0) tasks[pos] = nextName;
			if (selectedTask === task) {
				selectedTask = nextName;
				localStorage.setItem("pomo-selected-task", selectedTask);
			}
			renameRecordsForTask(task, nextName);
			saveTasks();
			rebuildAllTaskDom();
		});

		const tdel = document.createElement("button");
		tdel.type = "button";
		tdel.className = "task-delete-btn crossbtn";
		tdel.title = tr("btnDelete");
		tdel.addEventListener("click", () => {
			if (!confirm(tr("deleteTaskConfirm", { task }))) return;
			const pos = tasks.indexOf(task);
			if (pos >= 0) tasks.splice(pos, 1);
			if (selectedTask === task) {
				selectedTask = tasks.length > 0 ? tasks[0] : "";
				localStorage.setItem("pomo-selected-task", selectedTask);
			}
			deleteRecordsForTask(task);
			saveTasks();
			rebuildAllTaskDom();
		});

		tel.append(tname, badge, useBtn, renameBtn, tdel);
		taskRows[task] = tel;
		taskContainer.appendChild(tel);

		const chip = document.createElement("label");
		chip.className = "task-chip";
		const chipCheckbox = document.createElement("input");
		chipCheckbox.className = "task-checkbox";
		chipCheckbox.type = "checkbox";
		chipCheckbox.checked = true;
		const namespan = document.createElement("span");
		namespan.className = "chip-task-name";
		namespan.textContent = task;
		chip.append(chipCheckbox, namespan);
		filterContainer.appendChild(chip);

		taskBars[task] = barGenerator(task, color);
		timeSpentChart.appendChild(taskBars[task]);
		pieCards[task] = pieCardGenerator(task, color);
		pieCardContainer.appendChild(pieCards[task]);

		chipCheckbox.addEventListener("change", function () {
			if (this.checked) {
				filteredTasks.add(task);
				taskBars[task].style.display = "flex";
				pieCards[task].style.display = "block";
				if (filteredTasks.size === tasks.length) allCheckbox.checked = true;
			} else {
				filteredTasks.delete(task);
				taskBars[task].style.display = "none";
				pieCards[task].style.display = "none";
				if (filteredTasks.size < tasks.length) allCheckbox.checked = false;
			}
			loadStatistics();
		});
	}

	function roundEntryGen(entry) {
		const dtFormatter = new Intl.DateTimeFormat(lang === "zh-CN" ? "zh-CN" : "en-US", {
			dateStyle: "medium",
			timeStyle: "short",
		});
		const roundEntry = document.createElement("div");
		roundEntry.className = "round-entry";
		const roundEntryName = document.createElement("div");
		roundEntryName.className = "round-entry-name";
		roundEntryName.textContent = entry.n;
		const roundEntryDuration = document.createElement("div");
		roundEntryDuration.className = "round-entry-duration";
		roundEntryDuration.textContent = I18n.formatDurationMinutes(entry.t, lang);
		const roundEntryTime = document.createElement("div");
		roundEntryTime.className = "round-entry-time";
		roundEntryTime.textContent = dtFormatter.format(entry.d);
		const entryDelete = document.createElement("button");
		entryDelete.className = "entry-delete";
		entryDelete.textContent = tr("btnDelete");
		entryDelete.addEventListener("click", () => {
			if (!confirm(tr("deleteRecordConfirm"))) return;
			deleteRecordByTimestamp(entry.d);
			roundEntry.remove();
			loadStatistics(false);
		});
		roundEntry.append(roundEntryName, roundEntryDuration, roundEntryTime, entryDelete);
		return roundEntry;
	}

	function pathPointerEnter(ev) {
		const el = pieCards[ev.target.dataset.task];
		if (!el) return;
		if (!ev.target.dataset.circle) {
			const a = parseFloat(ev.target.dataset.normal);
			ev.target.style.transform = `translate(${Math.sin(a) * 5}px, ${-Math.cos(a) * 5}px)`;
		}
		pieCardContainer.scrollTo({ left: el.offsetLeft, top: el.offsetTop, behavior: "smooth" });
		el.classList.add("pie-card-active");
	}

	function pathPointerLeave(ev) {
		const el = pieCards[ev.target.dataset.task];
		ev.target.style.transform = "translate(0px, 0px)";
		if (el) el.classList.remove("pie-card-active");
	}

	async function loadStatistics(updateEntryCards = true) {
		await fetchAllRecordsFromDb();
		const agg = Stats.aggregateStatistics(
			allRecordsCache,
			tasks,
			filteredTasks,
			statTimeSelect.value,
			Date.now()
		);
		const todaySummary = Core.calculateTodayAndStreak(allRecordsCache, Date.now());

		statSummaryEl.textContent = tr("summaryTemplate", {
			total: I18n.formatDurationMinutes(agg.totalMinutes, lang),
			rounds: agg.roundCount,
			avg: I18n.formatDurationMinutes(agg.avgMinutes, lang),
			shortest: I18n.formatDurationMinutes(agg.shortestMinutes, lang),
			longest: I18n.formatDurationMinutes(agg.longestMinutes, lang),
			today: I18n.formatDurationMinutes(todaySummary.todayMinutes, lang),
			streak: todaySummary.streak,
		});

		const dict = I18n.MESSAGES[I18n.normalizeLang(lang)];
		if (agg.totalMinutes === 0) {
			remarkDaily.style.display = remarkHourly.style.display = remarkMonthly.style.display = "none";
		} else {
			remarkDaily.style.display = remarkHourly.style.display = remarkMonthly.style.display = "block";
			remarkHourly.querySelector(".remark-value").textContent = dict.hourSlots[agg.topHourIdx];
			remarkDaily.querySelector(".remark-value").textContent = dict.days[agg.topDayIdx];
			remarkMonthly.querySelector(".remark-value").textContent = dict.months[agg.topMonthIdx];
		}

		pieSVG.innerHTML = "";
		let sumOfPrev = 0;
		agg.taskCharts.forEach((chart, i) => {
			if (taskBars[chart.task]) {
				taskBars[chart.task].querySelector(".stat-value").textContent = Stats.hmstr(chart.t);
				taskBars[chart.task].querySelector(".bar").style.width =
					(chart.t / agg.maxTaskMinutes) * 100 + "%";
				taskBars[chart.task].style.order = i + 1;
			}
			if (pieCards[chart.task]) {
				const pct = agg.totalMinutes > 0 ? ((chart.t / agg.totalMinutes) * 100).toFixed(2) : "0.00";
				pieCards[chart.task].style.order = i + 1;
				pieCards[chart.task].querySelector(".pie-card-time").textContent = `${pct}%`;
				pieCards[chart.task].querySelector(".pie-card-time-text").textContent =
					I18n.formatDurationMinutes(chart.t, lang);
				pieCards[chart.task].querySelector(".pie-card-rounds-span").textContent = chart.n;
			}

			if (agg.totalMinutes > 0 && chart.t > 0) {
				const a = (sumOfPrev / agg.totalMinutes) * Math.PI * 2;
				const b = ((sumOfPrev + chart.t) / agg.totalMinutes) * Math.PI * 2;
				const isFull = agg.totalMinutes === chart.t;
				const pie = document.createElementNS("http://www.w3.org/2000/svg", "path");
				pie.setAttribute("d", Stats.buildPieSlicePath(a, b, isFull));
				pie.style.fill = chart.color;
				if (isFull) pie.dataset.circle = "true";

				const titleEl = document.createElementNS("http://www.w3.org/2000/svg", "title");
				const pct = ((chart.t / agg.totalMinutes) * 100).toFixed(2);
				titleEl.textContent = `${chart.task} ${pct}%`;
				pie.appendChild(titleEl);
				pie.dataset.normal = String((a + b) / 2);
				pie.dataset.task = chart.task;
				pie.addEventListener("pointerenter", pathPointerEnter);
				pie.addEventListener("pointerleave", pathPointerLeave);
				pieSVG.appendChild(pie);
				sumOfPrev += chart.t;
			}
		});

		const hourlyMax = Math.max(1, ...agg.hourlyTotals);
		agg.hourlyTotals.forEach((t, i) => {
			hourlyBars[i].querySelector(".stat-value").textContent = Stats.hmstr(t);
			hourlyBars[i].style.width = (t / hourlyMax) * 100 + "%";
		});

		const dayMax = Math.max(1, ...agg.dailyTotals);
		agg.dailyTotals.forEach((t, i) => {
			dayBars[i].querySelector(".stat-value").textContent = Stats.hmstr(t);
			dayBars[i].style.width = (t / dayMax) * 100 + "%";
		});

		const monthMax = Math.max(1, ...agg.monthlyTotals);
		agg.monthlyTotals.forEach((t, i) => {
			monthBars[i].querySelector(".stat-value").textContent = Stats.hmstr(t);
			monthBars[i].style.width = (t / monthMax) * 100 + "%";
		});

		if (updateEntryCards) {
			roundEntries.innerHTML = "";
			if (agg.filteredRecords.length === 0) {
				const emptyMsg = document.createElement("div");
				emptyMsg.className = "setting-desc";
				emptyMsg.textContent = tr("noRecords");
				roundEntries.appendChild(emptyMsg);
			} else {
				const frag = document.createDocumentFragment();
				agg.filteredRecords.forEach((e) => frag.appendChild(roundEntryGen(e)));
				roundEntries.appendChild(frag);
			}
		}
	}

	statTimeSelect.addEventListener("change", () => {
		localStorage.setItem("pomo-stat-period", statTimeSelect.value);
		loadStatistics();
	});

	allCheckbox.addEventListener("change", function () {
		const checked = this.checked;
		document.querySelectorAll(".task-checkbox").forEach((el) => {
			el.checked = checked;
		});
		tasks.forEach((task) => {
			if (checked) {
				filteredTasks.add(task);
				if (taskBars[task]) taskBars[task].style.display = "flex";
				if (pieCards[task]) pieCards[task].style.display = "block";
			} else {
				filteredTasks.delete(task);
				if (taskBars[task]) taskBars[task].style.display = "none";
				if (pieCards[task]) pieCards[task].style.display = "none";
			}
		});
		loadStatistics();
	});

	document.getElementById("newtask").addEventListener("submit", function (ev) {
		ev.preventDefault();
		const formdata = new FormData(this);
		const tname = Stats.sanitizeTaskName(formdata.get("taskname") || "");
		if (!tname) {
			alert(tr("emptyTaskAlert"));
			this.reset();
			return;
		}
		if (tasks.includes(tname)) {
			alert(tr("dupTaskAlert"));
			return;
		}
		tasks.push(tname);
		if (!tasks.includes(selectedTask)) {
			selectedTask = tname;
			localStorage.setItem("pomo-selected-task", selectedTask);
		}
		saveTasks();
		rebuildAllTaskDom();
		this.reset();
	});

	taskSelect.addEventListener("change", function () {
		selectedTask = this.value;
		localStorage.setItem("pomo-selected-task", selectedTask);
		refreshTaskListBadges();
	});

	// Backup & CSV Export
	function triggerDownload(filename, content, mime) {
		const blob = new Blob([content], { type: mime });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = filename;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	document.getElementById("create-backup").addEventListener("click", async () => {
		const records = await fetchAllRecordsFromDb();
		const payload = {
			version: 2,
			exportedAt: new Date().toISOString(),
			config,
			tasks,
			settings: {
				lang,
				theme,
				accent: themeAccent,
				customAccent,
				audioType: audioCtrl.noiseType,
				chimeType: audioCtrl.chimeType,
				volume: audioCtrl.volume,
				autoStartFocus: autoStartFocusRounds,
				autoStartBreak: autoStartBreakRounds,
				notif: notifSelect.value,
			},
			records,
		};
		triggerDownload("tomodorobackup.json", JSON.stringify(payload, null, 2), "application/json");
	});

	function exportCsvHandler() {
		fetchAllRecordsFromDb().then((records) => {
			const csv = Stats.exportRecordsCsv(records, { bom: true, lang });
			triggerDownload("tomodoro-records.csv", csv, "text/csv;charset=utf-8");
		});
	}
	document.getElementById("export-csv-btn").addEventListener("click", exportCsvHandler);
	document.getElementById("stat-export-csv").addEventListener("click", exportCsvHandler);

	document.getElementById("backup-restore").addEventListener("change", function () {
		const files = this.files;
		if (!files || files.length === 0) return;
		files[0].text().then(async (res) => {
			try {
				const raw = JSON.parse(res);
				const normalized = Stats.normalizeBackupPayload(raw, tasks);
				tasks = normalized.tasks.length > 0 ? normalized.tasks : tasks;
				if (!tasks.includes(selectedTask) && tasks.length > 0) {
					selectedTask = tasks[0];
				}
				saveTasks();

				if (normalized.config) {
					config = Core.clampConfig(normalized.config);
					syncTimerInputs();
					saveConfig();
				}
				if (normalized.settings && normalized.settings.theme) {
					setTheme(
						normalized.settings.theme,
						normalized.settings.accent,
						normalized.settings.customAccent || ""
					);
				}

				allRecordsCache = Stats.mergeBackupRecords(allRecordsCache, normalized.records);
				if (db) {
					await new Promise((resolve, reject) => {
						const tx = db.transaction("records", "readwrite");
						tx.oncomplete = () => resolve();
						tx.onerror = () => reject(tx.error);
						const store = tx.objectStore("records");
						normalized.records.forEach((r) => store.put(r));
					});
				}
				rebuildAllTaskDom();
				updateGoalPill();
				showToast(tr("backupRestored", { count: normalized.records.length }));
			} catch (_) {
				alert(tr("backupError"));
			} finally {
				this.value = "";
			}
		});
	});

	// Theming
	let theme = localStorage.getItem("pomo-theme") || "dark";
	let themeAccent = localStorage.getItem("pomo-theme-accent") || "";
	let customAccent = localStorage.getItem("pomo-custom-accent") || "";
	const themeMeta = document.getElementById("theme-meta");
	const themeSelect = document.getElementById("theme-select");
	let colorBtns = [];

	function addColorButtons(basetheme) {
		colorsDiv.innerHTML = "";
		colorBtns = [];
		const map = Themes.ACCENTS[basetheme] || Themes.ACCENTS.dark;
		for (const accent of Object.keys(map)) {
			const btn = document.createElement("button");
			btn.type = "button";
			btn.className = "color";
			btn.style.backgroundColor = map[accent]["--coloraccent"];
			btn.dataset.color = basetheme + "-" + accent;
			btn.title = accent;
			btn.addEventListener("click", () => {
				customAccent = "";
				localStorage.removeItem("pomo-custom-accent");
				setAccent(basetheme, accent, "");
			});
			colorBtns.push(btn);
			colorsDiv.appendChild(btn);
		}
	}

	function setAccent(basetheme, accent, customHex) {
		const resolved = Themes.resolveTheme(basetheme, accent, customHex);
		for (const prop of Object.keys(resolved.palette)) {
			root.style.setProperty(prop, resolved.palette[prop]);
		}
		themeMeta.setAttribute("content", resolved.palette["--bgcolor"]);
		customAccentPicker.value = resolved.palette["--coloraccent"];
		colorBtns.forEach((btn) => {
			btn.dataset.active =
				!resolved.customAccent && btn.dataset.color === resolved.theme + "-" + resolved.accent
					? "true"
					: "false";
		});
		localStorage.setItem("pomo-theme", resolved.theme);
		localStorage.setItem("pomo-theme-accent", resolved.accent);
		theme = resolved.theme;
		themeAccent = resolved.accent;
		customAccent = resolved.customAccent;
		if (pipActive) loop();
	}

	function setTheme(basetheme = "dark", accent, customHex = "") {
		const resolved = Themes.resolveTheme(basetheme, accent, customHex);
		for (const prop of Object.keys(resolved.props)) {
			root.style.setProperty(prop, resolved.props[prop]);
		}
		themeSelect.value = resolved.theme;
		addColorButtons(resolved.theme);
		setAccent(resolved.theme, resolved.accent, resolved.customAccent);
	}

	themeSelect.addEventListener("change", function () {
		setTheme(this.value, undefined, customAccent);
	});

	customAccentPicker.addEventListener("input", function () {
		customAccent = this.value;
		localStorage.setItem("pomo-custom-accent", customAccent);
		setAccent(theme, themeAccent, customAccent);
	});

	resetCustomAccentBtn.addEventListener("click", () => {
		customAccent = "";
		localStorage.removeItem("pomo-custom-accent");
		setAccent(theme, themeAccent, "");
	});

	setTheme(theme, themeAccent, customAccent);

	// Timer Durations
	function syncTimerInputs() {
		timerInputs.focus.value = Math.round(config.focus / 60);
		timerInputs.short.value = Math.round(config.short / 60);
		timerInputs.long.value = Math.round(config.long / 60);
		timerInputs.rounds.value = config.longGap;
		timerInputs.goal.value = config.dailyGoalMin;
	}

	function saveConfig() {
		localStorage.setItem("pomo-config", JSON.stringify(config));
		syncPresetPills();
		updateGoalPill();
		setTime();
	}

	function commitTimerMinutes(name, rawVal) {
		const parsed = parseInt(rawVal, 10);
		if (!Number.isFinite(parsed)) {
			syncTimerInputs();
			return;
		}
		const clamped = Math.max(1, Math.min(180, parsed));
		config[name] = clamped * 60;
		timerInputs[name].value = clamped;
		saveConfig();
	}

	function adjustTimerMinutes(name, delta) {
		const next = Math.max(1, Math.min(180, Math.round(config[name] / 60) + delta));
		config[name] = next * 60;
		timerInputs[name].value = next;
		saveConfig();
	}

	["focus", "short", "long"].forEach((name) => {
		timerInputs[name].addEventListener("change", function () {
			commitTimerMinutes(name, this.value);
		});
		document.getElementById(name + "-inc").addEventListener("click", () => adjustTimerMinutes(name, 1));
		document.getElementById(name + "-dec").addEventListener("click", () => adjustTimerMinutes(name, -1));
	});

	timerInputs.rounds.addEventListener("change", function () {
		const parsed = parseInt(this.value, 10);
		config.longGap = Number.isFinite(parsed) ? Math.max(1, Math.min(18, parsed)) : config.longGap;
		this.value = config.longGap;
		roundnoDiv.textContent = roundInfo.focusNum + "/" + config.longGap;
		saveConfig();
	});
	document.getElementById("rounds-inc").addEventListener("click", () => {
		config.longGap = Math.min(18, config.longGap + 1);
		timerInputs.rounds.value = config.longGap;
		roundnoDiv.textContent = roundInfo.focusNum + "/" + config.longGap;
		saveConfig();
	});
	document.getElementById("rounds-dec").addEventListener("click", () => {
		config.longGap = Math.max(1, config.longGap - 1);
		timerInputs.rounds.value = config.longGap;
		roundnoDiv.textContent = roundInfo.focusNum + "/" + config.longGap;
		saveConfig();
	});

	timerInputs.goal.addEventListener("change", function () {
		const parsed = parseInt(this.value, 10);
		config.dailyGoalMin = Number.isFinite(parsed) ? Math.max(10, Math.min(720, parsed)) : config.dailyGoalMin;
		this.value = config.dailyGoalMin;
		saveConfig();
	});
	document.getElementById("goal-inc").addEventListener("click", () => {
		config.dailyGoalMin = Math.min(720, config.dailyGoalMin + 15);
		timerInputs.goal.value = config.dailyGoalMin;
		saveConfig();
	});
	document.getElementById("goal-dec").addEventListener("click", () => {
		config.dailyGoalMin = Math.max(10, config.dailyGoalMin - 15);
		timerInputs.goal.value = config.dailyGoalMin;
		saveConfig();
	});

	syncTimerInputs();
	syncPresetPills();

	// Language & i18n apply
	function applyLanguage(newLang) {
		lang = I18n.normalizeLang(newLang);
		localStorage.setItem("pomo-lang", lang);
		document.documentElement.lang = lang;
		langSelect.value = lang;
		langBtn.textContent = lang === "zh-CN" ? "EN" : "中文";

		document.querySelectorAll("[data-i18n]").forEach((el) => {
			el.textContent = tr(el.dataset.i18n);
		});
		document.querySelectorAll("[data-i18n-title]").forEach((el) => {
			el.title = tr(el.dataset.i18nTitle);
		});
		document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
			el.placeholder = tr(el.dataset.i18nPlaceholder);
		});

		const dict = I18n.MESSAGES[lang];
		document.querySelectorAll("[data-day-idx]").forEach((el) => {
			el.textContent = dict.days[Number(el.dataset.dayIdx)];
		});
		document.querySelectorAll("[data-month-idx]").forEach((el) => {
			el.textContent = dict.months[Number(el.dataset.monthIdx)];
		});

		pauseplaybtn.title = roundInfo.running ? tr("pauseTimer") : tr("startTimer");
		menubtn.title = viewState === "menu" ? tr("closeSettings") : tr("openSettings");
		updateGoalPill();
		setTime();
		refreshTaskListBadges();
		if (viewState === "statistics") loadStatistics();
	}

	langBtn.addEventListener("click", () => {
		applyLanguage(lang === "zh-CN" ? "en" : "zh-CN");
	});
	langSelect.addEventListener("change", function () {
		applyLanguage(this.value);
	});

	// PiP Mode
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 400;
	const ctx = canvas.getContext("2d");
	const pipMethodSelect = document.getElementById("pip-method-select");
	const pipDoubleClickRestoreSelect = document.getElementById("pip-restore-select");
	let pipMethod = localStorage.getItem("pomo-pip-method") || "documentPictureInPicture";
	let pipDoubleClickRestore = localStorage.getItem("pomo-pip-restore") || "disabled";
	pipMethodSelect.value = pipMethod;
	pipDoubleClickRestoreSelect.value = pipDoubleClickRestore;

	pipMethodSelect.addEventListener("change", function () {
		pipMethod = this.value;
		localStorage.setItem("pomo-pip-method", pipMethod);
	});
	pipDoubleClickRestoreSelect.addEventListener("change", function () {
		pipDoubleClickRestore = this.value;
		localStorage.setItem("pomo-pip-restore", pipDoubleClickRestore);
	});

	function loop() {
		if (!ctx) return;
		const maxDuration = config[roundInfo.current] || config.focus;
		const seconds = Math.max(0, maxDuration - roundInfo.t);
		Themes.drawPipCanvas(ctx, {
			width: 400,
			height: 400,
			theme,
			accent: themeAccent,
			customAccent,
			current: roundInfo.current,
			elapsed: roundInfo.t,
			maxDuration,
			timeText: Core.formatClock(seconds),
			statusText: getStatusLabel(roundInfo.current),
			taskName: selectedTask,
			running: roundInfo.running,
			pausedText: tr("pipPaused"),
		});
	}

	if (pipMethod === "documentPictureInPicture" && "documentPictureInPicture" in window) {
		let timerContainer = null;
		let pipWindow = null;

		async function enterPiP() {
			const timer = document.querySelector("#timer");
			timerContainer = timer.parentNode;
			timerContainer.classList.add("pip");
			pipWindow = await documentPictureInPicture.requestWindow({
				initialAspectRatio: 1,
				lockAspectRatio: true,
				copyStyleSheets: true,
			});
			[...document.styleSheets].forEach((styleSheet) => {
				try {
					const cssRules = [...styleSheet.cssRules].map((rule) => rule.cssText).join("");
					const style = document.createElement("style");
					style.textContent = cssRules;
					pipWindow.document.head.appendChild(style);
				} catch (_) {
					const link = document.createElement("link");
					link.rel = "stylesheet";
					link.href = styleSheet.href;
					pipWindow.document.head.appendChild(link);
				}
			});
			pipWindow.document.body.append(timer);
			const resolved = Themes.resolveTheme(theme, themeAccent, customAccent);
			for (const prop of Object.keys(resolved.props)) {
				pipWindow.document.body.style.setProperty(prop, resolved.props[prop]);
			}
			for (const prop of Object.keys(resolved.palette)) {
				pipWindow.document.body.style.setProperty(prop, resolved.palette[prop]);
			}
			pipWindow.addEventListener("unload", onLeavePiP.bind(pipWindow), { once: true });
			if (pipDoubleClickRestore === "enabled") {
				pipWindow.document.addEventListener("dblclick", onLeavePiP.bind(pipWindow), { once: true });
			}
		}

		function onLeavePiP() {
			if (this !== pipWindow || !pipWindow) return;
			const timer = pipWindow.document.querySelector("#timer");
			if (timer && timerContainer) timerContainer.append(timer);
			if (timerContainer) timerContainer.classList.remove("pip");
			pipWindow.close();
			pipWindow = null;
			timerContainer = null;
		}

		document.getElementById("popupbtn").addEventListener("click", () => {
			if (!pipWindow) enterPiP();
			else onLeavePiP.bind(pipWindow)();
		});
	} else {
		const video = document.createElement("video");
		if (document.pictureInPictureEnabled || document.fullscreenEnabled) {
			document.body.appendChild(video);
			document.body.appendChild(canvas);
			canvas.id = "canvas";
			video.srcObject = canvas.captureStream();
			video.autoplay = false;
			video.controls = true;
			video.addEventListener("play", () => { if (!roundInfo.running) pauseplay(); });
			video.addEventListener("pause", () => { if (roundInfo.running) pauseplay(); });
			loop();

			video.onenterpictureinpicture = () => {
				pipActive = true;
				video.classList.add("pipactive");
			};
			video.onleavepictureinpicture = () => {
				if (document.fullscreenElement) return;
				pipActive = false;
				video.classList.remove("pipactive");
			};
			document.getElementById("popupbtn").addEventListener("click", () => {
				if (document.pictureInPictureElement) {
					document.exitPictureInPicture();
					video.classList.remove("pipactive");
					return;
				}
				if (pipActive) {
					pipActive = false;
					video.classList.remove("pipactive");
					return;
				}
				loop();
				video.play().catch(() => {});
				video.classList.add("pipactive");
				if (document.pictureInPictureEnabled) {
					video.requestPictureInPicture().catch(() => {});
				}
				pipActive = true;
			});
		} else {
			document.getElementById("popupbtn").style.display = "none";
		}
	}

	// Initialization
	async function initApp() {
		if (navigator.storage && typeof navigator.storage.persist === "function") {
			navigator.storage.persist().catch(() => {});
		}
		if (localStorage.getItem("pomo-tasks")) {
			try {
				const parsed = JSON.parse(localStorage.getItem("pomo-tasks"));
				if (Array.isArray(parsed) && parsed.length > 0) {
					tasks = parsed.map(Stats.sanitizeTaskName).filter(Boolean);
				}
			} catch (_) {}
		}
		if (tasks.length === 0) tasks = [tr("defaultTask")];

		const storedTask = localStorage.getItem("pomo-selected-task");
		selectedTask = storedTask && tasks.includes(storedTask) ? storedTask : tasks[0];

		if (localStorage.getItem("pomo-stat-period")) {
			statTimeSelect.value = localStorage.getItem("pomo-stat-period");
		}

		db = await openDatabase();
		if (localStorage.getItem("pomo-records")) {
			try {
				const legacy = JSON.parse(localStorage.getItem("pomo-records"));
				if (Array.isArray(legacy)) {
					legacy.forEach((r) => saveRecord(r));
				}
			} catch (_) {}
			localStorage.removeItem("pomo-records");
		}
		await fetchAllRecordsFromDb();

		rebuildAllTaskDom();
		roundnoDiv.textContent = roundInfo.focusNum + "/" + config.longGap;
		applyLanguage(lang);

		const versionNo = 2;
		const savedNo = parseInt(localStorage.getItem("pomo-version"), 10);
		if (savedNo !== versionNo) {
			document.getElementById("firstload").style.display = "block";
			mainel.style.display = "none";
			document.getElementById("closeintro").addEventListener("click", () => {
				document.getElementById("firstload").style.display = "none";
				localStorage.setItem("pomo-version", String(versionNo));
				mainel.style.display = "flex";
			});
		}
	}

	initApp();
})();
