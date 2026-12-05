# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `alpha_1.0.x` | ✅ |

## Security Architecture Summary

Classpane is designed as a **local-first desktop application**:
- Schedule, to-do, and note data are stored locally in `%LOCALAPPDATA%\Classpane\classpane.db` (SQLite WAL).
- Optional BYOK Vision API keys are encrypted at rest with Windows DPAPI (`CryptProtectData`, CurrentUser scope) and automatically stripped during JSON backup export.
- WebView2 external link handling restricts system browser launches to `https://` URLs only.

## Reporting a Vulnerability

If you discover a security vulnerability (such as arbitrary command execution via WebView2 IPC, unsafe file handling during timetable import, or credential exposure):

1. **Please do not open a public GitHub Issue.**
2. Report it privately using GitHub's **Security → Report a vulnerability** (Private Vulnerability Reporting / Security Advisories) tab on this repository.
3. Include reproduction steps, affected version, and Windows build version.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.
