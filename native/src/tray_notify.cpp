#include "tray_notify.hpp"
#include "resource.h"
#include <mmsystem.h>
#include <iterator>

namespace classpane {

namespace {

void PlayFallbackNotificationSound() {
    bool played = false;
    HKEY key = nullptr;
    if (RegOpenKeyExW(
            HKEY_CURRENT_USER,
            L"AppEvents\\Schemes\\Apps\\.Default\\Notification.Default\\.Current",
            0,
            KEY_READ,
            &key) == ERROR_SUCCESS) {
        wchar_t rawPath[MAX_PATH * 2]{};
        DWORD size = sizeof(rawPath);
        DWORD type = 0;
        if (RegQueryValueExW(key, nullptr, nullptr, &type, reinterpret_cast<LPBYTE>(rawPath), &size) == ERROR_SUCCESS &&
            (type == REG_SZ || type == REG_EXPAND_SZ) &&
            rawPath[0] != L'\0') {
            wchar_t expanded[MAX_PATH * 2]{};
            if (ExpandEnvironmentStringsW(rawPath, expanded, static_cast<DWORD>(std::size(expanded))) > 0) {
                played = PlaySoundW(expanded, nullptr, SND_FILENAME | SND_ASYNC | SND_NODEFAULT) != FALSE;
            }
        }
        RegCloseKey(key);
    }

    if (!played) {
        if (!PlaySoundW(L"SystemNotification", nullptr, SND_ALIAS | SND_ASYNC | SND_NODEFAULT)) {
            MessageBeep(MB_ICONASTERISK);
        }
    }
}

} // namespace

TrayNotify::~TrayNotify() {
    Shutdown();
}

HICON TrayNotify::LoadAppIcon() {
    HICON icon = static_cast<HICON>(LoadImageW(
        GetModuleHandleW(nullptr),
        MAKEINTRESOURCEW(IDI_APP_ICON),
        IMAGE_ICON,
        0,
        0,
        LR_DEFAULTSIZE));
    if (icon) {
        ownsAppIcon_ = true;
        return icon;
    }
    ownsAppIcon_ = false;
    return LoadIconW(nullptr, IDI_APPLICATION);
}

void TrayNotify::Initialize(HWND hwnd) {
    if (initialized_) return;
    appIcon_ = LoadAppIcon();

    nid_ = {};
    nid_.cbSize = sizeof(nid_);
    nid_.hWnd = hwnd;
    nid_.uID = 1;
    nid_.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
    nid_.uCallbackMessage = WM_TRAY_ICON;
    nid_.hIcon = appIcon_;
    wcsncpy_s(nid_.szTip, L"Classpane · 大学课程表与智能工作台", _TRUNCATE);

    Shell_NotifyIconW(NIM_ADD, &nid_);
    initialized_ = true;
}

void TrayNotify::Recreate(HWND hwnd) {
    if (!initialized_) return;
    nid_.hWnd = hwnd;
    nid_.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
    nid_.hIcon = appIcon_;
    Shell_NotifyIconW(NIM_ADD, &nid_);
}

void TrayNotify::Shutdown() {
    if (initialized_) {
        Shell_NotifyIconW(NIM_DELETE, &nid_);
        initialized_ = false;
    }
    if (appIcon_ && ownsAppIcon_) {
        DestroyIcon(appIcon_);
    }
    appIcon_ = nullptr;
    ownsAppIcon_ = false;
}

void TrayNotify::ShowNotification(const std::wstring& title, const std::wstring& body, bool playSound) {
    if (!initialized_) return;

    NOTIFYICONDATAW info = nid_;
    info.uFlags = NIF_INFO;
    // Always suppress balloon audio and trigger Windows notification sound explicitly at most once.
    info.dwInfoFlags = NIIF_USER | NIIF_NOSOUND;
    info.hBalloonIcon = appIcon_;
    wcsncpy_s(info.szInfoTitle, title.c_str(), _TRUNCATE);
    wcsncpy_s(info.szInfo, body.c_str(), _TRUNCATE);
    Shell_NotifyIconW(NIM_MODIFY, &info);

    if (playSound) {
        PlayFallbackNotificationSound();
    }
}

void TrayNotify::ShowContextMenu(HWND hwnd) {
    HMENU menu = CreatePopupMenu();
    AppendMenuW(menu, MF_STRING, ID_TRAY_OPEN, L"打开 Classpane");
    AppendMenuW(menu, MF_STRING, ID_TRAY_NEW_NOTE, L"快速记录智能便签");
    AppendMenuW(menu, MF_STRING, ID_TRAY_IMPORT, L"导入课程表...");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, ID_TRAY_EXIT, L"退出 Classpane");

    POINT pt{};
    GetCursorPos(&pt);
    SetForegroundWindow(hwnd);
    TrackPopupMenu(menu, TPM_RIGHTBUTTON | TPM_BOTTOMALIGN, pt.x, pt.y, 0, hwnd, nullptr);
    PostMessageW(hwnd, WM_NULL, 0, 0);
    DestroyMenu(menu);
}

void TrayNotify::SetLaunchAtStartup(bool enable) {
    HKEY key = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, KEY_SET_VALUE, &key) != ERROR_SUCCESS)
        return;

    if (enable) {
        wchar_t exePath[MAX_PATH]{};
        if (GetModuleFileNameW(nullptr, exePath, MAX_PATH) > 0) {
            std::wstring cmd = std::wstring(L"\"") + exePath + L"\" --minimized";
            RegSetValueExW(key, L"Classpane", 0, REG_SZ,
                reinterpret_cast<const BYTE*>(cmd.c_str()),
                static_cast<DWORD>((cmd.size() + 1) * sizeof(wchar_t)));
            RegDeleteValueW(key, L"UniTime");
        }
    } else {
        RegDeleteValueW(key, L"Classpane");
        RegDeleteValueW(key, L"UniTime");
    }
    RegCloseKey(key);
}

bool TrayNotify::IsWindowsDarkTheme() {
    HKEY key = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", 0, KEY_READ, &key) == ERROR_SUCCESS) {
        DWORD val = 1;
        DWORD size = sizeof(val);
        if (RegQueryValueExW(key, L"AppsUseLightTheme", nullptr, nullptr, reinterpret_cast<LPBYTE>(&val), &size) == ERROR_SUCCESS) {
            RegCloseKey(key);
            return val == 0;
        }
        RegCloseKey(key);
    }
    return true;
}

} // namespace classpane
