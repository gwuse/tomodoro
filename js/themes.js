(function (root, factory) {
	if (typeof module === "object" && module.exports) {
		module.exports = factory();
	} else {
		root.TomodoroThemes = factory();
	}
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
	"use strict";

	const THEMES = {
		dark: {
			props: {
				"color-scheme": "dark",
				"--focus": "#d64f4f",
				"--short": "#26baba",
				"--long": "#5fbbe6",
			},
			defaccent: "lavender",
		},
		light: {
			props: {
				"color-scheme": "light",
				"--focus": "#d64f4f",
				"--short": "#189e9e",
				"--long": "#2c8fc4",
			},
			defaccent: "red",
		},
		black: {
			props: {
				"color-scheme": "dark",
				"--focus": "#d64f4f",
				"--short": "#26baba",
				"--long": "#5fbbe6",
			},
			defaccent: "lavender",
		},
		white: {
			props: {
				"color-scheme": "light",
				"--focus": "#d64f4f",
				"--short": "#189e9e",
				"--long": "#2c8fc4",
			},
			defaccent: "red",
		},
		warm: {
			props: {
				"color-scheme": "light",
				"--focus": "#c8553d",
				"--short": "#2f857b",
				"--long": "#4a7c9b",
			},
			defaccent: "amber",
		},
		forest: {
			props: {
				"color-scheme": "dark",
				"--focus": "#e07a5f",
				"--short": "#4fb477",
				"--long": "#64b5f6",
			},
			defaccent: "green",
		},
	};

	const ACCENTS = {
		dark: {
			red: { "--bgcolor": "#252222", "--bgcolor2": "#403333", "--color": "#ffeeee", "--coloraccent": "#ffaaaa" },
			violet: { "--bgcolor": "#252225", "--bgcolor2": "#3a2a3a", "--color": "#ffeeff", "--coloraccent": "#ee82ee" },
			blue: { "--bgcolor": "#131320", "--bgcolor2": "#1d3752", "--color": "#eeeeff", "--coloraccent": "#9bb2ff" },
			lavender: { "--bgcolor": "#222230", "--bgcolor2": "#333340", "--color": "#eeeeff", "--coloraccent": "#b2b2ff" },
			green: { "--bgcolor": "#1d201d", "--bgcolor2": "#143814", "--color": "#eeffee", "--coloraccent": "#8dd48d" },
			teal: { "--bgcolor": "#111f1f", "--bgcolor2": "#334040", "--color": "#eeffff", "--coloraccent": "#00c8c8" },
			grey: { "--bgcolor": "#222222", "--bgcolor2": "#444444", "--color": "#dddddd", "--coloraccent": "#aaaaaa" },
		},
		black: {
			red: { "--bgcolor": "#000000", "--bgcolor2": "#362525", "--color": "#ffeeee", "--coloraccent": "#ffaaaa" },
			violet: { "--bgcolor": "#000000", "--bgcolor2": "#312131", "--color": "#ffeeff", "--coloraccent": "#ee82ee" },
			blue: { "--bgcolor": "#000000", "--bgcolor2": "#1d3752", "--color": "#eeeeff", "--coloraccent": "#9bb2ff" },
			lavender: { "--bgcolor": "#000000", "--bgcolor2": "#2a2a3a", "--color": "#eeeeff", "--coloraccent": "#b2b2ff" },
			green: { "--bgcolor": "#000000", "--bgcolor2": "#143814", "--color": "#eeffee", "--coloraccent": "#8dd48d" },
			teal: { "--bgcolor": "#000000", "--bgcolor2": "#233535", "--color": "#eeffff", "--coloraccent": "#00c8c8" },
			grey: { "--bgcolor": "#000000", "--bgcolor2": "#333333", "--color": "#dddddd", "--coloraccent": "#aaaaaa" },
		},
		light: {
			red: { "--bgcolor": "#fff3f3", "--bgcolor2": "#ffd2d2", "--color": "#222222", "--coloraccent": "#d64f4f" },
			violet: { "--bgcolor": "#fff3ff", "--bgcolor2": "#f8cdf8", "--color": "#222222", "--coloraccent": "#b845b8" },
			blue: { "--bgcolor": "#f3f3ff", "--bgcolor2": "#d2d2ff", "--color": "#222222", "--coloraccent": "#4169e4" },
			lavender: { "--bgcolor": "#faf1ff", "--bgcolor2": "#e2d4ff", "--color": "#222222", "--coloraccent": "#7b42f5" },
			teal: { "--bgcolor": "#f4ffff", "--bgcolor2": "#cbebeb", "--color": "#222222", "--coloraccent": "#008080" },
			green: { "--bgcolor": "#f3fff3", "--bgcolor2": "#cafcc1", "--color": "#222222", "--coloraccent": "#2d6e32" },
			grey: { "--bgcolor": "#f7f7f9", "--bgcolor2": "#dddddd", "--color": "#222222", "--coloraccent": "#555555" },
		},
		white: {
			red: { "--bgcolor": "#ffffff", "--bgcolor2": "#ffe0e0", "--color": "#222222", "--coloraccent": "#d64f4f" },
			violet: { "--bgcolor": "#ffffff", "--bgcolor2": "#f8d4f8", "--color": "#222222", "--coloraccent": "#b845b8" },
			blue: { "--bgcolor": "#ffffff", "--bgcolor2": "#d8dcff", "--color": "#222222", "--coloraccent": "#4169e4" },
			lavender: { "--bgcolor": "#ffffff", "--bgcolor2": "#e6daff", "--color": "#222222", "--coloraccent": "#7b42f5" },
			teal: { "--bgcolor": "#ffffff", "--bgcolor2": "#d2efef", "--color": "#222222", "--coloraccent": "#008080" },
			green: { "--bgcolor": "#ffffff", "--bgcolor2": "#d6f7d0", "--color": "#222222", "--coloraccent": "#2d6e32" },
			grey: { "--bgcolor": "#ffffff", "--bgcolor2": "#e5e5e5", "--color": "#222222", "--coloraccent": "#555555" },
		},
		warm: {
			amber: { "--bgcolor": "#fbf5e9", "--bgcolor2": "#eedec3", "--color": "#3d2f22", "--coloraccent": "#b85d28" },
			sage: { "--bgcolor": "#f5f4eb", "--bgcolor2": "#dfe3cf", "--color": "#2d3528", "--coloraccent": "#4d7c5a" },
			slate: { "--bgcolor": "#f4f1ea", "--bgcolor2": "#dfd9cd", "--color": "#2f2e2b", "--coloraccent": "#4f6d8a" },
		},
		forest: {
			green: { "--bgcolor": "#141f1a", "--bgcolor2": "#22362c", "--color": "#e4f2ea", "--coloraccent": "#72c997" },
			moss: { "--bgcolor": "#182019", "--bgcolor2": "#2b392c", "--color": "#ebf3e8", "--coloraccent": "#a3be8c" },
			ocean: { "--bgcolor": "#121d24", "--bgcolor2": "#1f3440", "--color": "#e3f2fa", "--coloraccent": "#66b2d6" },
		},
	};

	function isValidHex(hex) {
		return typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
	}

	function resolveTheme(themeName, accentName, customAccent) {
		const safeTheme = Object.prototype.hasOwnProperty.call(THEMES, themeName) ? themeName : "dark";
		const themeDef = THEMES[safeTheme];
		const accentMap = ACCENTS[safeTheme];
		const safeAccent =
			accentName && Object.prototype.hasOwnProperty.call(accentMap, accentName)
				? accentName
				: themeDef.defaccent;
		const palette = Object.assign({}, accentMap[safeAccent]);
		if (isValidHex(customAccent)) {
			palette["--coloraccent"] = customAccent.trim().toLowerCase();
		}
		return {
			theme: safeTheme,
			accent: safeAccent,
			customAccent: isValidHex(customAccent) ? customAccent.trim().toLowerCase() : "",
			props: Object.assign({}, themeDef.props),
			palette,
		};
	}

	function drawPipCanvas(ctx, options) {
		const w = options.width || 400;
		const h = options.height || 400;
		const resolved = resolveTheme(options.theme, options.accent, options.customAccent);
		const bgcolor = resolved.palette["--bgcolor"];
		const color = resolved.palette["--color"];
		const accent = resolved.palette["--coloraccent"];
		const ringColor = resolved.props["--" + (options.current || "focus")] || resolved.props["--focus"];

		ctx.fillStyle = bgcolor;
		ctx.fillRect(0, 0, w, h);

		const cx = w / 2;
		const cy = h / 2;
		const radius = Math.min(w, h) * 0.44;

		ctx.strokeStyle = accent;
		ctx.lineWidth = 4;
		ctx.beginPath();
		ctx.arc(cx, cy, radius, 0, Math.PI * 2);
		ctx.stroke();

		const ratio = options.maxDuration > 0 ? Math.min(1, Math.max(0, options.elapsed / options.maxDuration)) : 0;
		ctx.strokeStyle = ringColor;
		ctx.lineWidth = 14;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.arc(cx, cy, radius, -Math.PI / 2, (1 - ratio) * Math.PI * 2 - Math.PI / 2);
		ctx.stroke();

		ctx.fillStyle = color;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = "bold 72px Consolas, 'Microsoft YaHei UI', monospace";
		ctx.fillText(options.timeText || "25:00", cx, cy - 10, w * 0.72);

		ctx.font = "26px Consolas, 'Microsoft YaHei UI', sans-serif";
		ctx.fillText((options.statusText || "FOCUS").toUpperCase(), cx, cy + 52, w * 0.72);

		if (options.taskName) {
			ctx.fillStyle = accent;
			ctx.font = "20px Consolas, 'Microsoft YaHei UI', sans-serif";
			ctx.fillText(options.taskName, cx, cy - 72, w * 0.65);
		}
		if (!options.running && options.pausedText) {
			ctx.fillStyle = accent;
			ctx.font = "bold 18px Consolas, 'Microsoft YaHei UI', sans-serif";
			ctx.fillText(options.pausedText, cx, cy + 92, w * 0.6);
		}
	}

	return {
		THEMES,
		ACCENTS,
		isValidHex,
		resolveTheme,
		drawPipCanvas,
	};
});
