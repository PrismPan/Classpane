#pragma once
#include <windows.h>
#include <mutex>
#include <string>
#include <unordered_map>

namespace classpane {

constexpr wchar_t kAppUserModelId[] = L"Classpane.Desktop.App";
constexpr wchar_t kToastActivatorClsidStr[] = L"{B4C9E218-7F3A-4E6D-9B52-1C8D4A6E3F90}";
constexpr UINT WM_APP_TOAST_ACTION = WM_APP + 210;

struct ToastPayload {
    std::wstring title;
    std::wstring body;
    bool playSound = true;
    std::wstring targetType = L"system"; // "todo" | "course" | "tempSchedule" | "system"
    std::wstring targetId;
    std::wstring iconKind; // "course" | "tempSchedule" | "exam" | "todo" | "overdue" | "system"
    std::wstring tag;
    std::wstring group;
    bool isOverdueFollowUp = false;
    bool includeTodoActions = false;
};

class ToastNotify {
public:
    ~ToastNotify();

    static void InitializeProcessAumid();

    bool Initialize(HWND hwnd, HICON appIcon);
    void Shutdown();

    bool ShowToast(const ToastPayload& payload);
    void DismissToast(const std::wstring& tag, const std::wstring& group = L"classpane_todo");

    bool IsReady() const { return ready_; }

private:
    bool ExtractEmbeddedIcons();
    std::wstring ResolveIconUri(const ToastPayload& payload) const;
    void RegisterAumidRegistry();
    bool EnsureStartMenuShortcut();
    bool RegisterComActivator();

    HWND hwnd_ = nullptr;
    DWORD comCookie_ = 0;
    bool ready_ = false;
    std::wstring iconPath_;
    std::wstring iconUri_;
    std::unordered_map<std::wstring, std::wstring> iconUris_;
    std::mutex mutex_;
};

} // namespace classpane
