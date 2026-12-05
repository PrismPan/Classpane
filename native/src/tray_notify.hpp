#pragma once
#include <windows.h>
#include <shellapi.h>
#include <string>

namespace classpane {

constexpr UINT WM_TRAY_ICON = WM_APP + 101;
constexpr UINT ID_TRAY_OPEN = 4001;
constexpr UINT ID_TRAY_NEW_NOTE = 4002;
constexpr UINT ID_TRAY_IMPORT = 4003;
constexpr UINT ID_TRAY_EXIT = 4004;

class TrayNotify {
public:
    ~TrayNotify();

    void Initialize(HWND hwnd);
    void Recreate(HWND hwnd);
    void Shutdown();
    void ShowNotification(const std::wstring& title, const std::wstring& body, bool playSound);
    void ShowContextMenu(HWND hwnd);
    HICON GetAppIcon() const { return appIcon_; }

    static void SetLaunchAtStartup(bool enable);
    static bool IsWindowsDarkTheme();

private:
    HICON LoadAppIcon();
    NOTIFYICONDATAW nid_{};
    HICON appIcon_ = nullptr;
    bool ownsAppIcon_ = false;
    bool initialized_ = false;
};

} // namespace classpane
