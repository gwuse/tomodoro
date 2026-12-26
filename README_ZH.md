# Tomodoro 番茄专注工作室（Windows / 中文增强版）

100% 离线运行的开源番茄钟工作室：内置**置顶画中画 (PiP)**、**多音色 Web Audio 环境声合成器**、**任务分类与统计图表**、**中英双语界面**与**零依赖 Node.js CLI**。

---

## 一、Windows 快速上手

### 方式 1：双击一键启动（推荐）
直接双击仓库根目录的 [`start-tomodoro.bat`](./start-tomodoro.bat)，会自动在本地启动静态服务并在默认浏览器打开 `http://127.0.0.1:8080/`（未安装 Node.js 时也会自动降级直接打开 `index.html`，内置计时器已支持 `file://` 无 Worker 自动兜底）。

### 方式 2：命令行启动本地工作室
```powershell
node .\bin\tomodoro.mjs serve --port 8080 --open
```

---

## 二、核心功能与快捷键

- **4 套一键计时预设 + 自定义每日目标**：
  - `1`：经典 `25 / 5 / 15`（4 轮）
  - `2`：深度 `50 / 10 / 20`（3 轮）
  - `3`：冲刺 `15 / 3 / 10`（4 轮）
  - `4`：自习 `45 / 10 / 25`（4 轮）
  - 顶部胶囊实时显示：`今日已专注分钟 / 每日目标 · 完成轮数 · 连续专注天数（Streak）`
- **高频键盘快捷键**（非输入框焦点时生效）：
  - `Space`：开始 / 暂停
  - `N`：进入下一轮（专注结束自动记录至当前任务）
  - `R`：重置本轮计时
  - `M`：环境声静音 / 取消静音
  - `P`：开启 / 关闭悬浮画中画（置顶小窗）
  - `F`：进入 / 退出沉浸全屏专注模式（Zen Mode）
  - `Esc`：退出沉浸模式或关闭设置/统计/任务面板
- **离线环境声合成器 + 结束提示音**：
  - 5 种环境音选项：`关闭`、`白噪音`、`粉红噪音（柔和护耳）`、`布朗噪音（低沉助眠）`、`轻柔雨声`
  - 4 种纯 Web Audio 合成结束提示音：`清脆铃声`、`柔和钵音`、`温暖和弦`、`无`，支持设置页直接「试听提示音」
- **多任务追踪与统计分析**：
  - 支持新建、行内重命名、点击快速切换任务与查看累计专注时长
  - 多色交互式 SVG 饼图、任务柱状图、6 小时时段/星期/月份分布及单轮明细管理
  - 支持导出 **UTF-8 BOM CSV**（Windows Excel 双击直开无中文乱码）和 **v2 完整 JSON 备份**（含任务、设置与记录，还原自动智能去重合并）

---

## 三、命令行工具（CLI）

无需安装任何第三方 npm 包（Node.js ≥ 18 直接运行）：

```powershell
# 查看内置番茄presets
node .\bin\tomodoro.mjs presets

# 分析导出的 JSON 备份并输出终端表格
node .\bin\tomodoro.mjs stats .\tomodorobackup.json --period 7

# 将备份导出为 Windows Excel 友好的 UTF-8 BOM CSV
node .\bin\tomodoro.mjs stats .\tomodorobackup.json --format csv --bom -o focus-records.csv

# 合并多台设备导出的备份文件（自动按时间戳与任务去重合并）
node .\bin\tomodoro.mjs merge pc1-backup.json laptop-backup.json -o merged-backup.json
```

---

## 四、运行测试与性能基准

```powershell
node --test tests/*.test.mjs
node .\benchmark.mjs
```
