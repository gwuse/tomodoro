(function (root, factory) {
	if (typeof module === "object" && module.exports) {
		module.exports = factory();
	} else {
		root.TomodoroAudio = factory();
	}
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
	"use strict";

	const NOISE_TYPES = ["disabled", "noise", "pink", "brown", "rain"];
	const CHIME_TYPES = ["bell", "chime", "chord", "none"];

	function createRng(seed) {
		let s = (seed >>> 0) || 0x12345678;
		return function () {
			s = (Math.imul(1664525, s) + 1013904223) >>> 0;
			return s / 4294967296;
		};
	}

	function fillWhiteNoise(out, rng = Math.random) {
		for (let i = 0; i < out.length; i++) {
			out[i] = (rng() * 2 - 1) * 0.65;
		}
		return out;
	}

	// Paul Kellet's refined 7-pole pink noise filter (-3 dB/octave)
	function fillPinkNoise(out, rng = Math.random) {
		let b0 = 0;
		let b1 = 0;
		let b2 = 0;
		let b3 = 0;
		let b4 = 0;
		let b5 = 0;
		let b6 = 0;
		for (let i = 0; i < out.length; i++) {
			const white = rng() * 2 - 1;
			b0 = 0.99886 * b0 + white * 0.0555179;
			b1 = 0.99332 * b1 + white * 0.0750759;
			b2 = 0.96900 * b2 + white * 0.1538520;
			b3 = 0.86650 * b3 + white * 0.3104856;
			b4 = 0.55000 * b4 + white * 0.5329522;
			b5 = -0.7616 * b5 - white * 0.0168980;
			const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
			b6 = white * 0.115926;
			out[i] = Math.max(-1, Math.min(1, sample));
		}
		return out;
	}

	// Leaky integrator brown noise (-6 dB/octave)
	function fillBrownNoise(out, rng = Math.random) {
		let lastOut = 0;
		for (let i = 0; i < out.length; i++) {
			const white = rng() * 2 - 1;
			lastOut = (lastOut + 0.02 * white) / 1.02;
			out[i] = Math.max(-1, Math.min(1, lastOut * 2.8));
		}
		return out;
	}

	// Layered soft rain texture: deep pink-brown bed + gentle droplet envelopes
	function fillRainNoise(out, sampleRate = 48000, rng = Math.random) {
		let b0 = 0;
		let b1 = 0;
		let b2 = 0;
		let brown = 0;
		let dropAmp = 0;
		let dropFreq = 1200;
		let phase = 0;
		const dropProb = 28 / Math.max(8000, sampleRate);
		const dropDecay = Math.exp(-1 / (0.018 * Math.max(8000, sampleRate)));

		for (let i = 0; i < out.length; i++) {
			const white = rng() * 2 - 1;
			b0 = 0.997 * b0 + white * 0.055;
			b1 = 0.985 * b1 + white * 0.09;
			b2 = 0.92 * b2 + white * 0.16;
			brown = (brown + 0.025 * white) / 1.025;

			if (rng() < dropProb) {
				dropAmp = 0.12 + rng() * 0.14;
				dropFreq = 900 + rng() * 1900;
				phase = 0;
			}
			let droplet = 0;
			if (dropAmp > 0.001) {
				phase += (2 * Math.PI * dropFreq) / Math.max(8000, sampleRate);
				droplet = Math.sin(phase) * dropAmp;
				dropAmp *= dropDecay;
			}
			const sample = (b0 + b1 + b2) * 0.16 + brown * 1.45 + droplet;
			out[i] = Math.max(-1, Math.min(1, sample));
		}
		return out;
	}

	function generateNoiseSamples(type, length, sampleRate = 48000, seed) {
		const out = new Float32Array(length);
		const rng = seed !== undefined ? createRng(seed) : Math.random;
		if (type === "pink") return fillPinkNoise(out, rng);
		if (type === "brown") return fillBrownNoise(out, rng);
		if (type === "rain") return fillRainNoise(out, sampleRate, rng);
		return fillWhiteNoise(out, rng);
	}

	function getChimeSequence(preset) {
		if (preset === "none") return [];
		if (preset === "chime") {
			return [
				{ freq: 523.25, delay: 0, duration: 0.7, gain: 0.25, wave: "sine" },
				{ freq: 659.25, delay: 0.14, duration: 0.85, gain: 0.22, wave: "sine" },
			];
		}
		if (preset === "chord") {
			return [
				{ freq: 440.0, delay: 0, duration: 0.9, gain: 0.18, wave: "triangle" },
				{ freq: 554.37, delay: 0.06, duration: 0.9, gain: 0.15, wave: "sine" },
				{ freq: 659.25, delay: 0.12, duration: 1.0, gain: 0.15, wave: "sine" },
			];
		}
		return [
			{ freq: 880.0, delay: 0, duration: 0.45, gain: 0.24, wave: "sine" },
			{ freq: 1174.66, delay: 0.18, duration: 0.65, gain: 0.22, wave: "sine" },
		];
	}

	class AmbientAudioController {
		constructor(AudioCtxCtor) {
			this.AudioCtxCtor =
				AudioCtxCtor ||
				(typeof globalThis !== "undefined" &&
					(globalThis.AudioContext || globalThis.webkitAudioContext)) ||
				null;
			this.ctx = null;
			this.source = null;
			this.gainNode = null;
			this.fadeTimer = null;
			this.running = false;
			this.fadingOut = false;
			this.noiseType = "disabled";
			this.chimeType = "bell";
			this.volume = 80;
			this.muted = false;
		}

		ensureContext() {
			if (!this.AudioCtxCtor) return null;
			if (!this.ctx) {
				this.ctx = new this.AudioCtxCtor();
			}
			if (this.ctx.state === "suspended" && typeof this.ctx.resume === "function") {
				this.ctx.resume().catch(() => {});
			}
			return this.ctx;
		}

		effectiveGain() {
			if (this.muted) return 0;
			const v = Number.isFinite(this.volume) ? this.volume : 80;
			return Math.max(0, Math.min(1, v / 100));
		}

		setVolume(vol) {
			const parsed = Number(vol);
			if (Number.isFinite(parsed)) {
				this.volume = Math.max(0, Math.min(100, parsed));
			}
			if (this.gainNode && this.ctx) {
				this.gainNode.gain.setValueAtTime(this.effectiveGain(), this.ctx.currentTime);
			}
			return this.volume;
		}

		toggleMute() {
			this.muted = !this.muted;
			if (this.gainNode && this.ctx) {
				this.gainNode.gain.setValueAtTime(this.effectiveGain(), this.ctx.currentTime);
			}
			return this.muted;
		}

		setNoiseType(type, shouldPlayNow) {
			const safeType = NOISE_TYPES.includes(type) ? type : "disabled";
			const changed = this.noiseType !== safeType;
			this.noiseType = safeType;
			if (safeType === "disabled") {
				this.fadeOut();
				return;
			}
			if (shouldPlayNow) {
				if (changed && this.running) {
					this.stopImmediate();
				}
				this.fadeIn();
			} else if (this.running) {
				this.fadeOut();
			}
		}

		fadeIn() {
			if (this.noiseType === "disabled") return;
			const ctx = this.ensureContext();
			if (!ctx) return;

			if (this.fadeTimer) {
				clearTimeout(this.fadeTimer);
				this.fadeTimer = null;
			}

			if (this.running && this.fadingOut && this.gainNode) {
				this.fadingOut = false;
				this.gainNode.gain.cancelScheduledValues(ctx.currentTime);
				this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, ctx.currentTime);
				this.gainNode.gain.linearRampToValueAtTime(this.effectiveGain(), ctx.currentTime + 0.6);
				return;
			}

			if (this.running) return;

			const sampleRate = ctx.sampleRate || 48000;
			const bufferSize = sampleRate * 3;
			const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
			const channel = buffer.getChannelData(0);
			const samples = generateNoiseSamples(this.noiseType, bufferSize, sampleRate);
			channel.set(samples);

			const src = ctx.createBufferSource();
			src.buffer = buffer;
			src.loop = true;

			const gainNode = ctx.createGain();
			gainNode.gain.setValueAtTime(0, ctx.currentTime);
			gainNode.gain.linearRampToValueAtTime(this.effectiveGain(), ctx.currentTime + 0.8);

			src.connect(gainNode);
			gainNode.connect(ctx.destination);
			src.start();

			this.source = src;
			this.gainNode = gainNode;
			this.running = true;
			this.fadingOut = false;
		}

		fadeOut() {
			if (!this.running || !this.ctx || !this.gainNode) return;
			if (this.fadeTimer) {
				clearTimeout(this.fadeTimer);
				this.fadeTimer = null;
			}
			this.fadingOut = true;
			this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
			this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, this.ctx.currentTime);
			this.gainNode.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.7);
			this.fadeTimer = setTimeout(() => {
				this.stopImmediate();
			}, 720);
		}

		stopImmediate() {
			if (this.fadeTimer) {
				clearTimeout(this.fadeTimer);
				this.fadeTimer = null;
			}
			if (this.source) {
				try {
					this.source.stop();
				} catch (_) {}
				try {
					this.source.disconnect();
				} catch (_) {}
			}
			if (this.gainNode) {
				try {
					this.gainNode.disconnect();
				} catch (_) {}
			}
			this.source = null;
			this.gainNode = null;
			this.running = false;
			this.fadingOut = false;
		}

		playChime(presetOverride) {
			const preset = CHIME_TYPES.includes(presetOverride) ? presetOverride : this.chimeType;
			const notes = getChimeSequence(preset);
			if (notes.length === 0) return;
			const ctx = this.ensureContext();
			if (!ctx) return;

			const scale = this.muted ? 0 : Math.max(0.2, this.effectiveGain());
			const now = ctx.currentTime;
			for (let i = 0; i < notes.length; i++) {
				const n = notes[i];
				const osc = ctx.createOscillator();
				const g = ctx.createGain();
				osc.type = n.wave;
				osc.frequency.setValueAtTime(n.freq, now + n.delay);
				g.gain.setValueAtTime(0.0001, now + n.delay);
				g.gain.exponentialRampToValueAtTime(Math.max(0.001, n.gain * scale), now + n.delay + 0.02);
				g.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.duration);
				osc.connect(g);
				g.connect(ctx.destination);
				osc.start(now + n.delay);
				osc.stop(now + n.delay + n.duration + 0.05);
			}
		}
	}

	return {
		NOISE_TYPES,
		CHIME_TYPES,
		createRng,
		fillWhiteNoise,
		fillPinkNoise,
		fillBrownNoise,
		fillRainNoise,
		generateNoiseSamples,
		getChimeSequence,
		AmbientAudioController,
	};
});
