# Classpane（课窗）

<p align="center">
  <strong>Windows 11 原生液态玻璃大学课程表与校园日程工作台</strong><br />
  <sub>C++20 Win32/WinRT · System WebView2 · WinSQLite3 WAL · Offline OCR · React 19</sub>
</p>

<p align="center">
  <a href="https://github.com/PrismPan/Classpane/releases"><img alt="Version" src="https://img.shields.io/badge/version-alpha__1.0.0-0ea5e9?style=flat-square" /></a>
  <a href="https://github.com/PrismPan/Classpane/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/PrismPan/Classpane/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011%20(x64)-0078d4?style=flat-square" />
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-10b981?style=flat-square" /></a>
</p>

> [!NOTE]
> 当前版本 **`alpha_1.0.0`** 为首个公开预览版（Pre-release），核心功能已完整可用并持续打磨。欢迎通过 Issues 与 Discussions 反馈体验、教务导入样本与改进建议。

<p align="center">
  <img src="docs/assets/hero-overview.png" alt="Classpane（课窗）Windows 11 液态玻璃校园工作台总览" width="100%" />
</p>

---

## 核心亮点

1. **编辑式主页与情境舞台（Context Stage）**
   - **左上主视觉区**：流式大号问候语 + 逐秒时钟 / 日期 / 带学期进度填充的教学周胶囊 + 今日节奏摘要 + 单行紧凑校区天气（Open-Meteo 免密钥实时气象，点击城市可展开详报与一键切换）。
   - **左下情境舞台（Context Stage）**：无边框自适应焦点区，随当前时间切换 6 种模式（**正在上课** / **课前倒计时** / **大段空闲** / **晚间复盘与明日出门预告** / **无课日 7 天节律条** / **空表上手引导与一键示例体验**）。
   - **右侧纵向「日程时间链」与底部随手智能便签条**：按时间顺序融合当日 / 3 天 / 近一周课程与待办，含实时此刻指示线、逾期置顶、随时待办折叠区与下一次智能提醒横幅。
   - **分级液态玻璃导航**：主页左下悬浮 `MorphingDock`（`主页 / 完整课表 / 待办清单 / 智能便签 / 软件设置 / 关于软件`）；进入子页面自动收束至顶部居中 `TitleBar` 液态玻璃分段胶囊，并支持 `Ctrl+1..6`、`Ctrl+N`、`Ctrl+I`、`Ctrl+,` 全局快捷键。

2. **原生 Windows 11 性能、后台提醒守护与本地安全**
   - 单一 C++20 原生可执行文件（`Classpane.exe`），单实例互斥锁唤醒已有窗口，复用系统自带 WebView2 Runtime、Windows 11 DWM Acrylic / Mica Alt 与 `winsqlite3`。
   - **原生 C++ 后台提醒守护（`ReminderDaemon`）与 WinRT 原生通知**：接入 Windows 10/11 原生 `ToastNotificationManager`、分类高分琉璃图标与系统提示音；支持在通知卡片上直接点击 **「完成」** 或 **「稍后 10 分钟」** 后台闭环同步，以及按紧急度分档（5/10/15 分钟）的逾期自动追催；最小化至托盘且 WebView2 `TrySuspend` 挂起期间仍可准时提醒。
   - **敏感凭据本地保护**：可选视觉模型 API Key 经 Windows DPAPI (`CryptProtectData`) 加密落盘，导出 JSON 备份时自动脱敏。
   - **4 档渲染画质与昼夜自适应**：`极致琉璃` / `均衡流畅` / `轻享省电` / `极速无动效` + 5 套精选氛围画布 + 5 套强调色盘 + 基于校区经纬度的离线日出日落自动日夜切换。

3. **多格式课表独立识别、备份与便签跨模块联动**
   - 原生 C++/WinRT 调用本机 `Windows.Media.Ocr (zh-Hans-CN)`，配合 2D 空间网格重构识别课表截图；同时支持 `.ics`（含 UTC `Z` 与 `RRULE`）/ `.xlsx`（含合并单元格跨节解析）/ `.csv` / `.html` / `.json` / `.wakeup_schedule` / 剪贴板文本识别与导入校对预览。
   - 完整周课表支持连接分量重叠分列排布（任意部分或全重叠课程互不遮挡）与空闲周末自动收窄；支持一键导出标准 iCalendar (`.ics`) 与全量 JSON 数据备份/恢复。
   - 便签内置离线中文时间与意图解析引擎：输入「今天下午去图书馆」自动建议迁移至待办，输入「下午补高数」自动匹配已有课程并建议加入临时课表。

---

## 界面预览

### 编辑式主页与情境舞台
<p align="center">
  <img src="docs/assets/feature-editorial-home.png" alt="编辑式主页与 6 模式自适应情境舞台" width="100%" />
</p>

### 完整周课表 · 离线 OCR 与多格式导入
<p align="center">
  <img src="docs/assets/feature-timetable-import.png" alt="完整周课表重叠分列与离线 OCR 多格式导入" width="100%" />
</p>

### 待办工作台 × 智能便签跨模块联动
<p align="center">
  <img src="docs/assets/feature-notes-todo.png" alt="待办工作台与离线中文便签 NLU 联动" width="100%" />
</p>

### 昼夜液态玻璃自适应 · 原生 C++ 提醒守护
<p align="center">
  <img src="docs/assets/feature-themes-native.png" alt="Obsidian 曜石暗色与 Ivory 晨曦浅色对比及 Windows 11 原生 Toast 通知" width="100%" />
</p>

---

## 系统要求

- **操作系统**：Windows 11（推荐，完整支持 DWM Acrylic / Mica Alt 与原生 Toast）或 Windows 10 1903+（x64）
- **运行组件**：
  - [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)（Windows 11 已系统内置）
  - [Microsoft Visual C++ 2015–2022 Redistributable (x64)](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist)（若纯净系统提示缺少 `VCRUNTIME140.dll` 时安装）
  - 可选：Windows 中文（简体）语言包中的离线 OCR 组件（用于课表图片离线识别）

---

## 下载与运行（便携版）

1. 前往本仓库 [Releases 页面](https://github.com/PrismPan/Classpane/releases) 下载最新的 `Classpane-alpha_1.0.0-win-x64-portable.zip`（建议同时核对 `SHA256SUMS.txt`）。
2. 解压至任意非系统只读目录，双击 `Classpane.exe` 即可运行（支持 `--minimized` 静默托盘启动）。
3. 所有数据均保存在本地 `%LOCALAPPDATA%\Classpane\classpane.db`，卸载只需删除程序目录与该数据目录。

> [!TIP]
> **关于 Windows SmartScreen 首次启动提示**：Alpha 阶段预编译包尚未购买商业代码签名证书，Windows Defender SmartScreen 可能会弹出“Windows 已保护你的电脑”提示。核对 `SHA256SUMS.txt` 一致后，点击 **「更多信息」→「仍要运行」** 即可，或者按照下文步骤自行从源码编译。

---

## 从源码构建

### 环境准备

- **Visual Studio 2022**（勾选「使用 C++ 的桌面开发」、MSVC v143、Windows 10/11 SDK、CMake 与 Ninja 组件）
- **Node.js 20+** 与 **pnpm 9/10+**

### 一键构建与运行

```powershell
# 全量构建（React UI 打包 + Vitest 核心测试 + 自动拉取 WebView2 SDK + MSVC C++20 编译）
.\scripts\build-native.ps1

# 启动原生桌面客户端（支持 --minimized）
.\scripts\run-native.ps1

# 生成干净的便携发布包与 SHA256SUMS.txt（输出至 release-dist/）
.\scripts\package-release.ps1
```

仅开发调试前端界面（浏览器预览模式）：

```powershell
pnpm --dir ui install
pnpm --dir ui run dev
pnpm --dir ui run test
```

---

## 隐私与网络请求透明说明

Classpane 坚持 **本地优先、零遥测、免账号登录**。你的课程表、待办与便签只保存在本机 SQLite 数据库中，仅在以下明确场景发起网络请求：

| 功能模块 | 目标接口 | 触发条件 | 说明 |
| :--- | :--- | :--- | :--- |
| 校区实时天气 | `api.open-meteo.com` / `geocoding-api.open-meteo.com` / `wttr.in` | 主页气象刷新或搜索城市 | 仅发送所选城市名或经纬度 |
| 每日问候语录 | `v1.hitokoto.cn` / `v2.jinrishici.com` | 开启在线语录时（可在设置中关闭） | 关闭后完全使用本地离线语录 |
| 视觉模型辅助识别（BYOK） | 用户自定义 `visionApiBaseUrl`（默认 `https://api.openai.com/v1`） | 仅当你主动启用并填写自己的 API Key 后 | API Key 经 Windows DPAPI 本机加密存储 |

---

## 项目结构

```text
Classpane/
├── native/                 # C++20 Win32/WinRT 原生宿主（WebView2、SQLite、OCR、Toast、托盘守护）
│   ├── CMakeLists.txt
│   └── src/
├── ui/                     # React 19 + TypeScript + Tailwind CSS v4 + Framer Motion 前端界面
│   ├── src/components/     # 液态玻璃页面与组件
│   ├── src/core/           # 课表引擎、中文 NLU、多格式导入、智能提醒、日出日落与气象服务
│   ├── src/state/          # 分片上下文状态管理
│   └── src/bridge/         # WebView2 Native RPC 桥接与浏览器降级实现
├── scripts/                # 本地构建、启动、便携打包与 Toast 图标生成脚本
└── .github/                # CI/CD 工作流与 Issue/PR 模板
```

---

## 参与贡献与开源协议

- 欢迎提交 Issue、分享各高校教务导出格式样本或发起 Pull Request，请参阅 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 安全漏洞请勿直接公开提 Issue，请参阅 [SECURITY.md](SECURITY.md)。
- 本项目基于 [MIT License](LICENSE) 开源；第三方组件版权声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
