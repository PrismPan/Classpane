# 参与贡献 Classpane

感谢你对 **Classpane（课窗）** 的兴趣！欢迎提交 Bug 报告、功能建议、高校教务课表导入适配样本或 Pull Request。

## 本地开发环境

### 必需工具
- **Windows 10 / 11 (x64)**
- **Visual Studio 2022**（安装「使用 C++ 的桌面开发」工作负载，含 MSVC v143、Windows 10/11 SDK、CMake 与 Ninja）
- **Node.js 20+** 与 **pnpm**

### 快速开始

```powershell
# 1. 安装前端依赖
pnpm --dir ui install

# 2. 运行核心逻辑单元测试（Vitest）
pnpm --dir ui run test

# 3. 仅启动前端开发预览（浏览器模式）
pnpm --dir ui run dev

# 4. 全量编译（UI 打包 + 单元测试 + C++20 原生宿主编译）
.\scripts\build-native.ps1

# 5. 运行编译出的原生客户端
.\scripts\run-native.ps1
```

## 目录分工

- `native/src/`：C++20 Win32 / C++/WinRT 原生宿主（窗口/DWM、WebView2 桥接、SQLite 持久化、离线 OCR、托盘与 Toast 后台提醒守护）。
- `ui/src/core/`：纯 TypeScript 核心算法（课表计算、中文 NLU、多格式导入解析、智能提醒调度、对比度与日出日落推算），**所有核心算法修改必须同步补充或更新 `ui/src/core/core.test.ts`**。
- `ui/src/components/`：React 19 + Tailwind CSS v4 + Framer Motion 液态玻璃界面组件。
- `scripts/`：PowerShell 构建/打包脚本与图标生成工具。

## 提交与 Pull Request 规范

1. **分支命名**：建议使用 `feat/<topic>`、`fix/<topic>`、`docs/<topic>`、`refactor/<topic>`。
2. **提交信息**：遵循 [Conventional Commits](https://www.conventionalcommits.org/)（如 `feat(import): support XXX university xlsx layout`、`fix(native): handle DPI change on wake`）。
3. **提交前自检**：
   - 运行 `pnpm --dir ui run test` 与 `pnpm --dir ui run build` 确认零报错。
   - 如改动了 `native/`，运行 `.\scripts\build-native.ps1` 确认 MSVC C++20 编译通过。
   - 切勿提交本机绝对路径、个人课表数据、API Key 或 `.db` 数据库文件。
4. **隐私提醒**：若提交高校课表导入兼容问题，请先对姓名、学号等个人字段脱敏后再上传示例文件。
