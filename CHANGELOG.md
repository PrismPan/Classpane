# Changelog

All notable changes to **Classpane** will be documented in this file.

## [alpha_1.0.0] - 2026-12-05

### Added
- **Initial Open-Source Alpha Release** of **Classpane（课窗）**, a native Windows 11 Liquid Glass university timetable and campus workspace.
- **Editorial Home & Context Stage**: live clock, semester week capsule, real-time Open-Meteo campus weather, 6-mode adaptive Context Stage, vertical schedule timeline rail, and inline quick-note bar.
- **Native C++20 Win32/WinRT Host**: single-instance window activation, DWM Acrylic / Mica Alt backdrop tiers, system tray low-power WebView2 suspension, `winsqlite3` WAL local storage, and Windows DPAPI secret protection for optional BYOK API keys.
- **Background Reminder Daemon & Native Toast**: Windows 10/11 native Toast notifications with categorized high-DPI Liquid Glass icons, background **Complete** / **Snooze 10m** actions, and urgency-tiered overdue follow-ups.
- **Multi-Format Timetable Import & Offline OCR**: native `Windows.Media.Ocr` 2D grid reconstruction plus `.ics`, `.xlsx`, `.csv`, `.html`, `.json`, `.wakeup_schedule`, and clipboard importers with conflict review preview.
- **Smart Notes NLU**: offline Chinese intent & time parser linking quick notes directly to To-Do items and temporary schedule entries.
- **Hybrid Onboarding Tour**: setup wizard plus spotlight walkthrough and one-click sample timetable loader.
- **Open-Source Tooling**: portable release packager (`scripts/package-release.ps1`) with SHA256 checksums, GitHub Actions CI & automated Pre-release workflows, MIT License, and third-party notices.
