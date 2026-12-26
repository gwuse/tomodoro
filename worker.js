let intervalID = null;
let startEpochMs = 0;
let maxDuration = 0;
let lastPostedT = -1;

function stopTimer() {
	if (intervalID !== null) {
		clearInterval(intervalID);
		intervalID = null;
	}
}

onmessage = (e) => {
	const data = e.data || {};
	if (data.type === "start") {
		stopTimer();
		const baseT = Math.max(0, Math.floor(Number(data.t) || 0));
		maxDuration = Math.max(1, Math.floor(Number(data.maxDuration) || 1));
		startEpochMs = Date.now() - baseT * 1000;
		lastPostedT = baseT;

		const tick = () => {
			const elapsed = Math.floor((Date.now() - startEpochMs) / 1000);
			if (elapsed >= maxDuration) {
				stopTimer();
				postMessage({
					t: maxDuration,
					running: false,
				});
				return;
			}
			if (elapsed > lastPostedT) {
				lastPostedT = elapsed;
				postMessage({
					t: elapsed,
					running: true,
				});
			}
		};

		intervalID = setInterval(tick, 250);
	} else {
		stopTimer();
	}
};
